function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (req.path.startsWith('/api/')) {
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'invalid_json' });
    }
    return res.status(500).json({ error: 'internal_server_error' });
  }
  return res.status(500).send('An unexpected error occurred.');
}

module.exports = errorHandler;
