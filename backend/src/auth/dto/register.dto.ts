import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';
import { NormalizeEmail } from '../../common/utils/normalize-email';
import { StrongPassword } from '../../common/validators/strong-password.decorator';

export class RegisterDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name: string;

  @NormalizeEmail()
  @IsEmail()
  email: string;

  @IsString()
  @StrongPassword()
  password: string;
}
