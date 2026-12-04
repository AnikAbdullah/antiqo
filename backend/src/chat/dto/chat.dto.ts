import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  Max,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { ConversationType } from '../../common/enums/conversation-type.enum';
import { SupportStatus } from '../../common/enums/support-status.enum';

export const MAX_MESSAGE_LENGTH = 2000;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class StartConversationDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  shopId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  productId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  orderId?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_MESSAGE_LENGTH)
  message?: string;
}

export class OpenTicketDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  subject: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_MESSAGE_LENGTH)
  message: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  orderId?: number;
}

export class SendMessageDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_MESSAGE_LENGTH)
  body: string;
}

export class MessagesQueryDto {
  // Cursor: return messages older than this message id.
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

export class ConversationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(ConversationType)
  type?: ConversationType;
}

export class SupportQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(SupportStatus)
  status?: SupportStatus;

  @IsOptional()
  @IsIn(['me', 'none', 'any'])
  assigned?: 'me' | 'none' | 'any';
}

export class AssignTicketDto {
  // Another admin's id; leave out to take the ticket yourself.
  @IsOptional()
  @IsInt()
  @Min(1)
  adminId?: number;
}

export class TicketStatusDto {
  @IsEnum(SupportStatus)
  status: SupportStatus;
}

// ---- socket payloads

export class ConversationRefDto {
  @IsInt()
  @Min(1)
  conversationId: number;
}

export class SocketSendDto extends ConversationRefDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(MAX_MESSAGE_LENGTH)
  body: string;
}

export class TypingDto extends ConversationRefDto {
  @IsBoolean()
  typing: boolean;
}
