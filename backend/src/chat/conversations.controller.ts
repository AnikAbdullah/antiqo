import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { CursorQueryDto } from '../common/dto/cursor-query.dto';
import { ChatService } from './chat.service';
import {
  ConversationsQueryDto,
  OpenTicketDto,
  SendMessageDto,
  StartConversationDto,
} from './dto/chat.dto';
import {
  ApiCursor,
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import {
  ChatMessageResponse,
  ConversationResponse,
  ReadReceiptResponse,
  StartedConversationResponse,
} from './dto/chat-responses.dto';

@ApiTags('Chat and support')
@Controller()
export class ConversationsController {
  constructor(private readonly chat: ChatService) {}

  @Roles(UserRole.BUYER)
  @ApiData(StartedConversationResponse)
  @Post('conversations')
  start(@CurrentUser() current: AuthUser, @Body() dto: StartConversationDto) {
    return this.chat.startShopChat(current, dto);
  }

  @Roles(UserRole.BUYER, UserRole.SELLER)
  @ApiData(ConversationResponse)
  @Post('support/tickets')
  openTicket(@CurrentUser() current: AuthUser, @Body() dto: OpenTicketDto) {
    return this.chat.openTicket(current, dto);
  }

  @Roles(UserRole.BUYER, UserRole.SELLER)
  @ApiData(ConversationResponse)
  @Patch('support/tickets/:id/reopen')
  reopen(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.chat.reopen(current, id);
  }

  @ApiPage(ConversationResponse)
  @Get('conversations')
  list(
    @CurrentUser() current: AuthUser,
    @Query() query: ConversationsQueryDto,
  ) {
    return this.chat.listMine(current, query);
  }

  @ApiData(ConversationResponse)
  @Get('conversations/:id')
  getOne(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.chat.view(current, id);
  }

  @ApiCursor(ChatMessageResponse)
  @Get('conversations/:id/messages')
  messages(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Query() query: CursorQueryDto,
  ) {
    return this.chat.history(current, id, query);
  }

  // REST twin of the `message:send` socket event, for clients without a socket.
  @ApiData(ChatMessageResponse)
  @Post('conversations/:id/messages')
  send(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: SendMessageDto,
  ) {
    return this.chat.send(current, id, dto.body);
  }

  @ApiData(ReadReceiptResponse)
  @HttpCode(HttpStatus.OK)
  @Patch('conversations/:id/read')
  read(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.chat.markRead(current, id);
  }
}
