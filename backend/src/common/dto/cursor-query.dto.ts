import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

// For feeds read newest first and scrolled back (chat messages, product
// questions): `before` is the `nextBefore` of the previous page. Unlike
// page numbers, a cursor does not skip or repeat rows when new ones arrive.
export class CursorQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  before?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
