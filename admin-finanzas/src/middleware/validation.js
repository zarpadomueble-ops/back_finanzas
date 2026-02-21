const { z } = require('zod');
const { HttpError } = require('../utils/http-error');

function validateBody(schema) {
  return (req, _res, next) => {
    const parseResult = schema.safeParse(req.body);
    if (!parseResult.success) {
      return next(new HttpError(400, 'Payload inválido.', parseResult.error.flatten()));
    }

    req.body = parseResult.data;
    return next();
  };
}

function validateQuery(schema) {
  return (req, _res, next) => {
    const parseResult = schema.safeParse(req.query);
    if (!parseResult.success) {
      return next(new HttpError(400, 'Query params inválidos.', parseResult.error.flatten()));
    }

    req.validatedQuery = parseResult.data;
    return next();
  };
}

module.exports = {
  validateBody,
  validateQuery,
  z
};
