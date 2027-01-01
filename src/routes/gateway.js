const express = require('express');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { getGateway } = require('../modules/payments/gateway');
const { processEvent, refundPayment } = require('../modules/payments/service');

const router = express.Router();
router.post('/webhook/:provider', express.raw({ type: 'application/json', limit: '8kb', inflate: false }), async (req, res, next) => {
  try {
    const gateway = getGateway(req.params.provider);
    const event = gateway.verifyEvent(req.body, req.get('X-Signature'));
    await processEvent(gateway.proveedor, event);
    res.json({ ok: true });
  } catch (error) { next(error); }
});

router.post('/:id/refunds', authenticateToken, requireAdmin, express.json({ limit: '8kb' }), async (req, res, next) => {
  try {
    res.json(await refundPayment(req.params.id, req.body, req.get('Idempotency-Key'), req.auth.idUsuario));
  } catch (error) { next(error); }
});

module.exports = router;
