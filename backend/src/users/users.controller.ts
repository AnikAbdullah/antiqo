import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AuthThrottle } from '../common/decorators/auth-throttle.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import type { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { ChangePasswordDto } from './dto/change-password.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { UsersService } from './users.service';
import { ApiData } from '../common/serialization/api-response.decorators';
import { MessageResponse } from '../common/dto/common-responses.dto';
import {
  AccountDeletedResponse,
  EmailVerifiedResponse,
  PasswordChangedResponse,
  UserResponse,
} from './dto/user-responses.dto';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiData(UserResponse)
  @Get('me')
  getMe(@CurrentUser() current: AuthUser) {
    return this.usersService.getProfile(current.userId);
  }

  @ApiData(UserResponse)
  @Patch('me')
  updateMe(@CurrentUser() current: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(current.userId, dto);
  }

  @AuthThrottle()
  @ApiData(PasswordChangedResponse)
  @Patch('me/password')
  changePassword(
    @CurrentUser() current: AuthUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.usersService.changePassword(
      current.userId,
      dto.currentPassword,
      dto.newPassword,
    );
  }

  // Deletes the account for good (password required). See
  // UsersService.deleteAccount for what is kept and what is removed.
  @AuthThrottle()
  @ApiData(AccountDeletedResponse)
  @HttpCode(HttpStatus.OK)
  @Delete('me')
  deleteMe(@CurrentUser() current: AuthUser, @Body() dto: DeleteAccountDto) {
    return this.usersService.deleteAccount(current.userId, dto.password);
  }

  @AuthThrottle()
  @ApiData(MessageResponse)
  @Post('me/email/verify-request')
  requestEmailVerification(@CurrentUser() current: AuthUser) {
    return this.usersService.requestEmailVerification(current.userId);
  }

  @Public()
  @AuthThrottle()
  @ApiData(EmailVerifiedResponse)
  @HttpCode(HttpStatus.OK)
  @Post('email/verify')
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.usersService.verifyEmail(dto.token);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(UserResponse)
  @Post()
  createUser(@Body() dto: CreateUserDto) {
    return this.usersService.createAccount(dto);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(UserResponse)
  @Patch(':id/suspend')
  suspend(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.suspend(id);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(UserResponse)
  @Patch(':id/reactivate')
  reactivate(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.reactivate(id);
  }
}
