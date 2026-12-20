const express = require('express');
const path = require('node:path');
const authRoutes = require('./routes/authRoutes');
const eventsRoutes = require('./routes/eventsRoutes');
const healthRoutes = require('./routes/healthRoutes');
const reservationsRoutes = require('./routes/reservationsRoutes');
const errorHandler = require('./middleware/errorHandler');
const healthService = require('./services/healthService');

const ASSETS_DIRECTORY = path.join(__dirname, '../public/assets');

function createApp({ health = healthService } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.urlencoded({ extended: false, limit: '10kb' }));
  app.use(express.json({ limit: '10kb', strict: false }));
  app.use('/assets', express.static(ASSETS_DIRECTORY, { fallthrough: true }));

  app.use(healthRoutes.createHealthRouter(health));
  app.get('/', (req, res) => res.redirect(302, '/events'));
  app.use(authRoutes);
  app.use(eventsRoutes);
  app.use(reservationsRoutes);

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not_found' });
    return res.status(404).send('Not found');
  });

  app.use(errorHandler);
  return app;
}

const app = createApp();
app.createApp = createApp;

module.exports = app;