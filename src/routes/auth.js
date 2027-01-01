const express = require('express');
const { authenticateToken } = require('../middleware/auth');
const AuthController = require('../controllers/AuthController');
const { rateLimit } = require('express-rate-limit');

// Each endpoint shares its own budget across both route prefixes.
const policies = { windowMs: 15 * 60 * 1000, limit: Number(process.env.AUTH_RATE_LIMIT || 20), standardHeaders: 'draft-7', legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ error: 'Demasiados intentos. Intenta más tarde.' }) };
const loginLimit = rateLimit({ ...policies });
const registrationLimit = rateLimit({ ...policies });

const createAuthRoutes = () => {
  const router = express.Router();
  router.use(require('./passwordReset').passwordResetRoutes());
  router.use(require('./emailVerification').emailVerificationRoutes());

  router.post('/login', loginLimit, AuthController.login);
  router.get('/legal-versions', (req, res) => res.set('Cache-Control', 'no-store').json(require('../modules/identity/userSchemas').legalVersions()));
  router.post('/register', registrationLimit, AuthController.register);
  router.get('/me', authenticateToken, AuthController.getMe);

  return router;
};

module.exports = createAuthRoutes;
