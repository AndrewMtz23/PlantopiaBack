const CategoryRepository = require('../repositories/CategoryRepository');
const { writeActivityLog } = require('../utils/activityLog');
const { id } = require('../shared/http/validate');
const { categoryData } = require('../modules/catalog/productSchemas');
const { directory } = require('../modules/catalog/directory');
const AppError = require('../utils/AppError');

const select = { id: true, nombre: true, slug: true, descripcion: true, color: true, icon: true, isActive: true };

async function save(categoryId, data, actorId, action) {
  const category = categoryId === null ? await CategoryRepository.create(data)
    : await CategoryRepository.update(id(categoryId), data);
  await writeActivityLog(null, {
    usuario: actorId, modulo: 'categorias', accion: action, descripcion: action,
    entidad: 'tcategorias', entidadId: category.id,
  });
  return category;
}

class CategoryService {
  createCategory(payload, requestIp, actorId) {
    return save(null, categoryData(payload, true), actorId, 'crear_categoria');
  }

  getAllCategories(query) {
    return directory(CategoryRepository.model, query, { where: { isActive: true }, select });
  }

  async getCategoryById(categoryId) {
    const row = await CategoryRepository.findOne({ where: { id: id(categoryId), isActive: true }, select });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Categoría no encontrada.');
    return row;
  }

  updateCategory(categoryId, payload, requestIp, actorId) {
    return save(id(categoryId), categoryData(payload), actorId, 'actualizar_categoria');
  }

  deleteCategory(categoryId, requestIp, actorId) {
    return save(id(categoryId), { isActive: false }, actorId, 'desactivar_categoria');
  }
}

module.exports = new CategoryService();
