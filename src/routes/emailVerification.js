const express = require('express');
const { rateLimit } = require('express-rate-limit');
const service = require('../services/EmailVerificationService');
const limitOptions = { standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Demasiados intentos. Espera antes de volver a intentarlo.' } }) };
const requestLimiter = rateLimit({ ...limitOptions, windowMs: 3600000, limit: 10 });
const confirmLimiter = rateLimit({ ...limitOptions, windowMs: 900000, limit: 30 });
function emailVerificationRoutes() {
  const router = express.Router();
  router.use(['/request-email-verification', '/verify-email'], (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.post('/request-email-verification', requestLimiter, async (req, res, next) => {
    try {
      const job = await service.requestVerification(req.body);
      res.status(202).json({ message: 'Si tu cuenta tiene un correo pendiente de verificar, recibiras un enlace.' });
      void service.deliver(job).catch(() => require('../infrastructure/logging/logger').writeTechnicalLog({ level: 'error', event: 'verification_delivery_failed' }));
    } catch (error) { next(error); }
  });
  router.post('/verify-email', confirmLimiter, async (req, res, next) => {
    try { await service.verifyEmail(req.body, req.requestId); res.json({ message: 'Correo verificado correctamente.' }); }
    catch (error) { next(error); }
  });
  return router;
}
module.exports = { emailVerificationRoutes, requestLimiter, confirmLimiter };
