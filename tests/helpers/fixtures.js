const { getTestDatabaseUrl } = require('./testDatabase');
const target = getTestDatabaseUrl();
process.env.DATABASE_URL = target;
// Use the flat test tariff unless a scenario explicitly configures postal zones.
process.env.DELIVERY_RATES = '';
process.env.CHECKOUT_RATE_LIMIT = '100';
process.env.JWT_SECRET = require('node:crypto').randomBytes(32).toString('hex');
process.env.TERMS_VERSION = process.env.PRIVACY_VERSION = 'test-1';
const { roleEnum, roleNumber } = require('../../src/modules/identity/enums');
// Never send real email from tests, even when the local .env has SMTP credentials.
require('../../src/infrastructure/email/passwordResetMailer').sendVerificationEmail = async () => {};
const prisma = require('../../src/config/prisma');
const { signAuthToken } = require('../../src/utils/jwt');
const { hashPassword } = require('../../src/utils/passwords');
async function fixtures() {
  await prisma.$executeRawUnsafe('TRUNCATE payment_events, orders, tlogs, tventas, tpedido, tlista, tproducto_imagenes, tinventario, tpagos, tproductos, tproveedores, tsucursales, tusuarios, tcategorias RESTART IDENTITY CASCADE');
  const password = await hashPassword('Password123!');
  const users = [];
  for (const [name, tipo] of [['admin', 1], ['alice', 2], ['bob', 2], ['courier', 4]]) {
    users.push(await prisma.tusuarios.create({ data: { nombre: name, tipo: roleEnum(tipo), estatus: 'ACTIVO', clave: password,
      correo: `${name}@example.test`, fechaNacimiento: new Date('1990-01-01'), genero: 'otro', telefono: '4421234567' } }));
  }
  const provider = await prisma.tproveedores.create({ data: { estatus: 'ACTIVO', marca: 'Test', representante: 'Test', telefono: '4421234567', correo: 'p@example.test', direccion: 'Test', fechaContrato: new Date('2026-01-01') } });
  const branch = await prisma.tsucursales.create({ data: { estatus: 'ACTIVO', gerenteId: users[0].id, nombre: 'Test', telefono: '4421234567', direccion: 'Test' } });
  const category = await prisma.tcategorias.create({ data: { nombre: 'Test', slug: 'test' } });
  const product = await prisma.tproductos.create({ data: { estatus: 'ACTIVO', nombre: 'Planta', detalles: 'Test', categoriaId: category.id, sku: 'TEST', slug: 'test', precioCompra: 50, precioVenta: 100 } });
  const inventory = await prisma.tinventario.create({ data: { estatus: 'ACTIVO', sucursal: branch.id, proveedor: provider.id, producto: product.id, cantidad: 5 } });
  const tokens = users.map(user => signAuthToken({ idUsuario: user.id, tipo: roleNumber(user.tipo), tokenVersion: user.tokenVersion || 0 }));
  return { users, tokens, inventory, product, branch, provider, category };
}
async function cashOrder(f) {
  const { getQuote, checkout } = require('../../src/services/CheckoutService');
  const userId = f.users[1].id;
  await prisma.tpedido.create({ data: { usuario: userId, inventario: f.inventory.id, cantidad: 1 } });
  const quote = await getQuote(userId);
  const direccionEntrega = { nombre: 'Ana Test', telefono: '4421112222', domicilio: 'Avenida del Sol 123',
    ciudad: 'Querétaro', estadoDireccion: 'Querétaro', codigoPostal: '76000' };
  return checkout({ userId, idempotencyKey: require('node:crypto').randomUUID(),
    payload: { metodo: 'efectivo', direccionEntrega, quoteHash: quote.quoteHash } });
}
module.exports = { prisma, fixtures, cashOrder };
