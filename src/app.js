const express = require('express');
const path = require('node:path');
const authRoutes = require('./routes/authRoutes');
const eventsRoutes = require('./routes/eventsRoutes');
const reservationsRoutes = require('./routes/reservationsRoutes');

const app = express();
const ASSETS_DIRECTORY = path.join(__dirname, '../public/assets');

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.urlencoded({ extended: false, limit: '10kb' }));
app.use(express.json({ limit: '10kb', strict: false }));
app.use('/assets', express.static(ASSETS_DIRECTORY, { fallthrough: false }));

app.get('/', (req, res) => res.redirect(302, '/events'));
app.use(authRoutes);
app.use(eventsRoutes);
app.use(reservationsRoutes);

app.use((req, res) => {
  if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'not_found' });
  res.status(404).send('Not found');
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (req.path.startsWith('/api/')) {
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid_json' });
    }
    return res.status(500).json({ error: 'internal_server_error' });
  }
  res.status(500).send('An unexpected error occurred.');
});

module.exports = app;