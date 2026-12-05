import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import { join } from 'path';
import { AppModule } from './app.module';
import { loggerFor } from './common/logging/app-logger';
import { configureApp } from './configure-app';
import { ShutdownState } from './shutdown-state';
import { buildSwaggerDocument } from './swagger';

// A stop that takes longer than this is cut short. Docker waits 10 s by
// default before killing the process; docker-compose.yml allows 20 s.
const SHUTDOWN_TIMEOUT_MS = 15_000;

async function bootstrap() {
  // Startup lines wait until the logger is chosen from the validated
  // settings (.env is read while the app is built).
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  app.useLogger(loggerFor(app.get(ConfigService)));

  // On SIGTERM or SIGINT: stop the cron jobs and queue workers (letting the
  // job in hand finish), close sockets and the HTTP server (requests in
  // flight are answered), then close Redis and the database.
  app.enableShutdownHooks();
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      new Logger('Shutdown').log(`${signal} received, shutting down.`);
      app.get(ShutdownState).begin();
      setTimeout(() => {
        new Logger('Shutdown').error('Shutdown took too long; exiting.');
        process.exit(1);
      }, SHUTDOWN_TIMEOUT_MS).unref();
    });
  }

  app.useStaticAssets(join(__dirname, '..', 'uploads'), {
    prefix: '/uploads/',
  });

  configureApp(app);

  const document = buildSwaggerDocument(app);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
