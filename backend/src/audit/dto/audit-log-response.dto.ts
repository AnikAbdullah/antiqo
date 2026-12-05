import { ApiProperty } from '@nestjs/swagger';
import { Expose } from 'class-transformer';
import { ExposeJson } from '../../common/serialization/expose';

export class AuditLogResponse {
  @Expose() id: number;
  @Expose() actorId: number | null;
  @Expose() actorRole: string | null;
  /** e.g. "PATCH /v1/shops/:id/approve". */
  @Expose() action: string;
  @Expose() path: string;
  @Expose() targetId: string | null;
  @Expose() statusCode: number;
  @Expose() success: boolean;

  /** The request body, with secrets removed. */
  @ApiProperty({ type: 'object', additionalProperties: true, nullable: true })
  @ExposeJson()
  changes: Record<string, unknown> | null;

  @Expose() requestId: string | null;
  @Expose() ip: string | null;
  @Expose() userAgent: string | null;
  @Expose() createdAt: Date;
}
