import { IsString, MaxLength, MinLength } from 'class-validator';

export class DeleteAccountDto {
  // The current password, to confirm it is really the account owner.
  @IsString()
  @MinLength(1)
  @MaxLength(72)
  password: string;
}
