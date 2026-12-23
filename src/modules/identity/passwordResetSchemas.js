const { object, text, invalid } = require('../../shared/http/validate');

function forgotPasswordSchema(value) {
  object(value, ['correo']);
  const correo = text(value.correo, 'correo', 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) invalid('correo');
  return { correo };
}

function resetPasswordSchema(value) {
  object(value, ['token', 'nuevaClave', 'confirmarClave']);
  if (typeof value.token !== 'string' || !/^[a-f0-9]{64}$/.test(value.token)) invalid('token');
  const password = value.nuevaClave;
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72 ||
      !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
    invalid('nuevaClave', 'Usa al menos 8 caracteres, mayuscula, minuscula, numero y simbolo; maximo 72 bytes.');
  }
  if (value.confirmarClave !== password) invalid('confirmarClave', 'Las contrasenas no coinciden.');
  return { token: value.token, nuevaClave: password };
}
module.exports = { forgotPasswordSchema, resetPasswordSchema };
