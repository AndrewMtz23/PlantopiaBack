const AppError = require('../utils/AppError');
const { withTransaction } = require('../infrastructure/db/transaction');
const { appendAudit } = require('../modules/audit/auditService');
const { incidents, orderFields, stage } = require('../modules/logistics/delivery.mts');
const { lockOrder, transition, invalid, release } = require('./OrderService');
const { id, object, text } = require('../shared/http/validate');
const forbidden = () => new AppError(403, 'FORBIDDEN', 'Operación no autorizada.');
const notFound = () => new AppError(404, 'NOT_FOUND', 'Pedido no encontrado.');

async function confirmCashPayment({ paymentId, actorId }) {
  return withTransaction(async tx => {
    const admin = await tx.tusuarios.count({ where: { id: actorId, tipo: 'ADMINISTRADOR', estatus: 'ACTIVO' } });
    if (!admin) throw forbidden();
    const where = { id: id(paymentId) };
    const source = await tx.tpagos.findUnique({ where, select: { pedidoId: true } });
    if (!source) throw notFound();
    const order = await lockOrder(tx, source.pedidoId);
    await tx.$queryRaw`SELECT id FROM tpagos WHERE id = ${where.id} FOR UPDATE`;
    const payment = await tx.tpagos.findUniqueOrThrow({ where, select: {
      id: true, monto: true, moneda: true, referencia: true, metodo: true, estado: true,
      pedido: { select: { total: true, moneda: true } },
    } });
    if (payment.metodo !== 'EFECTIVO' || ['CANCELADO','REEMBOLSADO'].includes(order.estado) ||
        payment.referencia !== null || !payment.monto.equals(payment.pedido.total) ||
        payment.moneda !== payment.pedido.moneda) throw invalid();
    if (payment.estado !== 'PAGADO') {
      if (payment.estado !== 'PENDIENTE') throw invalid();
      await tx.tpagos.update({ where, data: { estado: 'PAGADO', cobradoPorId: actorId, fechaCobro: new Date() } });
      await transition(tx, order.id, order.estado, actorId, 'confirmar_cobro');
      await appendAudit(tx, { actorId, action: 'confirmar_cobro', entity: 'tpagos', entityId: where.id });
    }
    return { id: payment.id, pedidoId: order.id, estado: 'pagado', total: payment.monto.toFixed(2) };
  });
}

function trackingData(tracking) {
  if (!tracking) return {};
  object(tracking, ['estadoEntrega','guiaEntrega','notasEntrega','fechaEstimadaEntrega']);
  const data = {};
  for (const [key, field, max] of [['guiaEntrega','guia',120],['notasEntrega','notas',500]]) {
    if (tracking[key] !== undefined) data[field] = text(tracking[key], key, 0, max) || null;
  }
  const value = tracking.fechaEstimadaEntrega;
  if (value !== undefined) {
    if (typeof value !== 'string' || (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        Number.isNaN(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value))) {
      throw new AppError(400, 'INVALID_DATE', 'Fecha inválida.');
    }
    data.fechaEstimada = value ? new Date(value) : null;
  }
  return data;
}

// The UI consolidates all branches into one parcel. Validate every line before adding it.
async function pack(tx, order, shipment) {
  if (shipment.pedidoId !== order.id || !order.renglones.length) throw invalid();
  const existing = await tx.shipmentItem.groupBy({
    by: ['ventaId'], where: { ventaId: { in: order.renglones.map(row => row.id) } }, _sum: { cantidad: true },
  });
  const shipped = new Map(existing.map(row => [row.ventaId, row._sum.cantidad]));
  const data = order.renglones.map(row => {
    if (shipped.get(row.id)) throw invalid();
    return { ventaId: row.id, shipmentId: shipment.id, cantidad: row.cantidad };
  });
  await tx.shipmentItem.createMany({ data });
}

