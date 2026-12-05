import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { coded } from './common/errors/error-codes';
import { QueueHealthService } from './queue/queue-health.service';
import { withTimeout } from './queue/with-timeout';
import { ShutdownState } from './shutdown-state';

@Injectable()
export class AppService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly queue: QueueHealthService,
    private readonly shutdown: ShutdownState,
  ) {}

  getHello(): string {
    return 'Antiqo API is running. See /api/docs for the documentation.';
  }

  // Liveness: the process is up and answering. Checks nothing else, so a
  // database outage never gets a healthy process restarted.
  getLiveness() {
    return { status: 'ok', ...this.clock() };
  }

  // Readiness: whether to send this instance traffic. 503 without the
  // database, or once shutdown has begun. Without Redis the API still
  // answers, but emails and payment expiry wait, so it reports "degraded".
  async getReadiness() {
    const [database, queue] = await Promise.all([
      this.databaseUp(),
      this.queue.isUp(),
    ]);
    const status = this.shutdown.isStopping
      ? 'stopping'
      : !database
        ? 'down'
        : queue
          ? 'ok'
          : 'degraded';
    if (status === 'stopping') {
      throw new ServiceUnavailableException(
        coded('SHUTTING_DOWN', 'This instance is shutting down.'),
      );
    }
    if (status === 'down') {
      throw new ServiceUnavailableException(
        coded('DATABASE_DOWN', 'The database cannot be reached.'),
      );
    }
    return {
      status,
      database: database ? 'up' : 'down',
      queue: queue ? 'up' : 'down',
      ...this.clock(),
    };
  }

  private clock() {
    return {
      uptime: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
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
