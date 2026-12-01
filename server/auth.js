import cookieSession from 'cookie-session';

// the session cookie carries an opaque id only; user data lives server side.
// httpOnly keeps it away from any javascript, so an xss cannot steal it.
export function sessionMiddleware() {
  return cookieSession({
    name: 'registry.sid',
    keys: [process.env.SESSION_SECRET || 'registry-dev-secret'],
    maxAge: 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  });
}

export function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'authentication required' });
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ error: 'authentication required' });
    }
    if (!roles.includes(req.session.user.role)) {
      return res.status(403).json({ error: `requires role: ${roles.join(' or ')}` });
    }
    next();
  };
}
