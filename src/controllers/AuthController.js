const AuthService = require('../services/AuthService');

class AuthController {
  async login(req, res, next) {
    try {
      const { correo, clave } = require('../shared/http/validate').object(req.body, ['correo', 'clave']);
      const result = await AuthService.login(correo, clave);
      
      return res.json({
        message: "Inicio de sesion exitoso.",
        token: result.token,
        session: result.session,
      });
    } catch (error) {
      return next(error);
    }
  }

  async register(req, res, next) {
    try {
      const idUsuario = await AuthService.register(req.body);
      
      res.status(201).json({
        message: "Usuario registrado con exito.",
        idUsuario,
      });
      void require('../services/EmailVerificationService').sendForRegistration(req.body.correo);
    } catch (error) {
      return next(error);
    }
  }

  async getMe(req, res, next) {
    try {
      const session = await AuthService.getMe(req.auth.idUsuario);
      return res.json({ session });
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new AuthController();
