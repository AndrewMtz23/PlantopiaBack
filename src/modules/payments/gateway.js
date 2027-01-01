const { createHmac, createHash, timingSafeEqual } = require('node:crypto');
const AppError = require('../../utils/AppError');

function validAmount(value) {
  return typeof value === 'string' && /^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(value) && /[1-9]/.test(value);
}

function validId(value, max = 160) {
  return typeof value === 'string' && value.length <= max && /^[a-zA-Z0-9._:-]+$/.test(value);
}

function verifyEvent(raw, signature) {
  if (!Buffer.isBuffer(raw) || !/^[a-f0-9]{64}$/i.test(signature || '') ||
      !timingSafeEqual(createHmac('sha256', process.env.FAKE_WEBHOOK_SECRET).update(raw).digest(), Buffer.from(signature, 'hex'))) {
    throw new AppError(401, 'INVALID_SIGNATURE', 'Firma de evento inválida.');
  }
  const invalid = new AppError(400, 'INVALID_EVENT', 'Evento de pago inválido.');
  let event;
  try {
    event = JSON.parse(raw.toString('utf8'));
  } catch {
    throw invalid;
  }
  if (!event || Object.keys(event).length !== 5 || !validId(event.eventId) || !validId(event.referencia) ||
      !validAmount(event.monto) || typeof event.moneda !== 'string' || !/^[A-Z]{3}$/.test(event.moneda) ||
      !['PAGADO', 'AUTORIZADO', 'FALLIDO', 'CANCELADO'].includes(event.tipo)) throw invalid;
  const { eventId, referencia, tipo, monto, moneda } = event;
  return { eventId, referencia, tipo, monto, moneda };
}

// Cada adaptador usa la misma clave en reintentos, incluso si se perdió la respuesta.
function fakeReference(prefix, key) {
  return prefix + createHash('sha256').update(key).digest('hex');
}

const fake = {
  proveedor: 'fake',
  verifyEvent,
  async createCharge(payment) {
    return { referencia: fakeReference('ch_', payment.idempotencyKey) };
  },
  async refund(payment, refund) {
    return { referencia: fakeReference('re_', refund.idempotencyKey), estado: 'COMPLETADO' };
  },
};

function getGateway(provider = 'fake') {
  if (provider === 'fake' && process.env.NODE_ENV === 'test' && process.env.FAKE_WEBHOOK_SECRET) return fake;
  throw new AppError(503, 'GATEWAY_UNAVAILABLE', 'Pasarela no disponible.');
}

module.exports = { getGateway, validAmount, validId };
