import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { SchedulerRegistry } from '@nestjs/schedule';

// On shutdown, stops every cron job and waits for a run in progress to end
// before the database connection closes. This needs `waitForCompletion:
// true` on each @Cron, which also stops a slow run from overlapping the
// next one. Runs in the first shutdown phase; Nest's own scheduler only
// stops the timers, later, without waiting.
@Injectable()
export class CronShutdownService implements OnModuleDestroy {
  private readonly logger = new Logger(CronShutdownService.name);

  constructor(private readonly registry: SchedulerRegistry) {}

  async onModuleDestroy() {
    const jobs = [...this.registry.getCronJobs()];
    const running = jobs.filter(([, job]) => job.isCallbackRunning);
    if (running.length > 0) {
      this.logger.log(
        `Waiting for ${running.map(([name]) => name).join(', ')} to finish.`,
      );
    }
    await Promise.all(jobs.map(([, job]) => Promise.resolve(job.stop())));
  }
}
