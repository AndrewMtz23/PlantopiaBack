const AppError = require('../../utils/AppError');
const { appendAudit } = require('../audit/auditService');
const { id } = require('../../shared/http/validate');
const { roleNumber, statusNumber } = require('./enums');

async function requireActiveAdmin(tx, actorId) {
  const actor = await tx.tusuarios.findUnique({
    where: { id: id(actorId) }, select: { tipo: true, estatus: true },
  });
  if (actor?.estatus !== 'ACTIVO' || actor.tipo !== 'ADMINISTRADOR') {
    throw new AppError(403, 'FORBIDDEN', 'Accion exclusiva del administrador.');
  }
}

async function changeAccountAccess(tx, { targetId, actorId, role, status, requestId }) {
  targetId = id(targetId);
  actorId = id(actorId);
  // Serialize administrator membership changes, including cross-demotions.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(72614001)`;
  await requireActiveAdmin(tx, actorId);
  const user = await tx.tusuarios.findUnique({
    where: { id: targetId, anonymizedAt: null },
    select: { tipo: true, estatus: true, correo: true, fotoPerfil: true },
  });
  if (!user) throw new AppError(404, 'NOT_FOUND', 'Usuario no encontrado.');
  role ??= user.tipo;
  status ??= user.estatus;
  if (user.tipo === 'ADMINISTRADOR' && user.estatus === 'ACTIVO' && (role !== user.tipo || status !== user.estatus)) {
    const admins = await tx.tusuarios.count({ where: { tipo: 'ADMINISTRADOR', estatus: 'ACTIVO' } });
    if (admins <= 1) throw new AppError(409, 'LAST_ADMIN', 'Debe permanecer al menos un administrador activo.');
  }
  if (targetId === actorId && status === 'INACTIVO') throw new AppError(409, 'SELF_DEACTIVATION', 'No puedes desactivar tu propia cuenta.');
  if (role !== user.tipo || status !== user.estatus) {
    await tx.tusuarios.update({ where: { id: targetId }, select: { id: true },
      data: { tipo: role, estatus: status, tokenVersion: { increment: 1 } } });
    await appendAudit(tx, { actorId, action: 'cambiar_acceso', entity: 'tusuarios', entityId: targetId, requestId,
      metadata: { previousRole: roleNumber(user.tipo), role: roleNumber(role), previousStatus: statusNumber(user.estatus), status: statusNumber(status) } });
  }
  return user;
}
module.exports = { changeAccountAccess, requireActiveAdmin };
