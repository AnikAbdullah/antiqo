import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { CronShutdownService } from './cron-shutdown.service';

// Scheduled jobs (@Cron in the services) and a clean stop for them.
@Module({
  imports: [ScheduleModule.forRoot()],
  providers: [CronShutdownService],
})
export class SchedulingModule {}
