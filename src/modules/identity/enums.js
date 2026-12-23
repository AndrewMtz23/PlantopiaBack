const { invalid } = require('../../shared/http/validate');

const roles = [null, 'ADMINISTRADOR', 'CLIENTE', 'EMPLEADO', 'REPARTIDOR'];
const statuses = ['INACTIVO', 'ACTIVO'];

function toEnum(values, number, field) {
  if (!['number', 'string'].includes(typeof number) || !/^[0-4]$/.test(String(number)) || !values[number]) invalid(field);
  return values[number];
}

function toNumber(values, value, field) {
  if (!value || !values.includes(value)) invalid(field);
  return values.indexOf(value);
}

const roleNumber = role => toNumber(roles, role, 'tipo');
const statusNumber = status => toNumber(statuses, status, 'estatus');
const roleEnum = number => toEnum(roles, number, 'tipo');
const statusEnum = number => toEnum(statuses, number, 'estatus');
const userDto = user => ({ ...user, tipo: roleNumber(user.tipo), estatus: statusNumber(user.estatus) });

module.exports = { roleNumber, statusNumber, roleEnum, statusEnum, userDto };
