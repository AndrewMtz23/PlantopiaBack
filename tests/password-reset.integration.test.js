const { test, beforeEach, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { prisma, fixtures } = require('./helpers/fixtures');
process.env.EMAIL_USER = 'sender@example.test';
process.env.EMAIL_PASSWORD = 'synthetic-only';
process.env.PASSWORD_RESET_ORIGIN = 'http://localhost:3000';
const mailer = require('../src/infrastructure/email/passwordResetMailer');
const request = require('supertest');
const { app } = require('../src/app');
let f, messages;
beforeEach(async () => {
  mock.restoreAll();
  const { forgotLimiter, resetLimiter } = require('../src/routes/passwordReset');
  for (const ip of ['127.0.0.1', '::ffff:127.0.0.1']) { forgotLimiter.resetKey(ip); resetLimiter.resetKey(ip); }
  messages = [];
  mock.method(mailer, 'sendResetEmail', async message => { messages.push(message); });
  f = await fixtures();
});
after(async () => { mock.restoreAll(); await prisma.$disconnect(); });
const forgot = (correo = 'alice@example.test', prefix = '/auth') => request(app).post(`${prefix}/forgot-password`).send({ correo });
const reset = (token, extra = {}) => request(app).post('/auth/reset-password').send({ token, nuevaClave: 'NewPassword123!', confirmarClave: 'NewPassword123!', ...extra });
async function issue() {
  assert.equal((await forgot()).status, 202);
  assert.equal(messages.length, 1);
  return new URL(messages[0].url).hash.slice('#token='.length);
}

test('requests conceal account existence, send a trusted link and store only its hash', async () => {
  const known = await forgot(' ALICE@EXAMPLE.TEST ');
  const missing = await forgot('missing@example.test');
  await prisma.tusuarios.update({ where: { id: f.users[2].id }, data: { estatus: 'INACTIVO' } });
  const inactive = await forgot('bob@example.test');
  assert.equal(known.status, 202);
  assert.deepEqual(known.body, missing.body);
  assert.deepEqual(known.body, inactive.body);
  assert.equal(messages.length, 1);
  const link = new URL(messages[0].url);
  assert.equal(link.origin, 'http://localhost:3000');
  assert.equal(link.pathname, '/auth/reset-password');
  assert.equal(link.search, '');
  const token = link.hash.slice(7);
  assert.match(token, /^[a-f0-9]{64}$/);
  const row = await prisma.passwordReset.findUnique({ where: { userId: f.users[1].id } });
  assert.equal(row.tokenHash, createHash('sha256').update(token).digest('hex'));
  assert.ok(row.expiresAt > new Date());
  assert.doesNotMatch(JSON.stringify(known.body), /token|url|alice/);
  assert.equal((await forgot()).status, 202);
  assert.equal(messages.length, 1, 'cooldown prevents repeated email');
});

test('reset changes the password once, revokes sessions and never logs the link', async () => {
  const token = await issue();
  const result = await reset(token);
  assert.equal(result.status, 200);
  assert.equal((await reset(token)).status, 400);
  assert.equal((await request(app).get('/perfil').set('Authorization', `Bearer ${f.tokens[1]}`)).status, 401);
  assert.equal((await request(app).post('/auth/login').send({ correo: 'alice@example.test', clave: 'Password123!' })).status, 401);
  assert.equal((await request(app).post('/auth/login').send({ correo: 'alice@example.test', clave: 'NewPassword123!' })).status, 200);
  assert.equal(await prisma.passwordReset.count(), 0);
  const logs = await prisma.tlogs.findMany();
  assert.ok(logs.some(row => row.accion === 'recuperar_contrasena'));
  assert.ok(!JSON.stringify(logs).includes(token));
});

test('expired, superseded and invalid links cannot reset a password', async () => {
  const first = await issue();
  await prisma.passwordReset.update({ where: { userId: f.users[1].id }, data: { expiresAt: new Date(0), requestedAt: new Date(0) } });
  assert.equal((await reset(first)).status, 400);
  assert.equal((await forgot()).status, 202);
  const second = new URL(messages[1].url).hash.slice(7);
  assert.equal((await reset(first)).status, 400);
  assert.equal((await reset('0'.repeat(64))).status, 400);
  assert.equal((await reset(second)).status, 200);
});

test('concurrent uses have exactly one winner', async () => {
  const token = await issue();
  const responses = await Promise.all([reset(token), reset(token)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 400]);
  assert.equal((await prisma.tusuarios.findUnique({ where: { id: f.users[1].id } })).tokenVersion, 1);
});

test('changed email, changed credentials or deactivation invalidates outstanding links', async () => {
  for (const data of [{ correo: 'changed@example.test' }, { tokenVersion: 1 }, { estatus: 'INACTIVO' }]) {
    await prisma.tusuarios.update({ where: { id: f.users[1].id }, data: { correo: 'alice@example.test', tokenVersion: 0, estatus: 'ACTIVO' } });
    await prisma.passwordReset.deleteMany();
    messages.length = 0;
    const token = await issue();
    await prisma.tusuarios.update({ where: { id: f.users[1].id }, data });
    assert.equal((await reset(token)).status, 400);
  }
});

test('invalid passwords, mismatched confirmation and extra permissions do not consume the link', async () => {
  const token = await issue();
  for (const extra of [{ nuevaClave: 'short' }, { confirmarClave: 'Other123!' }, { tipo: 1 }, { nuevaClave: 'A1!' + 'é'.repeat(36), confirmarClave: 'A1!' + 'é'.repeat(36) }]) {
    assert.equal((await reset(token, extra)).status, 400);
  }
  assert.equal((await request(app).post('/auth/forgot-password').send({ correo: 'invalid', tipo: 1 })).status, 400);
  assert.equal((await reset(token)).status, 200);
});

test('legacy and versioned requests share a recovery rate limit', async () => {
  // The limiter has a fixed 10/hour budget; earlier requests may already exhaust it.
  const results = [];
  for (let i = 0; i < 11; i++) results.push(await forgot('missing@example.test', i % 2 ? '/api/v1/auth' : '/auth'));
  assert.equal(results.at(-1).status, 429);
  assert.ok(results.at(-1).headers['retry-after']);
});

test('simultaneous requests send only one link within the account cooldown', async () => {
  const responses = await Promise.all([forgot(), forgot()]);
  assert.deepEqual(responses.map(r => r.status), [202, 202]);
  assert.equal(messages.length, 1);
  assert.equal(await prisma.passwordReset.count(), 1);
});

test('SMTP failure clears only the failed link and allows another request', async () => {
  const service = require('../src/services/PasswordResetService');
  const job = await service.requestReset({ correo: 'alice@example.test' });
  mock.method(mailer, 'sendResetEmail', async () => { throw new Error('private SMTP diagnostics'); });
  await service.deliver(job);
  assert.equal(await prisma.passwordReset.count(), 0);
  const retry = await service.requestReset({ correo: 'alice@example.test' });
  assert.ok(retry);
  await service.deliver(job);
  assert.equal(await prisma.passwordReset.count(), 1, 'late failure must not remove a newer token');
});

test('missing mail configuration is unavailable for all accounts without token creation', async () => {
  const previous = process.env.EMAIL_PASSWORD;
  delete process.env.EMAIL_PASSWORD;
  try {
    assert.equal((await forgot()).status, 503);
    assert.equal((await forgot('missing@example.test')).status, 503);
    assert.equal(await prisma.passwordReset.count(), 0);
  } finally { process.env.EMAIL_PASSWORD = previous; }
});
