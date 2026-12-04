import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { ReportOutcome } from '../../common/enums/report-outcome.enum';

export class ResolveReportDto {
  // dismissed: no action. content_hidden: hide the product (or the comment).
  // user_suspended: also suspend its seller (or the comment's author).
  @IsEnum(ReportOutcome)
  outcome: ReportOutcome;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
