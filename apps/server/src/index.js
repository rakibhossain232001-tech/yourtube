import http from 'node:http';
import { app } from './app.js';
import { env, validateRuntimeSecrets } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { initPartySockets } from './sockets/party.js';
import { logger } from './utils/logger.js';

validateRuntimeSecrets();
await connectDatabase();

const server = http.createServer(app);
initPartySockets(server);

server.listen(env.PORT, () => {
  logger.info('YourTube API running', {
    port: env.PORT,
    env: env.NODE_ENV,
    clientOrigin: env.CLIENT_ORIGIN,
  });
});

async function shutdown(signal) {
  logger.info('Shutting down', { signal });
  server.close(async () => {
    await disconnectDatabase();
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
