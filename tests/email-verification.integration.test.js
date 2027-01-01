const { test, beforeEach, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { prisma, fixtures } = require('./helpers/fixtures');
process.env.EMAIL_USER = 'sender@example.test';
process.env.EMAIL_PASSWORD = 'synthetic';
process.env.PASSWORD_RESET_ORIGIN = 'http://localhost:3000';
const mailer = require('../src/infrastructure/email/passwordResetMailer');
const request = require('supertest');
const { app } = require('../src/app');
let f, messages;
beforeEach(async () => {
  const { requestLimiter, confirmLimiter } = require('../src/routes/emailVerification');
  for (const ip of ['127.0.0.1', '::ffff:127.0.0.1']) { requestLimiter.resetKey(ip); confirmLimiter.resetKey(ip); }
  messages = [];
  mock.method(mailer, 'sendVerificationEmail', async job => { messages.push(job); });
  f = await fixtures();
});
after(() => prisma.$disconnect());
const send = correo => request(app).post('/auth/request-email-verification').send({ correo });
const verify = token => request(app).post('/auth/verify-email').send({ token });
const issue = async () => { assert.equal((await send('alice@example.test')).status, 202); return new URL(messages.at(-1).url).hash.slice(7); };
test('verification is single-use, persists a server date and exposes state in profile', async () => {
  const token = await issue();
  assert.equal((await verify(token)).status, 200);
  assert.equal((await verify(token)).status, 400);
  const profile = await request(app).get('/perfil').set('Authorization', `Bearer ${f.tokens[1]}`);
  assert.ok(profile.body.usuario.emailVerifiedAt);
  const known = await send('alice@example.test'), missing = await send('missing@example.test');
  assert.deepEqual(known.body, missing.body);
  assert.equal(messages.length, 1);
});
test('expired links and changed email cannot verify an account', async () => {
  const token = await issue();
  await prisma.emailVerification.update({ where: { userId: f.users[1].id }, data: { expiresAt: new Date(0) } });
  assert.equal((await verify(token)).status, 400);
  await prisma.emailVerification.deleteMany();
  const next = await issue();
  await prisma.tusuarios.update({ where: { id: f.users[1].id }, data: { correo: 'new@example.test' } });
  assert.equal((await verify(next)).status, 400);
});
test('changing email clears verification even through administrative updates', async () => {
  assert.equal((await verify(await issue())).status, 200);
  await prisma.tusuarios.update({ where: { id: f.users[1].id }, data: { correo: 'changed@example.test' } });
  assert.equal((await prisma.tusuarios.findUnique({ where: { id: f.users[1].id } })).emailVerifiedAt, null);
});
test('concurrent confirmation has only one winner and clients cannot forge verification', async () => {
  const token = await issue();
  assert.deepEqual((await Promise.all([verify(token), verify(token)])).map(r => r.status).sort(), [200, 400]);
  assert.equal((await request(app).put('/perfil').set('Authorization', `Bearer ${f.tokens[1]}`).send({ nombre: 'Alice', correo: 'alice@example.test', emailVerifiedAt: new Date().toISOString() })).status, 400);
});

test('registration schedules verification without blocking account creation', async () => {
  const response = await request(app).post('/auth/register').send({privacyVersion:'test-1',termsVersion:'test-1',nombre:'New Customer',correo:'new@example.test',clave:'Password123!'});
  assert.equal(response.status, 201);
  // Wait for the post-response delivery task, bounded independently of SMTP.
  for (let n=0; n<50 && !messages.length; n++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(messages.length,1);
  assert.equal(messages[0].to,'new@example.test');
  assert.equal((await prisma.tusuarios.findUnique({where:{id:response.body.idUsuario}})).emailVerifiedAt,null);
});

test('resend rate limits are shared across aliases and links are not returned', async () => {
  for (let n=0;n<10;n++) {
    const result=await request(app).post(n%2?'/api/v1/auth/request-email-verification':'/auth/request-email-verification').send({correo:'missing@example.test'});
    assert.equal(result.status,202);
    assert.doesNotMatch(JSON.stringify(result.body),/token|url/);
  }
  const limited = await send('missing@example.test');
  assert.equal(limited.status,429);
  assert.match(limited.headers['content-type'], /application\/json/);
  assert.equal(limited.body.error.code, 'RATE_LIMITED');
});
