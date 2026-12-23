import type { Prisma } from '@prisma/client';

export const incidents = ['ausente', 'rechazado', 'direccion_incorrecta'];
const cashDue = { estado: 'ENTREGADO', pagos: { some: { estado: 'PENDIENTE', metodo: 'EFECTIVO' } } } satisfies Prisma.customerOrderWhereInput;
const preparing = { estado: { in: ['PREPARANDO', 'PAGADO'] } } satisfies Prisma.customerOrderWhereInput;
const failed = { estado: 'ENVIADO', envios: { some: { estado: 'FALLIDO' } } } satisfies Prisma.customerOrderWhereInput;
const ready = { estado: 'PREPARANDO', renglones: { some: {} } } satisfies Prisma.shipmentWhereInput;
export const availableOrders = { ...preparing, envios: { some: ready } } satisfies Prisma.customerOrderWhereInput;
export const pendingOrders = { OR: [preparing, failed, cashDue] } satisfies Prisma.customerOrderWhereInput;

export async function operations(tx: Prisma.TransactionClient, role: number, userId: number) {
  if (role === 4) return {
    enRuta: await tx.shipment.count({ where: { repartidorId: userId, estado: 'EN_CAMINO' } }),
    entregadas: await tx.shipment.count({ where: { repartidorId: userId, estado: 'ENTREGADO' } }),
  };
  if (role !== 1 && role !== 3) throw new Error('Unsupported operations role');
  const [stock] = await tx.$queryRaw<{total:number}[]>`
    SELECT COUNT(*)::int AS total FROM tinventario WHERE estatus = 'ACTIVO' AND cantidad - reservado <= 5`;
  return {
    preparando: await tx.customerOrder.count({ where: { ...preparing, envios: { none: ready } } }),
    listos: await tx.customerOrder.count({ where: availableOrders }),
    incidencias: await tx.customerOrder.count({ where: failed }),
    inventario: stock.total,
    ...(role === 1 ? { cobros: await tx.customerOrder.count({ where: cashDue }) } : {}),
  };
}

export async function orderHistory(tx: Prisma.TransactionClient, id: number, role: number) {
  if (![1,3].includes(role)) return null;
  const order = await tx.customerOrder.findFirst({
    where: role === 1 ? { id } : { id, ...pendingOrders },
    select: { historial: { select: { nota: true, createdAt: true }, orderBy: { id: 'asc' } } },
  });
  return order?.historial.map(event => ({ accion: event.nota || 'actualizar_entrega', fecha: event.createdAt })) ?? null;
}

const shipmentFields = {
  id: true, estado: true, repartidorId: true, guia: true, notas: true, fechaEstimada: true,
  _count: { select: { renglones: true } },
} satisfies Prisma.shipmentSelect;
const lineFields = {
  id: true, nombreProducto: true, sku: true, cantidad: true, total: true,
  precioUnitario: true, sucursal: true, producto: true, createdAt: true,
} satisfies Prisma.tventasSelect;
const totals = { subtotal: true, iva: true, envio: true, total: true, descuento: true } as const;
const summary = {
  ...totals, id: true, folio: true, estado: true, direccionEnvio: true, createdAt: true, updatedAt: true,
  envios: { select: shipmentFields, orderBy: { id: 'desc' }, take: 1 },
  renglones: { select: lineFields, orderBy: { id: 'asc' } },
} satisfies Prisma.customerOrderSelect;
const payment = { id: true, estado: true, metodo: true, monto: true, moneda: true, referencia: true } as const;
export const paymentFields = {
  ...payment, pedido: { select: { ...summary, user: { select: { nombre: true, correo: true } } } },
} satisfies Prisma.tpagosSelect;
export const orderFields = {
  ...summary, pagos: { select: payment, orderBy: { id: 'desc' }, take: 1 },
} satisfies Prisma.customerOrderSelect;

type Order = Prisma.customerOrderGetPayload<{ select: typeof orderFields }>;
type Payment = Prisma.tpagosGetPayload<{ select: typeof paymentFields }>;

export function stage(order: Pick<Order,'estado'|'envios'>) {
  if (order.estado === 'CANCELADO' || order.estado === 'REEMBOLSADO') return 'cancelado';
  const [s] = order.envios;
  if (!s) return 'preparando';
  if (s.estado === 'FALLIDO') return incidents.find(reason => reason === s.notas) || 'fallido';
  if (s.estado === 'EN_CAMINO') return 'enviado';
  if (s.estado === 'PREPARANDO') return s._count.renglones ? 'listo' : 'preparando';
  return s.estado.toLowerCase();
}

function lines(order: Pick<Order,'renglones'>) {
  return order.renglones.map(line => ({
    id: line.id, producto: line.producto, nombre: line.nombreProducto, sku: line.sku,
    cantidad: line.cantidad, total: line.total, precioUnitario: line.precioUnitario,
    precioVenta: line.precioUnitario, sucursal: line.sucursal, fechaRegistro: line.createdAt,
  }));
}

export function paymentDto(attempt: Payment, customer = false) {
  const order = attempt.pedido;
  const [shipment] = order.envios;
  const items = lines(order);
  return {
    id: attempt.id, pedidoId: order.id, folio: order.folio, metodo: attempt.metodo.toLowerCase(),
    estado: attempt.estado.toLowerCase(), referencia: attempt.referencia, moneda: attempt.moneda,
    subtotal: order.subtotal, descuento: order.descuento, iva: order.iva, envio: order.envio, total: attempt.monto,
    direccionEntrega: order.direccionEnvio, estadoEntrega: stage(order),
    guiaEntrega: shipment?.guia, fechaEstimadaEntrega: shipment?.fechaEstimada,
    fechaRegistro: order.createdAt, fechaActualizacion: order.updatedAt,
    usuario_nombre: order.user.nombre, usuario_correo: order.user.correo,
    productos: items.length, unidades: items.reduce((total, line) => total + line.cantidad, 0),
    tventas: items,
    ...(!customer && { repartidorId: shipment?.repartidorId, notasEntrega: shipment?.notas }),
  };
}

export function deliveryDetails(order: Order, audience: 'staff' | 'courier') {
  const [attempt] = order.pagos;
  const estadoEntrega = stage(order);
  const showContact = audience === 'courier' ? estadoEntrega === 'enviado' : estadoEntrega !== 'entregado';
  return {
    id: order.id, pagoId: attempt?.id, folio: order.folio, estadoEntrega, repartidorId: order.envios[0]?.repartidorId ?? null,
    estado: attempt?.estado.toLowerCase(), metodo: attempt?.metodo.toLowerCase(), total: order.total,
    sucursales: [...new Set(order.renglones.map(line => line.sucursal))].sort((a,b) => a-b),
    direccionEntrega: showContact ? order.direccionEnvio : null,
    saldoPorCobrar: attempt?.estado === 'PENDIENTE' && attempt.metodo === 'EFECTIVO' ? attempt.monto.toFixed(2) : '0.00',
    ...(audience === 'staff' && { subtotal: order.subtotal, iva: order.iva, envio: order.envio }),
    tventas: order.renglones.map(line => ({ cantidad: line.cantidad, sucursal: line.sucursal,
      tproductos: { nombre: line.nombreProducto },
      ...(audience === 'staff' && { total: line.total, precioUnitario: line.precioUnitario }) })),
  };
}
