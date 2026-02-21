const { HttpError } = require('../utils/http-error');

function requireAdminSession(req, _res, next) {
  const sessionUser = req.session?.adminFin;
  if (!sessionUser || !sessionUser.isAuthenticated) {
    return next(new HttpError(401, 'No autenticado.'));
  }

  return next();
}

module.exports = {
  requireAdminSession
};
