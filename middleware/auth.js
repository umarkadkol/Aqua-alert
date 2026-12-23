/**
 * Ensures the request has an active authenticated user session.
 */
function requireAuth(req, res, next) {
  if (!req.session || !req.session.userId) {
    return res.status(401).json({
      error: 'Authentication required. Please log in to continue.',
    });
  }
  return next();
}

module.exports = { requireAuth };
