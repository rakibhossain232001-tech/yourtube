import { ApiError } from '../utils/apiError.js';

export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      return next(ApiError.badRequest('Request validation failed', result.error.flatten()));
    }
    req[source] = result.data;
    return next();
  };
}
