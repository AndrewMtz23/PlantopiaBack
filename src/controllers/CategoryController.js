const CategoryService = require('../services/CategoryService');
const { getRequestIp } = require('../utils/activityLog');

class CategoryController {
  async createCategory(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const category = await CategoryService.createCategory(req.body, requestIp, adminId);
      res.status(201).json(category);
    } catch (error) {
      return next(error);
    }
  }

  async getAllCategories(req, res, next) {
    try {
      const categories = await CategoryService.getAllCategories(req.query);
      res.json(categories);
    } catch (error) {
      return next(error);
    }
  }

  async getCategoryById(req, res, next) {
    try {
      const category = await CategoryService.getCategoryById(req.params.id);
      res.json(category);
    } catch (error) {
      return next(error);
    }
  }

  async updateCategory(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const updated = await CategoryService.updateCategory(req.params.id, req.body, requestIp, adminId);
      res.json(updated);
    } catch (error) {
      return next(error);
    }
  }

  async updateLegacyCategory(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const updated = await CategoryService.updateCategory(req.body.id, req.body, requestIp, adminId);
      res.json(updated);
    } catch (error) {
      return next(error);
    }
  }

  async deleteCategory(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      await CategoryService.deleteCategory(req.params.id, requestIp, adminId);
      res.json({ message: 'Categor�a desactivada correctamente' });
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new CategoryController();
