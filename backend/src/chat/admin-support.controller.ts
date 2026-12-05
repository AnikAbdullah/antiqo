import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { ChatService } from './chat.service';
import {
  AssignTicketDto,
  SupportQueryDto,
  TicketStatusDto,
} from './dto/chat.dto';
import {
  ApiData,
  ApiPage,
} from '../common/serialization/api-response.decorators';
import { ConversationResponse } from './dto/chat-responses.dto';

// The support inbox. Admins read and reply through /conversations/:id.
@Roles(UserRole.ADMIN)
@ApiTags('Chat and support')
@Controller('admin/support')
export class AdminSupportController {
  constructor(private readonly chat: ChatService) {}

  @ApiPage(ConversationResponse)
  @Get()
  list(@CurrentUser() current: AuthUser, @Query() query: SupportQueryDto) {
    return this.chat.listSupport(current, query);
  }

  @ApiData(ConversationResponse)
  @Patch(':id/assign')
  assign(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignTicketDto,
  ) {
    return this.chat.assign(current, id, dto);
  }

  @ApiData(ConversationResponse)
  @Patch(':id/status')
  status(
    @CurrentUser() current: AuthUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: TicketStatusDto,
  ) {
    return this.chat.setStatus(current, id, dto.status);
  }
}
