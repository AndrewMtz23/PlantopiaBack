const BranchService = require('../services/BranchService');
const { getRequestIp } = require('../utils/activityLog');

class BranchController {
  // Sucursales
  async createBranch(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const branch = await BranchService.createBranch(req.body, requestIp, adminId);
      res.status(201).json(branch);
    } catch (error) {
      return next(error);
    }
  }

  async getAllBranches(req, res, next) {
    try {
      const branches = await BranchService.getAllBranches(req.query);
      res.json(branches);
    } catch (error) {
      return next(error);
    }
  }

  async getPublicBranches(req, res, next) {
    try {
      const branches = await BranchService.getPublicBranches(req.query);
      res.json(branches);
    } catch (error) {
      return next(error);
    }
  }

  async getManagers(req, res, next) {
    try {
      const managers = await BranchService.getManagers(req.query);
      res.json(managers);
    } catch (error) {
      return next(error);
    }
  }

  async updateBranch(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const updated = await BranchService.updateBranch(req.body.id, req.body, requestIp, adminId);
      res.json(updated);
    } catch (error) {
      return next(error);
    }
  }

  async deleteBranch(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const updated = await BranchService.deactivateBranch(req.params.id, requestIp, adminId);
      res.json(updated);
    } catch (error) {
      return next(error);
    }
  }

  // Proveedores
  async createProvider(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const provider = await BranchService.createProvider(req.body, requestIp, adminId);
      res.status(201).json(provider);
    } catch (error) {
      return next(error);
    }
  }

  async getAllProviders(req, res, next) {
    try {
      const providers = await BranchService.getAllProviders(req.query);
      res.json(providers);
    } catch (error) {
      return next(error);
    }
  }

  async updateProvider(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const updated = await BranchService.updateProvider(req.body.id, req.body, requestIp, adminId);
      res.json(updated);
    } catch (error) {
      return next(error);
    }
  }

  async deleteProvider(req, res, next) {
    try {
      const requestIp = getRequestIp(req);
      const adminId = Number(req.auth?.idUsuario);
      const updated = await BranchService.deactivateProvider(req.params.id, requestIp, adminId);
      res.json(updated);
    } catch (error) {
      return next(error);
    }
  }
}

module.exports = new BranchController();
