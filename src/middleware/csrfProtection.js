function requireSameOrigin(req, res, next) {
  const origin = req.get('origin');
  if (!origin) return res.sendStatus(403);

  const allowedOrigins = new Set([`${req.protocol}://${req.host}`]);
  const publicBaseUrl = process.env.PUBLIC_BASE_URL || (
    process.env.CODESPACE_NAME
      ? `http://localhost:${Number(process.env.PORT) || 3000}`
      : null
  );
  if (publicBaseUrl) {
    try {
      allowedOrigins.add(new URL(publicBaseUrl).origin);
    } catch {
      return res.sendStatus(500);
    }
  }

  if (!allowedOrigins.has(origin)) return res.sendStatus(403);
  return next();
}

module.exports = { requireSameOrigin };
