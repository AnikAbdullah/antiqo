import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { join } from 'path';
import { AppModule } from './app.module';
import { AppLogger } from './common/logging/app-logger';
import { configureApp } from './configure-app';

// A stop that takes longer than this is cut short. Docker waits 10 s by
// default before killing the process; docker-compose.yml allows 20 s.
const SHUTDOWN_TIMEOUT_MS = 15_000;

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new AppLogger(),
  });

  // On SIGTERM or SIGINT: stop the cron jobs and queue workers (letting the
  // job in hand finish), close sockets and the HTTP server (requests in
  // flight are answered), then close Redis and the database.
  app.enableShutdownHooks();
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      new Logger('Shutdown').log(`${signal} received, shutting down.`);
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

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Antiqo API')
    .setDescription('Marketplace for vintage products')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  document.security = [{ bearer: [] }];
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
