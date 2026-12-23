const BaseRepository = require('./BaseRepository');
const prisma = require('../config/prisma');

const { catalogSelect } = require('../modules/catalog/catalogDto');
const cartStock = {
  ...catalogSelect,
  tsucursales: { select: { nombre: true, estatus: true } },
  tproductos: { select: { ...catalogSelect.tproductos.select, categoria: { select: { nombre: true, isActive: true } } } },
};

class CommerceRepository extends BaseRepository {
  constructor() {
    super('tpedido'); // Por defecto para el carrito
  }

  // Carrito (tpedido)
  async getCartByUser(userId) {
    return await prisma.tpedido.findMany({
      where: { usuario: Number(userId) },
      include: { tinventario: { select: cartStock } }
    });
  }

  async clearCart(userId) {
    return await prisma.tpedido.deleteMany({
      where: { usuario: Number(userId) }
    });
  }

  // Lista de deseos (tlista)
  async addToWishlist(userId, inventarioId) {
    return await prisma.tlista.create({
      data: {
        usuario: Number(userId),
        inventario: Number(inventarioId)
      }
    });
  }

  async getWishlistByUser(userId) {
    return await prisma.tlista.findMany({
      where: { usuario: Number(userId) },
      include: { tinventario: { select: cartStock } }
    });
  }

  async removeFromWishlist(userId, inventarioId) {
    return await prisma.tlista.deleteMany({
      where: {
        usuario: Number(userId),
        inventario: Number(inventarioId)
      }
    });
  }

}
module.exports = new CommerceRepository();
