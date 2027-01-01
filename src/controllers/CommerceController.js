const CommerceService = require('../services/CommerceService');
const { id: parseId } = require('../shared/http/validate');
const { getRequestIp } = require('../utils/activityLog');

class CommerceController {
  async addToCart(req, res, next) {
    try {
      const { inventario, cantidad } = req.body ?? {};
      const result = await CommerceService.addToCart(req.auth.idUsuario, parseId(inventario, 'inventario'), cantidad);
      res.json(result);
    } catch (error) {
      return next(error);
    }
  }

  async getCart(req, res, next) {
    try {
      const cart = await CommerceService.getCart(req.params.usuario);
      res.json(cart);
    } catch (error) {
      return next(error);
    }
  }

  async updateCartItem(req, res, next) {
    try {
      const result = await CommerceService.updateCartItem(req.auth.idUsuario, parseId(req.body?.id), req.body);
      res.json(result);
    } catch (error) {
      return next(error);
    }
  }

  async deleteCartItem(req, res, next) {
    try {
      const result = await CommerceService.deleteCartItem(req.auth.idUsuario, req.params.id);
      res.json(result);
    } catch (error) {
      return next(error);
    }
  }

  async addToWishlist(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const inventario = parseId(req.body?.inventario, 'inventario');
      const result = await CommerceService.addToWishlist(req.auth.idUsuario, inventario, requestIp);
      res.json(result);
    } catch (error) {
      return next(error);
    }
  }

  async getWishlist(req, res, next) {
    try {
      const wishlist = await CommerceService.getWishlist(req.params.usuario);
      res.json(wishlist);
    } catch (error) {
      return next(error);
    }
  }

  async getWishlistIds(req, res, next) {
    try {
      const wishlistIds = await CommerceService.getWishlistIds(req.params.usuario);
      res.json(wishlistIds);
    } catch (error) {
      return next(error);
    }
  }

  async deleteWishlistItem(req, res, next) {
    try {
      const result = await CommerceService.deleteWishlistItem(req.auth.idUsuario, req.params.id);
      res.json(result);
    } catch (error) {
      return next(error);
    }
  }

  async removeInventoryFromWishlist(req, res, next) {
    try {
      const result = await CommerceService.removeInventoryFromWishlist(
        req.params.usuario,
        req.params.inventario
      );
      res.json(result);
    } catch (error) {
      return next(error);
    }
  }

  async processPurchase(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const result = await CommerceService.processPurchase(req.auth.idUsuario, req.body, requestIp, req.get('Idempotency-Key'));
      res.json({
        message: "Compra procesada correctamente.",
        pedidoId: result.pedidoId, folio: result.folio,
        pagoId: result.pagoId,
        estado: result.estado,
        total: result.total
      });
    } catch (error) {
      return next(error);
    }
  }

  async getOperations(req, res, next) {
    try {
      const counts = await CommerceService.getOperations(Number(req.auth.tipo), Number(req.auth.idUsuario));
      res.set('Cache-Control', 'private, no-store').json(counts);
    } catch (error) {
      return next(error);
    }
  }

  async getOrderHistory(req, res, next) {
    try {
      const events = await CommerceService.getOrderHistory(Number(req.params.id), Number(req.auth.tipo));
      res.set('Cache-Control', 'private, no-store').json(events);
    } catch (error) {
      return next(error);
    }
  }

  async getPendingOrders(req, res, next) {
    try {
      const orders = await CommerceService.orderQueue(null, req.query);
      res.json(orders);
    } catch (error) {
      return next(error);
    }
  }

  async updateDeliveryStatus(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const actorId = Number(req.auth?.idUsuario);
      const actorRole = Number(req.auth?.tipo);
      require('../shared/http/validate').object(req.body, ['status','recepcionConfirmada','consolidado']);
      const { status, recepcionConfirmada, consolidado } = req.body;
      const updated = await CommerceService.updateDeliveryStatus(req.params.id, status, requestIp, actorId, actorRole, { recepcionConfirmada, consolidado });
      res.json({ id: updated.id, estadoEntrega: updated.estadoEntrega });
    } catch (error) {
      return next(error);
    }
  }

  async getMyDeliveries(req, res, next) {
    try {
      const repartidorId = Number(req.auth?.idUsuario);
      const deliveries = await CommerceService.orderQueue(repartidorId, req.query);
      res.json(deliveries);
    } catch (error) {
      return next(error);
    }
  }

  async assignDelivery(req, res, next) {
    try {
      require('../shared/http/validate').object(req.body, ['repartidorId']);
      const result = await CommerceService.assignDelivery(req.params.id, req.body.repartidorId, req.auth.idUsuario);
      res.json({ id: result.id, estadoEntrega: result.estadoEntrega });
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new CommerceController();
