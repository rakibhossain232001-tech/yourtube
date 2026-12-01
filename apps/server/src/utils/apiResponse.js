export function success(res, data = null, message = 'OK', meta = undefined, statusCode = 200) {
  const payload = { success: true, message, data };
  if (meta !== undefined) payload.meta = meta;
  return res.status(statusCode).json(payload);
}

export function fail(res, statusCode, code, message, details = undefined) {
  const payload = { success: false, error: { code, message } };
  if (details !== undefined) payload.error.details = details;
  return res.status(statusCode).json(payload);
}
