const prisma = require('../config/prisma');
const Checkout = require('./CheckoutService');
const { isActiveForSale, saleRelations } = require('../modules/catalog/availability.mts');
const { operations, orderHistory, pendingOrders, orderFields, deliveryDetails } = require('../modules/logistics/delivery.mts');
const { quantity, money } = require('./PricingService');
const AppError = require('../utils/AppError');
const CommerceRepository = require('../repositories/CommerceRepository');
const { writeActivityLog } = require('../utils/activityLog');

class CommerceService {
  formatInventoryProduct(stock) {
    const formatted = require('./ProductService').formatCatalogItem(stock);
    return { ...formatted, inventario_id: stock.id, inventario_cant: stock.cantidad - stock.reservado };
  }

  formatCartItem(item) {
    const product = this.formatInventoryProduct(item.tinventario || {});

    return {
      ...product,
      id: item.id,
      pedido_id: item.id,
      disponible: isActiveForSale(item.tinventario) && item.tinventario.cantidad > item.tinventario.reservado,
      inventario_id: item.inventario,
      cantidad: item.cantidad,
      subtotal: money(money(item.tinventario.tproductos.precioVenta).times(item.cantidad)).toFixed(2),
      inventario_cant: item.tinventario.cantidad - item.tinventario.reservado,
    };
  }

  formatWishlistItem(item) {
    return {
      ...this.formatInventoryProduct(item.tinventario || {}),
      lista_id: item.id,
    };
  }

  // Carrito
  async addToCart(userId, inventarioId, cantidad) {
    quantity(cantidad);
    if (!Number.isSafeInteger(Number(inventarioId)) || Number(inventarioId) <= 0) throw new AppError(400, 'INVALID_ID', 'Inventario invalido.');
    return Checkout.transaction(async tx => {
      await Checkout.lockCart(tx, userId);
      const stock = await tx.tinventario.findUnique({ where: { id: Number(inventarioId) }, include: saleRelations });
      if (!stock || !isActiveForSale(stock)) throw new AppError(409, 'UNAVAILABLE', 'Producto no disponible.');
      const where = { usuario_inventario: { usuario: Number(userId), inventario: stock.id } };
      const current = await tx.tpedido.findUnique({ where });
      const count = quantity((current?.cantidad || 0) + cantidad);
      if (count > stock.cantidad - stock.reservado) throw new AppError(409, 'OUT_OF_STOCK', 'Stock insuficiente.');
      const data = { cantidad: count };
      return tx.tpedido.upsert({ where, create: { ...data, usuario: Number(userId), inventario: stock.id }, update: data });
    });
  }

  async getCart(userId) {
    const cart = await CommerceRepository.getCartByUser(userId);
    return cart.map((item) => this.formatCartItem(item));
  }

  async updateCartItem(actorId, id, payload) {
    quantity(payload.cantidad);
    return Checkout.transaction(async tx => {
      await Checkout.lockCart(tx, actorId);
      const item = await tx.tpedido.findFirst({ where: { id: Number(id), usuario: Number(actorId) }, include: { tinventario: { include: saleRelations } } });
      if (!item) throw new AppError(404, 'NOT_FOUND', 'Articulo no encontrado.');
      const stock = item.tinventario;
      if (!isActiveForSale(stock) || payload.cantidad > stock.cantidad - stock.reservado) throw new AppError(409, 'UNAVAILABLE', 'Cantidad no disponible.');
      return tx.tpedido.update({ where: { id: Number(id), usuario: Number(actorId) }, data: { cantidad: payload.cantidad } });
    });
  }
  async deleteCartItem(actorId, id) {
    return Checkout.transaction(async tx => {
      await Checkout.lockCart(tx, actorId);
      return tx.tpedido.delete({ where: { id: Number(id), usuario: Number(actorId) } });
    });
  }

  // Lista de Deseos
  async addToWishlist(userId, inventarioId, requestIp) {
    const existing = await prisma.tlista.findFirst({
      where: { usuario: Number(userId), inventario: Number(inventarioId) }
    });

    if (existing) return { alreadyExists: true, id: existing.id };

    const item = await CommerceRepository.addToWishlist(userId, inventarioId);

    await writeActivityLog(null, {
      usuario: userId,
      modulo: "lista_deseos",
      accion: "agregar_lista",
      descripcion: `Se agregó inventario #${inventarioId} a la lista de deseos.`,
      entidad: "tlista",
      entidadId: item.id,
      nivel: "info",
      ip: requestIp,
    });

    return item;
  }

  async getWishlist(userId) {
    const wishlist = await CommerceRepository.getWishlistByUser(userId);
    return wishlist.map((item) => this.formatWishlistItem(item));
  }

  async getWishlistIds(userId) {
    const wishlist = await prisma.tlista.findMany({
      where: { usuario: Number(userId) },
      select: { inventario: true }
    });

    return wishlist.map((item) => item.inventario);
  }

  async deleteWishlistItem(actorId, id) {
    return await prisma.tlista.delete({
      where: { id: Number(id), usuario: Number(actorId) }
    });
  }

  async removeInventoryFromWishlist(userId, inventarioId) {
    return await CommerceRepository.removeFromWishlist(userId, inventarioId);
  }

  // Transacción de Compra (Procesar Compra)
  async processPurchase(userId, purchaseData, requestIp, idempotencyKey) {
    return Checkout.checkout({ userId, idempotencyKey, payload: purchaseData });
  }

  // Gestión de Pedidos (Para Empleado y Admin)
  getOperations(role, userId) {
    return prisma.$transaction(tx => operations(tx, role, userId), { isolationLevel: 'RepeatableRead' });
  }

  async getOrderHistory(id, role) {
    const events = await prisma.$transaction(tx => orderHistory(tx, id, role), { isolationLevel: 'RepeatableRead' });
    if (!events) throw new AppError(404, 'NOT_FOUND', 'Pedido no encontrado.');
    return events;
  }

  async orderQueue(courierId, query) {
    const { skip, take } = require('../shared/http/pagination').parsePagination({ pageSize: 100, ...query });
    const where = courierId ? { envios: { some: { repartidorId: courierId } } } : pendingOrders;
    const rows = await prisma.customerOrder.findMany({
      where, select: orderFields, skip, take, orderBy: { id: courierId ? 'desc' : 'asc' },
    });
    return rows.filter(row => !courierId || row.envios[0]?.repartidorId === courierId)
      .map(row => deliveryDetails(row, courierId ? 'courier' : 'staff'));
  }

  updateDeliveryStatus(orderId, status, requestIp, actorId, actorRole, confirmation) {
    return require('./PaymentStateService').updateDelivery({ orderId, status, actorId, actorRole, confirmation });
  }

  assignDelivery(orderId, repartidorId, actorId) {
    return require('./PaymentStateService').assignDelivery(orderId, repartidorId, actorId);
  }
}
module.exports = new CommerceService();
