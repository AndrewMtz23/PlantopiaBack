const { Prisma } = require('@prisma/client');
const { randomUUID } = require('node:crypto');
const { object, text, id, invalid } = require('../../shared/http/validate');
const { statusEnum } = require('../identity/enums');

function slugify(name) {
  return name.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function productSchema(value, { create = false } = {}) {
  object(value, ['id', 'estatus', 'nombre', 'detalles', 'categoriaId', 'precioCompra', 'precioVenta', 'rutaPrincipal', 'sku', 'slug']);
  const out = {};
  if (value.id !== undefined) id(value.id);
  if (create || value.nombre !== undefined) out.nombre = text(value.nombre, 'nombre', 1, 150);
  if (create || value.detalles !== undefined) out.detalles = text(value.detalles, 'detalles', 0, 10000, true);
  if (create || value.categoriaId !== undefined) out.categoriaId = id(value.categoriaId, 'categoriaId');
  for (const field of ['precioCompra', 'precioVenta']) {
    if (value[field] !== undefined || create) {
      if (!['number', 'string'].includes(typeof value[field]) || !/^\d{1,10}(\.\d{1,2})?$/.test(String(value[field]))) invalid(field);
      out[field] = new Prisma.Decimal(String(value[field]));
    }
  }
  if (create || value.estatus !== undefined) out.estatus = statusEnum(value.estatus === undefined ? 1 : value.estatus);
  if (value.sku !== undefined) out.sku = text(value.sku, 'sku', 1, 64);
  if (value.slug !== undefined) {
    out.slug = text(value.slug, 'slug', 1, 180);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(out.slug)) invalid('slug');
  }
  if (create) {
    const code = randomUUID().slice(0, 12);
    out.sku ??= 'P-' + code.toUpperCase();
    out.slug ??= (slugify(out.nombre) || 'producto') + '-' + code;
  }
  if (value.rutaPrincipal !== undefined) {
    const ruta = text(value.rutaPrincipal, 'rutaPrincipal', 0, 500, true);
    if (ruta && !/^\/uploads\/media\/product-[a-f0-9-]+\.webp$/.test(ruta)
      && (!URL.canParse(ruta) || !['http:', 'https:'].includes(new URL(ruta).protocol))) invalid('rutaPrincipal');
    out.rutaPrincipal = ruta;
  }
  return out;
}

function fields(payload, required, lengths, extra, create) {
  object(payload, ['id', ...Object.keys(lengths), ...extra]);
  if (payload.id !== undefined) id(payload.id);
  const data = {};
  for (const [key, max] of Object.entries(lengths)) {
    if (payload[key] !== undefined || create) data[key] = text(payload[key], key, key === required ? 1 : 0, max, key !== required);
  }
  if (extra.includes('estatus') && (create || payload.estatus !== undefined)) data.estatus = statusEnum(payload.estatus === undefined ? 1 : payload.estatus);
  if (data.telefono && !/^\d{10}$/.test(data.telefono)) invalid('telefono');
  return data;
}

function branchData(payload, create = false) {
  const data = fields(payload, 'nombre', { nombre: 100, telefono: 10, direccion: 450 }, ['estatus', 'gerenteId', 'latitud', 'longitud'], create);
  if (payload.gerenteId !== undefined) data.gerenteId = [null, ''].includes(payload.gerenteId) ? null : id(payload.gerenteId, 'gerenteId');
  for (const [field, max] of [['latitud', 90], ['longitud', 180]]) {
    const value = payload[field];
    if (value === undefined) continue;
    if ([null, ''].includes(value)) data[field] = null;
    else {
      if (!['string', 'number'].includes(typeof value) || !/^-?\d{1,3}(\.\d{1,16})?$/.test(String(value)) || Math.abs(Number(value)) > max) invalid(field);
      data[field] = new Prisma.Decimal(String(value)).toDecimalPlaces(8);
    }
  }
  return data;
}

function providerData(payload, create = false) {
  const data = fields(payload, 'marca', { marca: 100, representante: 100, telefono: 10, direccion: 450, correo: 254 }, ['estatus', 'fechaContrato'], create);
  if (data.correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.correo)) invalid('correo');
  const date = payload.fechaContrato;
  if (date !== undefined) {
    if ([null, ''].includes(date)) data.fechaContrato = null;
    else {
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) invalid('fechaContrato');
      data.fechaContrato = new Date(date);
      if (!Number.isFinite(data.fechaContrato.getTime()) || data.fechaContrato.toISOString().slice(0, 10) !== date) invalid('fechaContrato');
    }
  }
  return data;
}

function categoryData(payload, create = false) {
  const data = fields(payload, 'nombre', { nombre: 100, descripcion: 255, icon: 50, color: 20 }, ['isActive'], create);
  if (data.nombre) {
    data.slug = slugify(data.nombre);
    if (!data.slug || data.slug.length > 100) invalid('nombre');
  }
  if (payload.isActive !== undefined) {
    if (typeof payload.isActive !== 'boolean') invalid('isActive');
    data.isActive = payload.isActive;
  }
  return data;
}
module.exports = { productSchema, branchData, providerData, categoryData };
