const { randomBytes, createHash } = require('node:crypto');
const prisma = require('../config/prisma');
const { withTransaction } = require('../infrastructure/db/transaction');
const { hashPassword } = require('../utils/passwords');
const { appendAudit } = require('../modules/audit/auditService');
const mailer = require('../infrastructure/email/passwordResetMailer');
const { forgotPasswordSchema, resetPasswordSchema } = require('../modules/identity/passwordResetSchemas');
const AppError = require('../utils/AppError');
const digest = token => createHash('sha256').update(token).digest('hex');
const invalidLink = () => new AppError(400, 'RESET_LINK_INVALID', 'El enlace no es valido o ya vencio. Solicita uno nuevo.');

async function requestReset(payload) {
  const { correo } = forgotPasswordSchema(payload);
  const { origin } = mailer.configuration();
  const token = randomBytes(32).toString('hex');
  const tokenHash = digest(token);
  return withTransaction(async tx => {
    const user = await tx.tusuarios.findUnique({ where: { correo }, select: { id:true, correo:true, estatus:true, tokenVersion:true, emailVerifiedAt:true } });
    if (!user || user.estatus !== 'ACTIVO') return null;
    const previous = await tx.passwordReset.findUnique({ where: { userId: user.id }, select: { requestedAt: true } });
    const now = new Date();
    if (previous && now - previous.requestedAt < 60000) return null;
    const data = { tokenHash, email: user.correo, tokenVersion: user.tokenVersion, requestedAt: now, expiresAt: new Date(now.getTime() + 30 * 60 * 1000) };
    await tx.passwordReset.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data, select: { userId: true } });
    return { to: user.correo, url: `${origin}/auth/reset-password#token=${token}`, tokenHash };
  });
}

async function deliver(job) {
  if (!job) return;
  try { await mailer.sendResetEmail({ to: job.to, url: job.url }); }
  catch {
    // Never surface SMTP errors (which may include credentials or recipient data).
    require('../infrastructure/logging/logger').writeTechnicalLog({ level: 'error', event: 'password_reset_email_failed' });
    await prisma.passwordReset.deleteMany({ where: { tokenHash: job.tokenHash } });
  }
}

async function resetPassword(payload, requestId) {
  const { token, nuevaClave } = resetPasswordSchema(payload);
  const tokenHash = digest(token);
  const passwordHash = await hashPassword(nuevaClave);
  await withTransaction(async tx => {
    const row = await tx.passwordReset.findUnique({ where: { tokenHash }, select: { userId: true, email: true, tokenVersion: true, expiresAt: true } });
    if (!row || row.expiresAt <= new Date()) throw invalidLink();
    const changed = await tx.tusuarios.updateMany({
      where: { id: row.userId, correo: row.email, estatus: 'ACTIVO', tokenVersion: row.tokenVersion },
      data: { clave: passwordHash, tokenVersion: { increment: 1 } },
    });
    if (changed.count !== 1) throw invalidLink();
    const consumed = await tx.passwordReset.deleteMany({ where: { userId: row.userId, tokenHash } });
    if (consumed.count !== 1) throw invalidLink();
    await appendAudit(tx, { actorId: row.userId, action: 'recuperar_contrasena', entity: 'tusuarios', entityId: row.userId, requestId });
  });
}
module.exports = { requestReset, resetPassword, deliver };
