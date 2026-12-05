import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

export class HealthResponse {
  @ApiProperty({ enum: ['ok', 'degraded', 'down'] })
  @Expose()
  status: string;
  @ApiProperty({ enum: ['up', 'down'] })
  @Expose()
  database: string;
  /** Redis, for background jobs. */
  @ApiProperty({ enum: ['up', 'down'] })
  @Expose()
  queue: string;
  /** Seconds since start. */
  @Expose() uptime: number;
  @Expose() timestamp: string;
}
