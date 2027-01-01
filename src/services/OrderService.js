const prisma = require('../config/prisma');
const { withTransaction } = require('../infrastructure/db/transaction');
const AppError = require('../utils/AppError');

const invalid = () => new AppError(409, 'INVALID_TRANSITION', 'El pedido no admite este cambio.');
const stockError = () => new AppError(409, 'OUT_OF_STOCK', 'No hay existencias suficientes.');
const allowed = {
  PENDIENTE: ['PREPARANDO', 'PAGADO', 'CANCELADO'],
  PAGADO: ['PREPARANDO', 'ENVIADO', 'REEMBOLSADO'],
  PREPARANDO: ['ENVIADO', 'CANCELADO', 'REEMBOLSADO'],
  ENVIADO: ['ENTREGADO', 'PREPARANDO', 'REEMBOLSADO'],
  ENTREGADO: ['REEMBOLSADO'],
  CANCELADO: ['REEMBOLSADO'],
  REEMBOLSADO: [],
};

async function lockOrder(tx, id) {
  const [row] = await tx.$queryRaw`SELECT id, estado FROM orders WHERE id = ${id} FOR UPDATE`;
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Pedido no encontrado.');
  return row;
}

async function transition(tx, orderId, estadoNuevo, actorId, nota) {
  const { estado: estadoAnterior } = await lockOrder(tx, orderId);
  // A shipment or a cash receipt can change without moving the overall order backwards.
  if (estadoAnterior !== estadoNuevo) {
    const recovery = estadoAnterior === 'CANCELADO' && estadoNuevo === 'PAGADO' && nota === 'pago_tardio_recuperado';
    if (!allowed[estadoAnterior].includes(estadoNuevo) && !recovery) throw invalid();
    await tx.customerOrder.update({ where: { id: orderId }, data: { estado: estadoNuevo } });
  }
  await tx.orderStatusHistory.create({ data: { orderId, estadoAnterior, estadoNuevo, actorId, nota } });
}

async function reserve(tx, inventoryId, count) {
  const affected = await tx.$executeRaw`UPDATE tinventario SET reservado = reservado + ${count},
    version = version + 1, "updatedAt" = now() WHERE id = ${inventoryId}
    AND estatus = 'ACTIVO' AND cantidad - reservado >= ${count}`;
  if (affected !== 1) throw stockError();
}

function reservations(tx, orderId) {
  return tx.inventoryReservation.findMany({ where: { orderId }, orderBy: { inventoryId: 'asc' } });
}

async function movement(tx, row, delta, sourceType, actorId) {
  const { inventoryId, orderId } = row;
  const { cantidad: after } = await tx.tinventario.update({
    where: { id: inventoryId },
    data: { cantidad: { increment: delta }, version: { increment: 1 },
      ...(delta < 0 && { reservado: { decrement: row.cantidad } }) },
    select: { cantidad: true },
  });
  await tx.inventoryMovement.create({ data: { inventoryId, sourceType, sourceId: orderId, actorId,
    delta, before: after - delta, after, reason: delta < 0 ? 'Venta confirmada' : 'Cancelación de venta' } });
}

async function confirm(tx, orderId, actorId) {
  for (const row of await reservations(tx, orderId)) {
    if (row.estado !== 'ACTIVA') throw invalid();
    await movement(tx, row, -row.cantidad, 'checkout', actorId);
    await tx.inventoryReservation.update({ where: { id: row.id }, data: { estado: 'CONFIRMADA' } });
  }
}

async function release(tx, orderId, estado, actorId) {
  for (const row of await reservations(tx, orderId)) {
    if (row.estado === 'ACTIVA') {
      await tx.tinventario.update({ where: { id: row.inventoryId },
        data: { reservado: { decrement: row.cantidad }, version: { increment: 1 } } });
    } else if (row.estado === 'CONFIRMADA' && estado === 'LIBERADA') {
      await movement(tx, row, row.cantidad, 'cancellation', actorId);
    } else continue;
    await tx.inventoryReservation.update({ where: { id: row.id }, data: { estado } });
  }
}

async function failOrder(tx, orderId, expired = false) {
  if ((await lockOrder(tx, orderId)).estado !== 'PENDIENTE') return false;
  await release(tx, orderId, expired ? 'VENCIDA' : 'LIBERADA', null);
  await tx.tpagos.updateMany({ where: { pedidoId: orderId, estado: { in: ['PENDIENTE', 'AUTORIZADO'] } },
    data: { estado: 'CANCELADO' } });
  await transition(tx, orderId, 'CANCELADO', null, expired ? 'reserva_vencida' : 'pago_fallido');
  return true;
}

async function expireReservations(now = new Date()) {
  const due = { estado: 'ACTIVA', expiresAt: { lte: now } };
  const orders = await prisma.customerOrder.findMany({
    where: { estado: 'PENDIENTE', reservas: { some: due } }, select: { id: true }, orderBy: { id: 'asc' }, take: 100,
  });
  let count = 0;
  for (const { id } of orders) {
    const expired = await withTransaction(async tx => {
      await lockOrder(tx, id);
      if (!await tx.inventoryReservation.count({ where: { orderId: id, ...due } })) return false;
      return failOrder(tx, id, true);
    });
    if (expired) count++;
  }
  return count;
}

async function settleOnline(tx, payment) {
  const id = payment.pedidoId;
  const order = await lockOrder(tx, id);
  const rows = await reservations(tx, id);
  if (order.estado === 'PENDIENTE' && rows.some(row => row.expiresAt <= new Date())) {
    await failOrder(tx, id, true);
    order.estado = 'CANCELADO';
    for (const row of rows) row.estado = 'VENCIDA';
  }
  const late = order.estado === 'CANCELADO';
  if (late) {
    // Roll back only this attempt if a later line is unavailable. Preserve the verified payment.
    await tx.$executeRawUnsafe('SAVEPOINT late_stock');
    try {
      if (!rows.length || rows.some(row => row.estado !== 'VENCIDA')) throw stockError();
      for (const row of rows) {
        await reserve(tx, row.inventoryId, row.cantidad);
        await tx.inventoryReservation.update({ where: { id: row.id }, data: { estado: 'ACTIVA' } });
      }
      await tx.$executeRawUnsafe('RELEASE SAVEPOINT late_stock');
    } catch (error) {
      if (error.code !== 'OUT_OF_STOCK') throw error;
      await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT late_stock');
      await tx.tpagos.update({ where: { id: payment.id }, data: { metadata: { requiereReembolso: true } } });
      await tx.tlogs.create({ data: { modulo: 'pagos', accion: 'reembolso_requerido', nivel: 'alerta',
        entidad: 'tpagos', entidadId: payment.id, descripcion: 'Pago tardío sin existencias. Requiere reembolso.' } });
      return;
    }
  }
  if (!rows.length || (!late && order.estado !== 'PENDIENTE')) throw invalid();
  await confirm(tx, id, null);
  await transition(tx, id, 'PAGADO', null, late ? 'pago_tardio_recuperado' : 'pago_confirmado');
}

module.exports = { transition, lockOrder, reserve, confirm, release, failOrder, expireReservations, settleOnline, invalid };
