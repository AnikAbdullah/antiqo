import {
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { SLUG_PATTERN } from './create-category.dto';

export class UpdateCategoryDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @Matches(SLUG_PATTERN, {
    message:
      'slug must be lowercase letters and digits joined by dashes, with at least one letter',
  })
  @MaxLength(80)
  slug?: string;

  // null moves the category to the top level.
  @ValidateIf((dto: UpdateCategoryDto) => dto.parentId !== null)
  @IsOptional()
  @IsInt()
  @Min(1)
  parentId?: number | null;
}
