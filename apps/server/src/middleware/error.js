import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';
import { fail } from '../utils/apiResponse.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(_req, res) {
  return fail(res, 404, 'ROUTE_NOT_FOUND', 'Route does not exist');
}

export function errorHandler(error, _req, res, _next) {
  let statusCode = error.statusCode || 500;
  let code = error.code || 'INTERNAL_SERVER_ERROR';
  let message = error.message || 'Something went wrong';
  let details = error?.details ?? undefined;

  if (error instanceof ZodError) {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    details = error.flatten();
  } else if (error instanceof mongoose.Error.CastError) {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid ${error.path} value`;
  } else if (error instanceof mongoose.Error.ValidationError) {
    statusCode = 422;
    code = 'MONGOOSE_VALIDATION_ERROR';
    details = Object.fromEntries(
      Object.entries(error.errors).map(([key, value]) => [key, value.message]),
    );
  } else if (error?.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_KEY';
    message = 'A record with these details already exists';
    details = { fields: Object.keys(error.keyValue || {}) };
  } else if (error?.name === 'JsonWebTokenError' || error?.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'INVALID_TOKEN';
  }

  if (statusCode >= 500) {
    logger.error('Request failed', {
      code,
      statusCode,
      message: error?.message,
      stack: env.NODE_ENV === 'production' ? undefined : error?.stack,
    });
    message = env.NODE_ENV === 'production' ? 'Internal server error' : message;
  }

  return fail(res, statusCode, code, message, details);
}
