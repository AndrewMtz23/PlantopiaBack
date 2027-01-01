const prisma = require('../../config/prisma');
const { parsePagination } = require('../../shared/http/pagination');
const { object } = require('../../shared/http/validate');
const AppError = require('../../utils/AppError');

async function directory(model, query = {}, { where = {}, select, order = 'nombre', dto = row => row }) {
  object(query, ['page', 'pageSize']);
  const legacy = !Object.keys(query).length;
  const { page, pageSize, skip, take } = parsePagination(legacy ? { pageSize: 100 } : query);
  const [rows, total] = await prisma.$transaction([
    model.findMany({ where, select, skip, take, orderBy: [{ [order]: 'asc' }, { id: 'asc' }] }),
    model.count({ where }),
  ], { isolationLevel: 'RepeatableRead' });
  if (legacy && total > take) throw new AppError(409, 'PAGINATION_REQUIRED', 'Especifica página y tamaño de página.');
  const items = rows.map(dto);
  return legacy ? items : { items, total, page, pageSize };
}
module.exports = { directory };