async function updateDelivery({ orderId, status, actorId, actorRole, tracking, confirmation = {} }) {
  const pedidoId = id(orderId);
  if (tracking && actorRole !== 1) throw forbidden();
  const data = trackingData(tracking);
  return withTransaction(async tx => {
    await lockOrder(tx, pedidoId);
    const order = await tx.customerOrder.findUniqueOrThrow({ where: { id: pedidoId }, select: orderFields });
    const current = stage(order);
    const [payment] = order.pagos;
    let [shipment] = order.envios;
    const returned = incidents.includes(current);
    let next = order.estado;
    let action = 'actualizar_entrega';
    if (actorRole === 4) {
      if (!shipment || shipment.repartidorId !== actorId || current !== 'enviado' ||
          (status !== 'entregado' && !incidents.includes(status))) throw forbidden();
      if (status === 'entregado') {
        next = 'ENTREGADO';
        Object.assign(data, { estado: 'ENTREGADO', entregadoAt: new Date() });
      } else Object.assign(data, { estado: 'FALLIDO', notas: status });
      action = 'reparto_' + status;
    } else {
      if (![1,3].includes(actorRole)) throw forbidden();
      if (status === 'cancelado' && order.estado === 'CANCELADO') return { id: pedidoId, estadoEntrega: status };
      if (['CANCELADO','REEMBOLSADO','PENDIENTE'].includes(order.estado)) throw invalid();
      if (returned && confirmation.recepcionConfirmada !== true) throw invalid();
      if (status === 'cancelado') {
        if (payment?.estado !== 'PENDIENTE' || payment.metodo !== 'EFECTIVO' ||
            (!returned && !['preparando','listo'].includes(current))) throw invalid();
        await release(tx, pedidoId, 'LIBERADA', actorId);
        await tx.tpagos.update({ where: { id: payment.id }, data: { estado: 'CANCELADO' } });
        if (returned) await transition(tx, pedidoId, 'PREPARANDO', actorId, 'recibir_devolucion');
        data.estado = returned ? 'DEVUELTO' : 'CANCELADO';
        next = 'CANCELADO';
        action = 'cancelar_pedido';
      } else if (status === 'listo' && (current === 'preparando' || returned)) {
        if (!returned && new Set(order.renglones.map(line => line.sucursal)).size > 1) {
          if (confirmation.consolidado !== true) throw new AppError(409, 'CONSOLIDATION_REQUIRED', 'Confirma la consolidación en sucursal.');
          await transition(tx, pedidoId, next, actorId, 'consolidar_pedido');
        }
        if (returned) {
          Object.assign(data, { estado: 'PREPARANDO', repartidorId: null, enviadoAt: null, notas: null, guia: null, fechaEstimada: null });
          await transition(tx, pedidoId, next, actorId, 'recibir_para_reintento');
        } else {
          const parcel = shipment ? { ...shipment, pedidoId } : await tx.shipment.create({ data: { pedidoId } });
          await pack(tx, order, parcel);
          shipment = parcel;
        }
        next = 'PREPARANDO';
        action = 'pedido_listo';
      } else if (status === 'preparando' && current === 'listo') {
        await tx.shipmentItem.deleteMany({ where: { shipmentId: shipment.id } });
        action = 'volver_preparacion';
      } else if (!tracking || status !== current || returned) throw invalid();
      else if (!shipment) shipment = await tx.shipment.create({ data: { pedidoId } });
    }
    if (shipment && Object.keys(data).length) await tx.shipment.update({ where: { id: shipment.id }, data });
    await transition(tx, pedidoId, next, actorId, action);
    await appendAudit(tx, { actorId, action, entity: 'orders', entityId: pedidoId });
    return { id: pedidoId, estadoEntrega: status };
  });
}

async function assignDelivery(orderId, repartidorId, actorId) {
  const pedidoId = id(orderId);
  const courier = id(repartidorId, 'repartidorId');
  return withTransaction(async tx => {
    if ((await lockOrder(tx, pedidoId)).estado !== 'PREPARANDO') throw invalid();
    if (!await tx.tusuarios.count({ where: { id: courier, tipo: 'REPARTIDOR', estatus: 'ACTIVO' } })) throw forbidden();
    const assigned = await tx.shipment.updateMany({
      where: { pedidoId, estado: 'PREPARANDO', repartidorId: null, renglones: { some: {} } },
      data: { estado: 'EN_CAMINO', repartidorId: courier, enviadoAt: new Date() },
    });
    if (assigned.count !== 1) throw invalid();
    await transition(tx, pedidoId, 'ENVIADO', actorId, 'asignar_repartidor');
    return { id: pedidoId, estadoEntrega: 'enviado' };
  });
}

module.exports = { confirmCashPayment, updateDelivery, assignDelivery };
