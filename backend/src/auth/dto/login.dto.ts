import { IsEmail, IsString } from 'class-validator';
import { NormalizeEmail } from '../../common/utils/normalize-email';

export class LoginDto {
  @NormalizeEmail()
  @IsEmail()
  email: string;

  @IsString()
  password: string;
}
