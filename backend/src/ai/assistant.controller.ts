import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { describeError } from '../common/errors/describe-error';
import { AssistantService } from './assistant.service';
import { AssistantChatDto, ListingDraftDto } from './dto/ai.dto';
import { ListingHelperService } from './listing-helper.service';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import {
  AssistantConversationDetailResponse,
  AssistantConversationResponse,
  AssistantReplyResponse,
  AssistantStatusResponse,
  ListingDraftResponse,
} from './dto/ai-responses.dto';
import { DeletedResponse } from '../common/dto/common-responses.dto';

const AiThrottle = () =>
  Throttle({
    default: {
      ttl: 60_000,
      limit: () => Number(process.env.AI_THROTTLE_LIMIT ?? 10),
    },
  });

@ApiTags('AI assistant')
@Controller()
export class AssistantController {
  private readonly logger = new Logger(AssistantController.name);

  constructor(
    private readonly assistant: AssistantService,
    private readonly listing: ListingHelperService,
  ) {}

  // Lets a client hide the assistant when the server has no API key.
  @Public()
  @ApiData(AssistantStatusResponse)
  @Get('assistant/status')
  status() {
    return this.assistant.status();
  }

  @AiThrottle()
  @ApiData(AssistantReplyResponse)
  @HttpCode(HttpStatus.OK)
  @Post('assistant/chat')
  async chat(@CurrentUser() current: AuthUser, @Body() dto: AssistantChatDto) {
    const prepared = await this.assistant.prepare(current, dto);
    return this.assistant.reply(current, prepared);
  }

  // Same as /assistant/chat but streamed as server-sent events:
  //   start {conversationId} · tool {name,args} · delta {text}
  //   done {conversationId, message} · error {statusCode, code, message}
  @AiThrottle()
  @Post('assistant/chat/stream')
  async stream(
    @CurrentUser() current: AuthUser,
    @Body() dto: AssistantChatDto,
    @Res() res: Response,
  ) {
    // Refusals (disabled, limit reached, bad id) are normal HTTP errors.
    const prepared = await this.assistant.prepare(current, dto);

    res.status(HttpStatus.OK);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    const send = (event: string, data: unknown) =>
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

    try {
      const reply = await this.assistant.reply(
        current,
        prepared,
        ({ type, ...data }) => send(type, data),
      );
      send('done', reply);
    } catch (error) {
      // The same fields as a REST error body.
      const { status, code, message } = describeError(error);
      if (code === 'INTERNAL_ERROR') {
        this.logger.error(error);
      }
      send('error', { statusCode: status, code, message });
    }
    res.end();
  }

  @ApiPage(AssistantConversationResponse)
  @Get('assistant/conversations')
  list(@CurrentUser() current: AuthUser, @Query() query: PaginationQueryDto) {
    return this.assistant.listConversations(current, query);
  }

  @ApiData(AssistantConversationDetailResponse)
  @Get('assistant/conversations/:id')
  getOne(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.assistant.getConversation(current, id);
  }

  @ApiData(DeletedResponse)
  @Delete('assistant/conversations/:id')
  remove(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.assistant.deleteConversation(current, id);
  }

  @AiThrottle()
  @Roles(UserRole.SELLER)
  @ApiData(ListingDraftResponse)
  @HttpCode(HttpStatus.OK)
  @Post('seller/products/ai-draft')
  draft(@CurrentUser() current: AuthUser, @Body() dto: ListingDraftDto) {
    return this.listing.draft(current, dto);
  }
}
