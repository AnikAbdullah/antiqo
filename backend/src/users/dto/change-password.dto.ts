import { IsString, MaxLength } from 'class-validator';
import { StrongPassword } from '../../common/validators/strong-password.decorator';

export class ChangePasswordDto {
  @IsString()
  @MaxLength(72)
  currentPassword: string;

  @IsString()
  @StrongPassword()
  newPassword: string;
}
