import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { QueueHealthService } from './queue/queue-health.service';

describe('AppController', () => {
  let appController: AppController;
  let databaseUp: boolean;
  let queueUp: boolean;

  beforeEach(async () => {
    databaseUp = true;
    queueUp = true;
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        {
          provide: getDataSourceToken(),
          useValue: {
            query: () =>
              databaseUp
                ? Promise.resolve([{ '?column?': 1 }])
                : Promise.reject(new Error('connection refused')),
          },
        },
        {
          provide: QueueHealthService,
          useValue: { isUp: () => Promise.resolve(queueUp) },
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('describes the API on the root route', () => {
    expect(appController.getHello()).toContain('Antiqo API is running');
  });

  it('reports health with status, uptime and timestamp', async () => {
    const health = await appController.getHealth();
    expect(health).toMatchObject({
      status: 'ok',
      database: 'up',
      queue: 'up',
    });
    expect(health.uptime).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(Date.parse(health.timestamp))).toBe(false);
  });

  it('is degraded without Redis and down without the database', async () => {
    queueUp = false;
    await expect(appController.getHealth()).resolves.toMatchObject({
      status: 'degraded',
      queue: 'down',
    });
    databaseUp = false;
    await expect(appController.getHealth()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
