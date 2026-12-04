import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

// Needs a letter, so a slug never looks like an id in /categories/:key.
export const SLUG_PATTERN = /^(?=.*[a-z])[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class CreateCategoryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name: string;

  // Made from the name when left out.
  @IsOptional()
  @Matches(SLUG_PATTERN, {
    message:
      'slug must be lowercase letters and digits joined by dashes, with at least one letter',
  })
  @MaxLength(80)
  slug?: string;

  // Makes this a subcategory of a top-level category.
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  parentId?: number;
}
