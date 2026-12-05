import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';

export class LivenessResponse {
  @ApiProperty({ enum: ['ok'] })
  @Expose()
  status: string;
  /** Seconds since start. */
  @Expose() uptime: number;
  @Expose() timestamp: string;
}

export class HealthResponse extends LivenessResponse {
  @ApiProperty({ enum: ['ok', 'degraded'] })
  @Expose()
  declare status: string;
  @ApiProperty({ enum: ['up', 'down'] })
  @Expose()
  database: string;
  /** Redis, for background jobs. */
  @ApiProperty({ enum: ['up', 'down'] })
  @Expose()
  queue: string;
}
