import { IsInt, IsString, MaxLength, Min, MinLength } from 'class-validator';

export class CreateReturnDto {
  @IsInt()
  @Min(1)
  orderId: number;

  @IsString()
  @MinLength(10)
  @MaxLength(1000)
  reason: string;
}
