const { loginSchema } = require('../modules/identity/userSchemas');
const { roleNumber } = require('../modules/identity/enums');
const AppError = require('../utils/AppError');
const UserRepository = require('../repositories/UserRepository');
const { comparePassword } = require('../utils/passwords');
const { signAuthToken } = require('../utils/jwt');
const { writeActivityLog } = require('../utils/activityLog');
const UserService = require('./UserService');

function sessionFor(user) {
  return {
    idUsuario: user.id, tipo: roleNumber(user.tipo), nombre: user.nombre,
    correo: user.correo, emailVerifiedAt: user.emailVerifiedAt, fotoPerfil: user.fotoPerfil,
  };
}

async function login(correo, clave) {
  const credentials = loginSchema({ correo, clave });
  const user = await UserRepository.findByEmail(credentials.correo);
  const valid = user?.estatus === 'ACTIVO' && await comparePassword(clave, user.clave);
  const accion = valid ? 'login_exitoso' : 'login_fallido';
  await writeActivityLog(null, {
    usuario: user?.id, modulo: 'auth', accion, descripcion: accion, entidad: 'tusuarios', entidadId: user?.id,
  });
  if (!valid) throw new AppError(401, 'INVALID_CREDENTIALS', 'Correo o contrasena incorrectos.');
  const session = sessionFor(user);
  const token = signAuthToken({ idUsuario: user.id, tipo: session.tipo, tokenVersion: user.tokenVersion });
  return { token, session };
}

async function register(payload) {
  const user = await UserService.createUser(payload);
  return user.id;
}

async function getMe(userId) {
  const user = await UserRepository.getProfile(userId);
  if (user?.estatus !== 'ACTIVO') throw new AppError(401, 'INVALID_SESSION', 'La sesion ya no es valida.');
  return sessionFor(user);
}

module.exports = { login, register, getMe };
