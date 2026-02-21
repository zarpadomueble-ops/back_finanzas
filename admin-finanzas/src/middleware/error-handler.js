function errorHandler(error, _req, res, _next) {
  if (error?.code === 'EBADCSRFTOKEN') {
    return res.status(403).json({
      ok: false,
      error: 'CSRF token inválido o ausente.'
    });
  }

  if (error?.message === 'Origen no permitido por CORS') {
    return res.status(403).json({
      ok: false,
      error: error.message
    });
  }

  const status = Number(error?.status) || 500;
  const payload = {
    ok: false,
    error: error?.message || 'Error interno del servidor.'
  };

  if (error?.details) {
    payload.details = error.details;
  }

  if (status >= 500) {
    console.error('[admin-finanzas] error:', error);
  }

  return res.status(status).json(payload);
}

module.exports = { errorHandler };
