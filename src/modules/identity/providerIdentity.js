const { withTransaction } = require('../../infrastructure/db/transaction');
const { text, invalid } = require('../../shared/http/validate');
const { forgotPasswordSchema } = require('./passwordResetSchemas');
const { legalAcceptance } = require('./userSchemas');
const { appendAudit } = require('../audit/auditService');
const AppError = require('../../utils/AppError');

// Only call from a trusted adapter after validating provider signature, audience and issuer.
// Never expose these claims as HTTP request parameters.
async function resolveProviderIdentity({ proveedor, providerAccountId, correo, emailVerified, nombre }, acceptance) {
  if (!['GOOGLE', 'APPLE'].includes(proveedor)) invalid('proveedor');
  if (text(providerAccountId, 'providerAccountId', 1, 255) !== providerAccountId) invalid('providerAccountId');
  const denied = () => new AppError(409, 'ACCOUNT_LINK_DENIED', 'No se pudo vincular la cuenta.');
  const account = { proveedor, providerAccountId };
  return withTransaction(async tx => {
    const linked = await tx.authAccount.findUnique({
      where: { proveedor_providerAccountId: account },
      select: { user: { select: { id: true, estatus: true } } },
    });
    if (linked) {
      if (linked.user.estatus !== 'ACTIVO') throw denied();
      return linked.user.id;
    }
    if (emailVerified !== true) throw denied();
    const where = forgotPasswordSchema({ correo });
    const existing = await tx.tusuarios.findUnique({ where, select: { id: true, emailVerifiedAt: true, estatus: true } });
    if (existing && (!existing.emailVerifiedAt || existing.estatus !== 'ACTIVO')) throw denied();
    const user = existing || await tx.tusuarios.create({
      data: { ...where, nombre: text(nombre, 'nombre', 3, 100), emailVerifiedAt: new Date(),
        estatus: 'ACTIVO', tipo: 'CLIENTE', aceptacionesLegales: legalAcceptance(acceptance || {}) },
      select: { id: true },
    });
    await tx.authAccount.create({ data: { ...account, userId: user.id }, select: { id: true } });
    await appendAudit(tx, { actorId: user.id, action: 'vincular_cuenta', entity: 'tusuarios', entityId: user.id });
    return user.id;
  });
}
module.exports = { resolveProviderIdentity };
