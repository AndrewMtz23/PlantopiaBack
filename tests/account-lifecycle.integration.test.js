const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { prisma, fixtures } = require('./helpers/fixtures');
const UserService = require('../src/services/UserService');
const request = require('supertest');
const { app } = require('../src/app');
const { signAuthToken, verifyAuthToken } = require('../src/utils/jwt');
let f;
test('password comparison never accepts a plaintext stored password', async () => {
  const { comparePassword } = require('../src/utils/passwords');
  assert.equal(await comparePassword('SyntheticLegacy123!', 'SyntheticLegacy123!'), false);
});
beforeEach(async () => { f = await fixtures(); });
after(() => prisma.$disconnect());
const update = (user, values, actorId = f.users[0].id) => {
  const { nombre, correo } = user;
  return UserService.updateUser(user.id, { nombre, correo, clave: '', ...values }, null, null, actorId);
};
test('an administrator cannot demote the last active administrator through legacy editing', async () => {
  await assert.rejects(update(f.users[0], { tipo: 2 }), error => error.code === 'LAST_ADMIN');
  assert.equal((await prisma.tusuarios.findUnique({ where: { id: f.users[0].id } })).tipo, 'ADMINISTRADOR');
});
test('simultaneous administrator demotions preserve at least one active administrator', async () => {
  const other = await prisma.tusuarios.update({ where: { id: f.users[1].id }, data: { tipo: 'ADMINISTRADOR' } });
  const results = await Promise.allSettled([update(f.users[0], { tipo: 2 }), update(other, { tipo: 2 }, other.id)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(await prisma.tusuarios.count({ where: { tipo: 'ADMINISTRADOR', estatus: 'ACTIVO' } }), 1);
});
test('deactivation followed by reactivation never restores earlier tokens', async () => {
  await update(f.users[1], { estatus: 0 });
  await update(f.users[1], { estatus: 1 });
  const response = await request(app).get('/verInventario').set('Authorization', `Bearer ${f.tokens[1]}`);
  assert.equal(response.status, 401);
  assert.equal((await prisma.tusuarios.findUnique({ where: { id: f.users[1].id } })).tokenVersion, 2);
});
test('tokens require the configured issuer, audience and HS256 algorithm', () => {
  const jwt = require('jsonwebtoken');
  const claims = { idUsuario: f.users[0].id, tipo: 1, tokenVersion: 0 };
  const issuer = process.env.JWT_ISSUER || 'plantopia-api';
  const audience = process.env.JWT_AUDIENCE || 'plantopia-web';
  const signed = verifyAuthToken(signAuthToken(claims));
  assert.equal(signed.iss, issuer);
  assert.equal(signed.aud, audience);
  assert.throws(() => verifyAuthToken(jwt.sign(claims, process.env.JWT_SECRET, { issuer: issuer + '-other', audience })));
  assert.throws(() => verifyAuthToken(jwt.sign(claims, process.env.JWT_SECRET, { issuer, audience: audience + '-other' })));
  assert.throws(() => verifyAuthToken(jwt.sign(claims, process.env.JWT_SECRET)));
  assert.throws(() => verifyAuthToken(jwt.sign(claims, process.env.JWT_SECRET, { algorithm: 'HS384', issuer, audience })));
});
test('password conversion is resumable and leaves existing hashes unchanged', async () => {
  const { checkLegacyPasswords } = require('../scripts/checkLegacyPasswords');
  const { comparePassword } = require('../src/utils/passwords');
  await prisma.tusuarios.update({ where: { id: f.users[1].id }, data: { clave: 'SyntheticLegacy123!' } });
  assert.deepEqual(await checkLegacyPasswords(), { scanned: 4, legacy: 1, converted: 0 });
  assert.deepEqual(await checkLegacyPasswords({ apply: true }), { scanned: 4, legacy: 1, converted: 1 });
  assert.equal(await comparePassword('SyntheticLegacy123!', (await prisma.tusuarios.findUnique({ where: { id: f.users[1].id } })).clave), true);
  assert.equal((await prisma.tusuarios.findUnique({ where: { id: f.users[0].id } })).clave, f.users[0].clave);
  assert.deepEqual(await checkLegacyPasswords({ apply: true }), { scanned: 4, legacy: 0, converted: 0 });
});
test('database outages are operational errors rather than invalid credentials', async () => {
  const original = prisma.tusuarios.findUnique;
  const originalFirst = prisma.tusuarios.findFirst;
  prisma.tusuarios.findUnique = async () => { throw Object.assign(new Error('private database details'), { code: 'P1001' }); };
  prisma.tusuarios.findFirst = prisma.tusuarios.findUnique;
  try {
    const session = await request(app).get('/verInventario').set('Authorization', `Bearer ${f.tokens[0]}`);
    assert.equal(session.status, 503);
    const login = await request(app).post('/auth/login').send({ correo: 'admin@example.test', clave: 'Password123!' });
    assert.equal(login.status, 503);
    assert.doesNotMatch(JSON.stringify(login.body), /private database/);
  } finally { prisma.tusuarios.findUnique = original; prisma.tusuarios.findFirst = originalFirst; }
});
test('deletion anonymizes the account and order snapshot and revokes sessions', async () => {
  const userId = f.users[1].id;
  const order = await prisma.customerOrder.create({ data: {
    userId, folio: 'TEST', idempotencyKey: 'remove', requestHash: 'a'.repeat(64),
    subtotal: 20, total: 20, direccionEnvio: { nombre: 'Alice' }, notas: 'private',
  } });
  await prisma.authAccount.create({ data: { userId, proveedor:'APPLE', providerAccountId:'apple-1' } });
  await UserService.deleteUser(userId, f.users[0].id);
  const user = await prisma.tusuarios.findUniqueOrThrow({where:{id:userId}});
  assert.ok(user.anonymizedAt);
  assert.equal(user.clave, null);
  assert.equal(await prisma.authAccount.count({where:{userId}}),0);
  const retained = await prisma.customerOrder.findUniqueOrThrow({where:{id:order.id}});
  assert.deepEqual(retained.direccionEnvio, {});
  assert.equal(retained.total.toString(),'20');
  await request(app).get('/perfil').set('Authorization','Bearer '+f.tokens[1]).expect(401);
});
test('external identity requires verified email on both sides for linking', async () => {
  const { resolveProviderIdentity } = require('../src/modules/identity/providerIdentity');
  const {id, correo} = f.users[1];
  const identity = { proveedor:'GOOGLE', providerAccountId:'external-1', correo, emailVerified:true };
  await prisma.tusuarios.update({where:{id},data:{emailVerifiedAt:null}});
  await assert.rejects(resolveProviderIdentity(identity), {code:'ACCOUNT_LINK_DENIED'});
  await prisma.tusuarios.update({where:{id},data:{emailVerifiedAt:new Date()}});
  await assert.rejects(resolveProviderIdentity({...identity,emailVerified:false}), {code:'ACCOUNT_LINK_DENIED'});
  assert.equal(await resolveProviderIdentity(identity), id);
  assert.equal(await resolveProviderIdentity({...identity,correo:'other@example.test'}), id);
});
