import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { ProductCondition } from '../../common/enums/product-condition.enum';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class AssistantChatDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  message: string;

  // Continue an earlier chat; leave out to start a new one.
  @IsOptional()
  @IsInt()
  @Min(1)
  conversationId?: number;
}

export class ListingDraftDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title: string;

  @IsEnum(ProductCondition)
  condition: ProductCondition;

  // Anything the seller knows: age, maker, materials, flaws, size...
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
