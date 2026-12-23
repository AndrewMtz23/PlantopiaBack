const test = require('node:test');
const assert = require('node:assert/strict');
const { userSchema } = require('../src/modules/identity/userSchemas');
const base = { nombre: 'Cliente Ejemplo', correo: 'cliente@example.test', clave: 'Password123!' };
test('birth dates must exist in the calendar while remaining optional', () => {
 for (const fechaNacimiento of ['2026-02-31', '2025-02-29', '2026-04-31', '0000-01-01']) assert.throws(() => userSchema({nombre:base.nombre, correo:base.correo, fechaNacimiento}));
 for (const fechaNacimiento of ['', '2024-02-29', '2000-01-31']) assert.equal(userSchema({nombre:base.nombre, correo:base.correo, fechaNacimiento}).fechaNacimiento?.toISOString().slice(0,10) || '', fechaNacimiento);
});
test('minimal registration normalizes missing profile data without fabricated values', () => {
 assert.deepEqual(userSchema(base, {create:true}), base);
});
test('incomplete profile can be saved and preference can be retained', () => {
 const { clave: _clave, ...profile } = base;
 assert.equal(userSchema({ ...profile, genero: 'PREFIERO NO DECIRLO' }).genero, 'PREFIERO NO DECIRLO');
});
test('optional fields remain validated when provided and public roles stay forbidden', () => {
 for (const payload of [{telefono:'4421234567'},{telefono:'123'},{fechaNacimiento:'invalid'},{domicilio:'Calle principal 123'},{genero:'x'.repeat(21)},{tipo:1},{estatus:1},{nombre:'x'},{clave:'short'}]) {
  assert.throws(() => userSchema({...base,...payload}, {create:true}), {code:'INVALID_INPUT'});
 }
});
test('bcrypt limit measured in bytes at login', () => {
 const { loginSchema } = require('../src/modules/identity/userSchemas');
 assert.throws(() => loginSchema({correo:base.correo,clave:'é'.repeat(37)}),{code:'INVALID_INPUT'});
});
