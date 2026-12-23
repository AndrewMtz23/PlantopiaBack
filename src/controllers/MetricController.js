const MetricService = require('../services/MetricService');

class MetricController {
  async getDashboard(req, res, next) {
    try {
      res.json(await MetricService.getDashboardSummary());
    } catch (error) { next(error); }
  }

  async getLogs(req, res, next) {
    try {
      res.json(await MetricService.getRecentLogs(req.query.limit ?? 50, req.query));
    } catch (error) { next(error); }
  }

  async getLogById(req, res, next) {
    try {
      const log = await MetricService.getLogById(req.params.id);
      if (!log) return res.status(404).json({ error: 'Log no encontrado' });
      res.json(log);
    } catch (error) { next(error); }
  }

  async getSalesByBranch(req, res, next) {
    try {
      res.json(await MetricService.getSalesByBranch(req.query));
    } catch (error) { next(error); }
  }
}

module.exports = new MetricController();
