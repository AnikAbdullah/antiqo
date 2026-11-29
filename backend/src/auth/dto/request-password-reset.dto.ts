import { IsEmail } from 'class-validator';
import { NormalizeEmail } from '../../common/utils/normalize-email';

export class RequestPasswordResetDto {
  @NormalizeEmail()
  @IsEmail()
  email: string;
}
