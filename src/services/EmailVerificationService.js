const { randomBytes, createHash } = require('node:crypto');
const prisma = require('../config/prisma');
const { withTransaction } = require('../infrastructure/db/transaction');
const { appendAudit } = require('../modules/audit/auditService');
const { forgotPasswordSchema } = require('../modules/identity/passwordResetSchemas');
const { object, invalid } = require('../shared/http/validate');
const mailer = require('../infrastructure/email/passwordResetMailer');
const AppError = require('../utils/AppError');
const digest = value => createHash('sha256').update(value).digest('hex');
const invalidLink = () => new AppError(400, 'EMAIL_LINK_INVALID', 'El enlace no es valido o ya vencio. Solicita otro.');
async function requestVerification(payload) {
  const { correo } = forgotPasswordSchema(payload);
  const { origin } = mailer.configuration();
  const token = randomBytes(32).toString('hex'), tokenHash = digest(token);
  return withTransaction(async tx => {
    const user = await tx.tusuarios.findUnique({ where: { correo }, select: { id:true, correo:true, estatus:true, tokenVersion:true, emailVerifiedAt:true } });
    if (!user || user.estatus !== 'ACTIVO' || user.emailVerifiedAt) return null;
    const previous = await tx.emailVerification.findUnique({ where: { userId: user.id }, select: { requestedAt: true } });
    const now = new Date();
    if (previous && now - previous.requestedAt < 60000) return null;
    const data = { tokenHash, email: user.correo, tokenVersion: user.tokenVersion, requestedAt: now, expiresAt: new Date(+now + 86400000) };
    await tx.emailVerification.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data, select: { userId: true } });
    return { to: correo, url: `${origin}/auth/verify-email#token=${token}`, tokenHash };
  });
}
async function deliver(job) {
  if (!job) return;
  try { await mailer.sendVerificationEmail({ to: job.to, url: job.url }); }
  catch {
    require('../infrastructure/logging/logger').writeTechnicalLog({ level: 'error', event: 'verification_email_failed' });
    await prisma.emailVerification.deleteMany({ where: { tokenHash: job.tokenHash } });
  }
}
async function verifyEmail(payload, requestId) {
  object(payload, ['token']);
  if (typeof payload.token !== 'string' || !/^[a-f0-9]{64}$/.test(payload.token)) invalid('token');
  const tokenHash = digest(payload.token);
  await withTransaction(async tx => {
    const row = await tx.emailVerification.findUnique({ where: { tokenHash }, select: { userId: true, email: true, tokenVersion: true, expiresAt: true } });
    if (!row || row.expiresAt <= new Date()) throw invalidLink();
    const changed = await tx.tusuarios.updateMany({ where: { id: row.userId, correo: row.email, estatus: 'ACTIVO', tokenVersion: row.tokenVersion, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
    if (changed.count !== 1) throw invalidLink();
    const consumed = await tx.emailVerification.deleteMany({ where: { userId: row.userId, tokenHash } });
    if (consumed.count !== 1) throw invalidLink();
    await appendAudit(tx, { actorId: row.userId, action: 'verificar_correo', entity: 'tusuarios', entityId: row.userId, requestId });
  });
}
async function sendForRegistration(correo) {
  try { await deliver(await requestVerification({ correo })); }
  catch { require('../infrastructure/logging/logger').writeTechnicalLog({ level: 'error', event: 'registration_verification_failed' }); }
}
module.exports = { requestVerification, verifyEmail, deliver, sendForRegistration };
