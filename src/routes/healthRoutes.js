const express = require('express');
const healthService = require('../services/healthService');

function createHealthRouter(health = healthService) {
  const router = express.Router();

  router.get('/health', async (req, res) => {
    try {
      await health.checkDatabase();
      return res.status(200).json({ status: 'ok', db: 'ok' });
    } catch {
      return res.status(503).json({ status: 'error', db: 'down' });
    }
  });

  return router;
}

module.exports = createHealthRouter();
module.exports.createHealthRouter = createHealthRouter;
