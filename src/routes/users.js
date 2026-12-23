const express = require('express');
const { authenticateToken, requireAdmin } = require('../middleware/auth');
const { handleProfileImageUpload } = require('../middleware/upload');
const UserController = require('../controllers/UserController');

// La firma actual de las rutas en app.js requiere una función que acepte 'db'.
// Mantenemos la firma para no romper app.js todavía, aunque 'db' ya no se usa aquí.
const createUserRoutes = () => {
  const router = express.Router();
  const addresses = require('../services/AddressService');
  const addressId = req => require('../shared/http/validate').id(req.params.addressId);
  router.get('/perfil/direcciones', authenticateToken, async (req, res, next) => {
    try { res.set('Cache-Control', 'no-store').json({ direcciones: await addresses.list(req.auth.idUsuario) }); } catch (error) { next(error); }
  });
  router.post('/perfil/direcciones', authenticateToken, async (req, res, next) => {
    try { res.status(201).json({ direccion: await addresses.save(req.auth.idUsuario, null, req.body) }); } catch (error) { next(error); }
  });
  router.put('/perfil/direcciones/:addressId', authenticateToken, async (req, res, next) => {
    try { res.json({ direccion: await addresses.save(req.auth.idUsuario, addressId(req), req.body) }); } catch (error) { next(error); }
  });
  router.put('/perfil/direcciones/:addressId/predeterminada', authenticateToken, async (req, res, next) => {
    try { res.json({ direccion: await addresses.setDefault(req.auth.idUsuario, addressId(req), req.body) }); } catch (error) { next(error); }
  });
  router.delete('/perfil/direcciones/:addressId', authenticateToken, async (req, res, next) => {
    try { await addresses.remove(req.auth.idUsuario, addressId(req)); res.status(204).end(); } catch (error) { next(error); }
  });
  for (const name of ['id', 'usuario', 'inventario']) router.param(name, require('../shared/http/validate').validateIdParam);

  router.post('/crearUsuario', authenticateToken, requireAdmin, handleProfileImageUpload, UserController.createUser);
  router.get('/verUsuario', authenticateToken, requireAdmin, UserController.getAllUsers);
  router.get('/perfil', authenticateToken, UserController.getProfile);
  router.put('/perfil', authenticateToken, handleProfileImageUpload, UserController.updateProfile);
  router.put('/perfil/password', authenticateToken, UserController.changePassword);
  router.get('/verUsuario/:id', authenticateToken, UserController.getUserById);
  router.put('/editarUsuario', authenticateToken, requireAdmin, handleProfileImageUpload, UserController.updateUser);
  router.delete('/eliminarUsuario/:id', authenticateToken, requireAdmin, UserController.deleteUser);

  return router;
};

module.exports = createUserRoutes;
