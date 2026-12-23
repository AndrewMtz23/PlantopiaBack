const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { getGateway, validAmount, validId } = require('./gateway');
const orders = require('../../services/OrderService');

async function lockPayment(tx, where) {
  const row = await tx.tpagos.findUnique({ where, select: { id: true, pedidoId: true } });
  if (!row) throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Pago no encontrado.');
  // El orden de bloqueo coincide con el de cancelación y vencimiento.
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${row.pedidoId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM tpagos WHERE id = ${row.id} FOR UPDATE`;
  return tx.tpagos.findUniqueOrThrow({ where: { id: row.id } });
}

async function applyEvent(tx, payment, tipo) {
  const where = { id: payment.id };
  if (['PAGADO', 'REEMBOLSADO_PARCIAL', 'REEMBOLSADO'].includes(payment.estado)) return;
  // Un cobro verificado puede llegar después de la liberación de la reserva.
  if (tipo === 'PAGADO') {
    const paid = await tx.tpagos.update({ where, data: { estado: tipo, fechaCobro: new Date() } });
    await orders.settleOnline(tx, paid);
  } else if (['PENDIENTE', 'AUTORIZADO'].includes(payment.estado)) {
    await tx.tpagos.update({ where, data: { estado: tipo } });
    if (tipo !== 'AUTORIZADO') await orders.failOrder(tx, payment.pedidoId);
  }
}

async function processEvent(proveedor, event) {
  const { eventId, tipo, referencia, monto, moneda } = event;
  // Conservar el evento verificado aunque la aplicación falle y deba reintentarse.
  await prisma.paymentEvent.createMany({ data: [{ proveedor, eventId, tipo, payload: event }], skipDuplicates: true });
  const where = { proveedor_eventId: { proveedor, eventId } };
  try {
    await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM payment_events WHERE proveedor = ${proveedor} AND "eventId" = ${eventId} FOR UPDATE`;
      const stored = await tx.paymentEvent.findUniqueOrThrow({ where });
      if (Object.keys(event).some(key => stored.payload[key] !== event[key])) {
        throw new AppError(409, 'EVENT_CONFLICT', 'El evento ya existe con otros datos.');
      }
      if (stored.processedAt) return;
      const payment = await lockPayment(tx, { proveedor_referencia: { proveedor, referencia } });
      if (payment.metodo === 'EFECTIVO' || payment.proveedor !== proveedor || payment.referencia !== referencia ||
          !payment.monto.equals(monto) || payment.moneda !== moneda) {
        throw new AppError(409, 'PAYMENT_MISMATCH', 'Los datos no coinciden con el pago.');
      }
      await applyEvent(tx, payment, tipo);
      await tx.paymentEvent.update({ where, data: {
        pagoId: payment.id, processedAt: new Date(), intentos: { increment: 1 }, ultimoError: null,
      } });
    });
  } catch (error) {
    await prisma.paymentEvent.updateMany({ where: { proveedor, eventId, processedAt: null },
      data: { intentos: { increment: 1 }, ultimoError: error instanceof AppError ? error.code : 'PROCESSING_ERROR' } });
    throw error;
  }
}

async function refundTotal(tx, pagoId, estados) {
  const result = await tx.refund.aggregate({ where: { pagoId, estado: { in: estados } }, _sum: { monto: true } });
  return result._sum.monto ?? '0';
}

async function reserveRefund(tx, input) {
  const payment = await lockPayment(tx, { id: input.pagoId });
  const previous = await tx.refund.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (previous) {
    if (previous.pagoId !== input.pagoId || !previous.monto.equals(input.monto) ||
        previous.motivo !== input.motivo || previous.autorizadoPorId !== input.autorizadoPorId) {
      throw new AppError(409, 'REFUND_CONFLICT', 'Clave de reembolso ya utilizada.');
    }
    return { payment, refund: previous };
  }
  const reserved = await refundTotal(tx, payment.id, ['PENDIENTE', 'COMPLETADO']);
  if (!['PAGADO', 'REEMBOLSADO_PARCIAL'].includes(payment.estado) || payment.monto.minus(reserved).lt(input.monto)) {
    throw new AppError(409, 'REFUND_LIMIT', 'Saldo insuficiente para este reembolso.');
  }
  return { payment, refund: await tx.refund.create({ data: input }) };
}

async function finalizeRefund(tx, refund, result) {
  const payment = await lockPayment(tx, { id: refund.pagoId });
  const where = { id: refund.id };
  const changed = await tx.refund.updateMany({ where: { ...where, estado: 'PENDIENTE' }, data: result });
  if (changed.count && result.estado === 'COMPLETADO') {
    const total = await refundTotal(tx, payment.id, ['COMPLETADO']);
    const full = payment.monto.equals(total);
    await tx.tpagos.update({ where: { id: payment.id }, data: { estado: full ? 'REEMBOLSADO' : 'REEMBOLSADO_PARCIAL' } });
    if (full) await orders.transition(tx, payment.pedidoId, 'REEMBOLSADO', refund.autorizadoPorId, 'Reembolso total');
  }
  return tx.refund.findUniqueOrThrow({ where });
}

async function refundPayment(id, body, idempotencyKey, autorizadoPorId) {
  if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647 || !validId(idempotencyKey, 120) ||
      !validAmount(body?.monto) || Object.keys(body).length !== 2 || typeof body.motivo !== 'string' ||
      !body.motivo.trim() || body.motivo.length > 500 || body.motivo.includes('\0')) {
    throw new AppError(400, 'INVALID_REFUND', 'Datos de reembolso inválidos.');
  }
  const input = { pagoId: Number(id), monto: body.monto, motivo: body.motivo.trim(), idempotencyKey, autorizadoPorId };
  const { payment, refund } = await prisma.$transaction(tx => reserveRefund(tx, input));
  let outcome = refund;
  if (refund.estado === 'PENDIENTE') {
    // Si se pierde la respuesta, el saldo sigue reservado y se reintenta con la misma clave.
    const result = payment.metodo === 'EFECTIVO'
      ? { estado: 'COMPLETADO' }
      : await getGateway(payment.proveedor).refund(payment, refund);
    outcome = await prisma.$transaction(tx => finalizeRefund(tx, refund, result));
  }
  return { id: outcome.id, estado: outcome.estado, monto: outcome.monto.toFixed(2) };
}

module.exports = { processEvent, refundPayment };
