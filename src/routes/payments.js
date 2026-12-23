const express = require('express');
const { authenticateToken, requireAdmin, authorizeUserAccess } = require('../middleware/auth');
const { paymentDetail } = require('../utils/paymentDto');
const lists = require('../modules/catalog/listService');
const createPaymentRoutes = () => {
  const router = express.Router();
  for (const name of ['id', 'usuario', 'inventario']) router.param(name, require('../shared/http/validate').validateIdParam);

  router.get('/verPagos', authenticateToken, requireAdmin, async (req, res, next) => {
    try { res.json(await lists.smallLegacyList('payments', req.query)); } catch (error) { next(error); }
  });
  router.get('/verPago/:id', authenticateToken, requireAdmin, async (req, res, next) => {
    try { res.json(await paymentDetail(req.params.id)); } catch (error) { next(error); }
  });
  router.get('/misPagos/:usuario', authenticateToken, authorizeUserAccess(req => req.params.usuario), async (req, res, next) => {
    try {
      const read = req.query.page || req.query.pageSize ? lists.list : lists.smallLegacyList;
      res.json(await read('payments', req.query, req.auth.idUsuario));
    } catch (error) { next(error); }
  });
  router.get('/miPago/:usuario/:id', authenticateToken, authorizeUserAccess(req => req.params.usuario), async (req, res, next) => {
    try { res.json(await paymentDetail(req.params.id, req.auth.idUsuario)); } catch (error) { next(error); }
  });

  router.post('/pagos/:id/confirmar-efectivo', authenticateToken, requireAdmin, async (req, res, next) => {
    try { res.json(await require('../services/PaymentStateService').confirmCashPayment({ paymentId: req.params.id, actorId: req.auth.idUsuario })); }
    catch (error) { next(error); }
  });
  router.put('/actualizarSeguimientoPago/:id', authenticateToken, requireAdmin, async (req, res, next) => {
    try {
      const { pago } = await paymentDetail(req.params.id);
      await require('../services/PaymentStateService').updateDelivery({
        orderId: pago.pedidoId, status: req.body?.estadoEntrega, actorId: req.auth.idUsuario,
        actorRole: req.auth.tipo, tracking: req.body,
      });
      res.json({ seguimiento: (await paymentDetail(req.params.id)).pago });
    } catch (error) { next(error); }
  });

  return router;
};

module.exports = createPaymentRoutes;
