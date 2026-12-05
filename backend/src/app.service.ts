import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { QueueHealthService } from './queue/queue-health.service';
import { withTimeout } from './queue/with-timeout';

@Injectable()
export class AppService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly queue: QueueHealthService,
  ) {}

  getHello(): string {
    return 'Antiqo API is running. See /api/docs for the documentation.';
  }

  // 503 without the database. Without Redis the API still answers, but
  // emails and payment expiry wait, so it reports "degraded".
  async getHealth() {
    const [database, queue] = await Promise.all([
      this.databaseUp(),
      this.queue.isUp(),
    ]);
    const health = {
      status: !database ? 'down' : queue ? 'ok' : 'degraded',
      database: database ? 'up' : 'down',
      queue: queue ? 'up' : 'down',
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
    if (!database) {
      throw new ServiceUnavailableException(health);
    }
    return health;
  }

  private async databaseUp() {
    try {
      await withTimeout(this.dataSource.query('SELECT 1'), 1000);
      return true;
    } catch {
      return false;
    }
  }
}
