const { object, text, id, invalid } = require('../../shared/http/validate');
const { normalizePhone } = require('./phone.mts');
const { roleEnum, statusEnum } = require('./enums');
const { forgotPasswordSchema } = require('./passwordResetSchemas');
const AppError = require('../../utils/AppError');

function legalVersions() {
  const privacyVersion = process.env.PRIVACY_VERSION?.trim();
  const termsVersion = process.env.TERMS_VERSION?.trim();
  if (!privacyVersion || !termsVersion || privacyVersion.length > 30 || termsVersion.length > 30) {
    throw new AppError(503, 'LEGAL_UNAVAILABLE', 'Las versiones de los documentos no están disponibles.');
  }
  return { privacyVersion, termsVersion };
}

function legalAcceptance({ privacyVersion, termsVersion }) {
  text(privacyVersion, 'privacyVersion', 1, 30);
  text(termsVersion, 'termsVersion', 1, 30);
  const current = legalVersions();
  if (current.privacyVersion !== privacyVersion || current.termsVersion !== termsVersion) {
    throw new AppError(409, 'LEGAL_CHANGED', 'Los documentos cambiaron. Actualiza la página y revisa las versiones vigentes.');
  }
  return { create: [
    { documento: 'AVISO_PRIVACIDAD', version: privacyVersion },
    { documento: 'TERMINOS', version: termsVersion },
  ] };
}

function userSchema(value, { admin = false, create = false } = {}) {
  const registration = create && !admin;
  object(value, ['nombre', 'correo', ...(registration ? [] : ['telefono','genero','fechaNacimiento']),
    ...(admin ? ['id', 'tipo', 'estatus'] : []), ...(admin || create ? ['clave'] : [])]);
  const { correo } = forgotPasswordSchema({ correo: value.correo });
  const out = { nombre: text(value.nombre, 'nombre', 3, 100), correo };
  if (create || (value.clave !== undefined && value.clave !== '')) {
    if (typeof value.clave !== 'string' || value.clave.trim().length < 8 || Buffer.byteLength(value.clave) > 72) invalid('clave');
    out.clave = value.clave;
  }
  if (registration) return out;

  const date = text(value.fechaNacimiento, 'fechaNacimiento', 10, 10, true);
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000-') ||
    Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date || Date.parse(date) > Date.now())) invalid('fechaNacimiento');
  out.fechaNacimiento = date ? new Date(date) : null;
  out.genero = text(value.genero, 'genero', 1, 45, true) || null;
  out.telefono = null;
  if (value.telefono != null && value.telefono !== '') {
    out.telefono = normalizePhone(value.telefono);
    if (!out.telefono) invalid('telefono');
  }
  if (admin) {
    if (value.id !== undefined) out.id = id(value.id);
    if (create || value.tipo !== undefined) out.tipo = roleEnum(value.tipo);
    if (create || value.estatus !== undefined) out.estatus = statusEnum(value.estatus);
  }
  return out;
}

function loginSchema(value) {
  object(value, ['correo', 'clave']);
  const { correo } = forgotPasswordSchema({correo: value.correo});
  text(value.clave, 'clave', 1, 72);
  if (Buffer.byteLength(value.clave) > 72) invalid('clave');
  return { correo, clave: value.clave };
}
module.exports = { userSchema, loginSchema, legalVersions, legalAcceptance };
