import { env } from '../config/env.js';

const levelOrder = { debug: 10, info: 20, warn: 30, error: 40 };
const currentLevel = levelOrder[env.LOG_LEVEL.toLowerCase()] ?? levelOrder.info;

function log(level, message, meta) {
  if (levelOrder[level] < currentLevel) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    message,
    ...(meta ? { meta } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (message, meta) => log('debug', message, meta),
  info: (message, meta) => log('info', message, meta),
  warn: (message, meta) => log('warn', message, meta),
  error: (message, meta) => log('error', message, meta),
};
