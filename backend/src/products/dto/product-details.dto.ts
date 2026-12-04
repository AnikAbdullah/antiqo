import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { plainText } from '../../common/utils/plain-text';

const clean = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? plainText(value) : value;

// The descriptive fields shared by create and update. Null clears a field
// on update.
export class ProductDetailsDto {
  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(60)
  era?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1000)
  @Max(2100)
  year?: number | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? [
          ...new Set(
            (value as unknown[]).map((m) =>
              typeof m === 'string' ? plainText(m).toLowerCase() : m,
            ),
          ),
        ].filter((m) => m !== '')
      : value,
  )
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  materials?: string[] | null;

  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(120)
  dimensions?: string | null;

  @IsOptional()
  @Transform(clean)
  @IsString()
  @MaxLength(1000)
  authenticity?: string | null;
}
