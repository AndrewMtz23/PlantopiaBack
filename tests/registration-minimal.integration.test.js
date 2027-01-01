const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { prisma, fixtures } = require('./helpers/fixtures');
const request = require('supertest');
const { app } = require('../src/app');
let f;
const account = { nombre: 'Minimal Customer', correo: 'minimal@example.test', clave: 'Password123!' };
beforeEach(async () => { f = await fixtures(); });
after(() => prisma.$disconnect());
const consent = { privacyVersion: 'test-1', termsVersion: 'test-1' };
async function register() {
  const response = await request(app).post('/auth/register').send({ ...account, ...consent });
  assert.equal(response.status, 201);
  const login = await request(app).post('/auth/login').send({ correo: account.correo, clave: account.clave });
  assert.equal(login.status, 200);
  return { id: response.body.idUsuario, token: login.body.token };
}
const auth = (method, path, token) => request(app)[method](path).set('Authorization', `Bearer ${token}`);

test('minimal account persists empty optional fields and can save its incomplete profile', async () => {
  const { id, token } = await register();
  const stored = await prisma.tusuarios.findUnique({ where: { id } });
  for (const field of ['fechaNacimiento', 'genero', 'telefono']) assert.equal(stored[field], null);
  assert.equal(stored.tipo, 'CLIENTE');
  assert.notEqual(stored.clave, account.clave);
  const saved = await auth('put', '/perfil', token).field('nombre', 'Updated Customer').field('correo', account.correo);
  assert.equal(saved.status, 200);
  assert.ok(!('domicilio' in saved.body.usuario));
  assert.equal((await auth('get', '/perfil', token)).body.usuario.nombre, 'Updated Customer');
});

test('profile and admin preserve undisclosed gender on otherwise incomplete accounts', async () => {
  const { id, token } = await register();
  const profile = { nombre: account.nombre, correo: account.correo, genero: 'PREFIERO NO DECIRLO' };
  assert.equal((await auth('put', '/perfil', token).send(profile)).status, 200);
  const edited = await auth('put', '/editarUsuario', f.tokens[0]).send({ ...profile, id, tipo: 2, estatus: 1 });
  assert.equal(edited.status, 200);
  const stored = await prisma.tusuarios.findUnique({ where: { id } });
  assert.equal(stored.genero, 'PREFIERO NO DECIRLO');
  assert.equal(stored.telefono, null);
  const created = await auth('post', '/crearUsuario', f.tokens[0]).send({ ...account, correo: 'admin-created@example.test', tipo: 2, estatus: 1 });
  assert.equal(created.status, 201);
});

test('invalid optional values and privilege escalation are rejected without changing the account', async () => {
  const { id, token } = await register();
  for (const value of [{ telefono: '123' }, { domicilio: 'xx' }, { fechaNacimiento: 'invalid' }, { codigoPostal: 'abc' }, { tipo: 1 }, { estatus: 0 }]) {
    assert.equal((await request(app).post('/auth/register').send({ ...account, ...consent, ...value })).status, 400);
    assert.equal((await auth('put', '/perfil', token).send({ nombre: account.nombre, correo: account.correo, ...value })).status, 400);
  }
  assert.equal((await auth('put', '/editarUsuario', token).send({ id, nombre: account.nombre, correo: account.correo, tipo: 1 })).status, 403);
  assert.equal((await prisma.tusuarios.findUnique({ where: { id } })).tipo, 'CLIENTE');
});

test('minimal account cannot check out with missing or incomplete delivery details', async () => {
  const { token } = await register();
  assert.equal((await auth('post', '/crearCarrito', token).send({ inventario: f.inventory.id, cantidad: 1 })).status, 200);
  const quote = await auth('get', '/carrito/cotizacion', token);
  assert.equal(quote.status, 200);
  for (const direccionEntrega of [undefined, {}, { nombre: account.nombre, domicilio: 'Calle Prueba 123' }]) {
    const result = await auth('post', '/procesarCompra', token).set('Idempotency-Key', 'minimal-invalid-delivery').send({ quoteHash: quote.body.quoteHash, metodo: 'efectivo', direccionEntrega });
    assert.equal(result.status, 400);
  }
  assert.equal(await prisma.tpagos.count(), 0);
  assert.equal((await prisma.tinventario.findUnique({ where: { id: f.inventory.id } })).cantidad, 5);
});
test('requires current versions and rejects case-insensitive duplicates', async () => {
  await request(app).post('/auth/register').send(account).expect(400);
  await request(app).post('/auth/register').send({ ...account, ...consent, termsVersion:'old' }).expect(409);
  const { id } = await register();
  const rows = await prisma.legalAcceptance.findMany({ where: { userId:id } });
  assert.deepEqual(rows.map(r=>r.documento).sort(), ['AVISO_PRIVACIDAD','TERMINOS']);
  assert.ok(rows.every(r=>r.version==='test-1'));
  await request(app).post('/auth/register').send({ ...account, ...consent, correo:'  MINIMAL@example.test ' }).expect(409);
});

test('registration rate limit is shared across aliases', async () => {
  const statuses = [];
  for (let i = 0; i < 21; i++) statuses.push((await request(app).post(i%2 ? '/api/v1/auth/register' : '/auth/register').send({})).status);
  assert.equal(statuses.at(-1),429);
});

test('login uses the same attempt budget under both prefixes', async () => {
  for (let i = 0; i < 20; i++) {
    const path = i % 2 ? '/api/v1/auth/login' : '/auth/login';
    const result = await request(app).post(path).send({});
    assert.ok([400, 429].includes(result.status));
  }
  await request(app).post('/api/v1/auth/login').send({}).expect(429);
  await request(app).post('/auth/login').send({}).expect(429);
});
