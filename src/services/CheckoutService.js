const crypto = require('node:crypto');
const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { isActiveForSale, saleRelations } = require('../modules/catalog/availability.mts');
const { parseDelivery } = require('../modules/identity/deliveryAddress.mts');
const { parseRates, shippingFor } = require('../modules/logistics/shipping.mts');
const { calculateTotals, quantity, money } = require('./PricingService');
const { withTransaction: transaction } = require('../infrastructure/db/transaction');
const orders = require('./OrderService');
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const lockCart = (tx, userId) => tx.$queryRaw`SELECT id FROM tusuarios WHERE id = ${Number(userId)} FOR UPDATE`;
async function quoteFor(tx, userId, codigoPostal) {
  const rows = await tx.tpedido.findMany({ where: { usuario: Number(userId) }, orderBy: { inventario: 'asc' },
    include: { tinventario: { include: saleRelations } } });
  const items = rows.map(row => {
    const stock = row.tinventario, product = stock.tproductos;
    if (!isActiveForSale(stock) || stock.cantidad - stock.reservado < row.cantidad) {
      throw new AppError(409, 'UNAVAILABLE', 'No hay disponibilidad para la cantidad solicitada de ' + product.nombre + '.');
    }
    quantity(row.cantidad);
    return { id: row.id, inventario: row.inventario, producto: stock.producto, sucursal: stock.sucursal,
      cantidad: row.cantidad, precioVenta: money(product.precioVenta).toFixed(2),
      subtotal: money(money(product.precioVenta).times(row.cantidad)).toFixed(2) };
  });
  const shipping = items.length ? shippingFor(parseRates(process.env.DELIVERY_RATES), codigoPostal) : { amount: '0.00' };
  if (shipping.error === 'POSTAL_CODE_REQUIRED') throw new AppError(400, shipping.error, 'Ingresa un código postal de cinco dígitos.');
  if (shipping.error === 'OUT_OF_COVERAGE') throw new AppError(409, shipping.error, 'No hay cobertura para este código postal.');
  const totals = calculateTotals(items.map(item => ({ quantity: item.cantidad, unitPrice: item.precioVenta })), { shipping: shipping.amount });
  return { items, ...totals, quoteHash: hash({ items, totals, destination: shipping.destination }), rows };
}
async function getQuote(userId, codigoPostal) {
  const { rows: _rows, ...quote } = await quoteFor(prisma, userId, codigoPostal);
  return quote;
}
function deliveryAddress(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AppError(400, 'INVALID_ADDRESS', 'Completa la direccion de entrega.');
  const parsed = parseDelivery(value, 'checkout');
  if (parsed.field) {
    throw new AppError(400, 'INVALID_ADDRESS', 'Revisa la dirección de entrega.', { [parsed.field]: 'Valor inválido.' });
  }
  return parsed.address;
}
async function checkout({ userId, idempotencyKey, payload }) {
  const cash = payload?.metodo === 'efectivo';
  if (!cash && payload?.metodo !== 'tarjeta') throw new AppError(400, 'PAYMENT_METHOD_DISABLED', 'Solo se admiten pedidos en efectivo pendientes de cobro.');
  const gateway = cash ? null : require('../modules/payments/gateway').getGateway();
  if (typeof idempotencyKey !== 'string' || !/^[\w-]{8,120}$/.test(idempotencyKey)) throw new AppError(400, 'INVALID_KEY', 'Clave de operacion requerida.');
  if (typeof payload.quoteHash !== 'string') throw new AppError(400, 'QUOTE_REQUIRED', 'Actualiza la cotizacion antes de comprar.');
  const address = deliveryAddress(payload.direccionEntrega);
  const requestHash = hash({ quoteHash: payload.quoteHash, metodo: payload.metodo, address });
  const selection = {
    id: true, folio: true, total: true, requestHash: true,
    pagos: { select: { id: true, estado: true, monto: true, moneda: true, idempotencyKey: true, referencia: true },
      orderBy: { id: 'asc' }, take: 1 },
  };
  const result = await transaction(async tx => {
    await lockCart(tx, userId);
    const previous = await tx.customerOrder.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } }, select: selection,
    });
    if (previous) {
      if (previous.requestHash !== requestHash) throw new AppError(409, 'KEY_REUSED', 'Esta clave pertenece a otra operacion.');
      return previous;
    }
    const quote = await quoteFor(tx, userId, address.codigoPostal);
    if (!quote.items.length) throw new AppError(409, 'EMPTY_CART', 'El carrito esta vacio.');
    if (quote.quoteHash !== payload.quoteHash) throw new AppError(409, 'QUOTE_CHANGED', 'El carrito o sus precios cambiaron. Revisa el nuevo total.');
    if (!money(quote.total).isPositive()) throw new AppError(400, 'INVALID_PRICE', 'El total debe ser positivo.');
    const order = await tx.customerOrder.create({ data: {
      folio: crypto.randomBytes(15).toString('hex'), userId, direccionEnvio: address,
      subtotal: quote.subtotal, iva: quote.iva, envio: quote.envio, total: quote.total,
      idempotencyKey, requestHash,
      historial: { create: { estadoNuevo: 'PENDIENTE', actorId: userId, nota: 'crear_pedido' } },
      pagos: { create: { metodo: cash ? 'EFECTIVO' : 'TARJETA', monto: quote.total,
        proveedor: gateway?.proveedor, idempotencyKey: crypto.randomUUID() } },
    }, select: selection });
    const expiresAt = new Date(Date.now() + Number(process.env.RESERVATION_MINUTES || 15) * 60000);
    for (const [index, item] of quote.items.entries()) {
      const product = quote.rows[index].tinventario.tproductos;
      await orders.reserve(tx, item.inventario, item.cantidad);
      await tx.inventoryReservation.create({ data: {
        orderId: order.id, inventoryId: item.inventario, cantidad: item.cantidad, expiresAt,
      } });
      await tx.tventas.create({ data: { pedidoId: order.id, producto: item.producto, inventario: item.inventario,
        sucursal: item.sucursal, cantidad: item.cantidad, nombreProducto: product.nombre, sku: product.sku,
        total: item.subtotal, precioUnitario: item.precioVenta, costoUnitario: product.precioCompra } });
    }
    if (cash) {
      await orders.confirm(tx, order.id, userId);
      await orders.transition(tx, order.id, 'PREPARANDO', userId, 'aceptar_efectivo');
    }
    await tx.tpedido.deleteMany({ where: { usuario: userId } });
    return order;
  });
  const [payment] = result.pagos;
  // The provider uses the persisted attempt key even after a network timeout.
  if (gateway && !payment.referencia && payment.estado === 'PENDIENTE') {
    const { referencia } = await gateway.createCharge(payment);
    await prisma.tpagos.update({ where: { id: payment.id }, data: { referencia } });
  }
  return { pedidoId: result.id, pagoId: payment.id, folio: result.folio,
    total: result.total.toFixed(2), estado: payment.estado.toLowerCase() };
}

module.exports = { checkout, getQuote, transaction, lockCart };
