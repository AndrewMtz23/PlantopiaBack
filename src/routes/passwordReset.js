const express = require('express');
const { rateLimit } = require('express-rate-limit');
const service = require('../services/PasswordResetService');
const options = { standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'Demasiados intentos. Intenta mas tarde.' }) };
// Shared instances prevent bypassing limits through /auth and /api/v1/auth.
const forgotLimiter = rateLimit({ ...options, windowMs: 60 * 60 * 1000, limit: 10 });
const resetLimiter = rateLimit({ ...options, windowMs: 15 * 60 * 1000, limit: 30 });
function passwordResetRoutes() {
  const router = express.Router();
  router.use(['/forgot-password', '/reset-password'], (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  router.post('/forgot-password', forgotLimiter, async (req, res, next) => {
    try {
      const job = await service.requestReset(req.body);
      res.status(202).json({ message: 'Si el correo corresponde a una cuenta activa, recibiras un enlace para restablecer tu contrasena.' });
      // SMTP latency and failures must not reveal whether an account exists.
      void service.deliver(job).catch(() => require('../infrastructure/logging/logger').writeTechnicalLog({ level: 'error', event: 'password_reset_delivery_failed' }));
    } catch (error) { next(error); }
  });
  router.post('/reset-password', resetLimiter, async (req, res, next) => {
    try {
      await service.resetPassword(req.body, req.requestId);
      res.json({ message: 'Contrasena actualizada. Inicia sesion con tu nueva contrasena.' });
    } catch (error) { next(error); }
  });
  return router;
}
module.exports = { passwordResetRoutes, forgotLimiter, resetLimiter };
