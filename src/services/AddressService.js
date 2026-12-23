const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { object, text, invalid } = require('../shared/http/validate');
const { parseDelivery, deliveryFields } = require('../modules/identity/deliveryAddress.mts');

function parse(value) {
  object(value, [...deliveryFields, 'etiqueta', 'predeterminada']);
  const etiqueta = text(value.etiqueta, 'etiqueta', 1, 40);
  if (value.predeterminada !== undefined && typeof value.predeterminada !== 'boolean') invalid('predeterminada');
  const parsed = parseDelivery(value, 'book');
  if (parsed.field) invalid(parsed.field);
  // An edit without coordinates must also clear the previous location.
  return { etiqueta, latitud: null, longitud: null, ...parsed.address };
}
const missing = () => new AppError(404, 'ADDRESS_NOT_FOUND', 'No se encontró la dirección.');
const serialize = ({ userId: _userId, createdAt: _createdAt, updatedAt: _updatedAt, ...row }) => ({ ...row, latitud: row.latitud === null ? null : Number(row.latitud), longitud: row.longitud === null ? null : Number(row.longitud) });
const locked = (userId, operation) => prisma.$transaction(async tx => {
  await tx.$queryRaw`SELECT id FROM tusuarios WHERE id = ${userId} FOR UPDATE`;
  return operation(tx);
}, { isolationLevel: 'ReadCommitted' });
async function list(userId) {
  return (await prisma.customerAddress.findMany({ where: { userId }, orderBy: [{ predeterminada: 'desc' }, { id: 'asc' }] })).map(serialize);
}
async function save(userId, addressId, payload) {
  const data = parse(payload);
  return locked(userId, async tx => {
    const current = addressId ? await tx.customerAddress.findFirst({ where: { id: addressId, userId } }) : null;
    if (addressId && !current) throw missing();
    const count = await tx.customerAddress.count({ where: { userId } });
    if (!addressId && count >= 20) throw new AppError(409, 'ADDRESS_LIMIT', 'Puedes guardar hasta 20 direcciones.');
    // A default can only be replaced by selecting another address, never by leaving the book without one.
    const predeterminada = payload.predeterminada === true || Boolean(current?.predeterminada) || count === 0;
    if (predeterminada) await tx.customerAddress.updateMany({ where: { userId, predeterminada: true }, data: { predeterminada: false } });
    const row = addressId
      ? await tx.customerAddress.update({ where: { id: addressId }, data: { ...data, predeterminada } })
      : await tx.customerAddress.create({ data: { ...data, userId, predeterminada } });
    return serialize(row);
  });
}
async function remove(userId, addressId) {
  return locked(userId, async tx => {
    const current = await tx.customerAddress.findFirst({ where: { id: addressId, userId } });
    if (!current) throw missing();
    await tx.customerAddress.delete({ where: { id: addressId } });
    if (current.predeterminada) {
      const next = await tx.customerAddress.findFirst({ where: { userId }, orderBy: { id: 'asc' } });
      if (next) await tx.customerAddress.update({ where: { id: next.id }, data: { predeterminada: true } });
    }
  });
}
async function setDefault(userId, addressId, payload) {
  object(payload, []);
  return locked(userId, async tx => {
    const current = await tx.customerAddress.findFirst({ where: { id: addressId, userId } });
    if (!current) throw missing();
    await tx.customerAddress.updateMany({ where: { userId, predeterminada: true }, data: { predeterminada: false } });
    return serialize(await tx.customerAddress.update({ where: { id: addressId }, data: { predeterminada: true } }));
  });
}
module.exports = { list, save, remove, setDefault };
