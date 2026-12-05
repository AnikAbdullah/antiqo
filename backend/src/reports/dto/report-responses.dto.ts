import { Expose, Type } from 'class-transformer';
import { UserRefResponse } from '../../common/dto/common-responses.dto';
import { CommentStatus } from '../../common/enums/comment-status.enum';
import { ProductStatus } from '../../common/enums/product-status.enum';
import { ReportOutcome } from '../../common/enums/report-outcome.enum';
import { ReportStatus } from '../../common/enums/report-status.enum';

export class ReportResponse {
  @Expose() id: number;
  @Expose() reporterId: number;
  @Expose() productId: number;
  /** Set when a comment, not the product itself, was reported. */
  @Expose() commentId: number | null;
  @Expose() reason: string;
  @Expose() status: ReportStatus;
  @Expose() outcome: ReportOutcome | null;
  @Expose() resolutionNote: string | null;
  @Expose() resolvedById: number | null;
  @Expose() resolvedAt: Date | null;
  @Expose() createdAt: Date;
  @Expose() updatedAt: Date;
}

export class ReportedShopResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() sellerId: number;
}

export class ReportedProductResponse {
  @Expose() id: number;
  @Expose() title: string;
  @Expose() status: ProductStatus;
  @Expose() shopId: number;
  @Expose() @Type(() => ReportedShopResponse) shop: ReportedShopResponse;
}

export class ReportedCommentResponse {
  @Expose() id: number;
  @Expose() authorId: number;
  @Expose() body: string;
  @Expose() status: CommentStatus;
}

// GET /admin/reports
export class AdminReportResponse extends ReportResponse {
  @Expose() @Type(() => UserRefResponse) reporter: UserRefResponse;

  @Expose()
  @Type(() => UserRefResponse)
  resolvedBy: UserRefResponse | null;

  @Expose()
  @Type(() => ReportedProductResponse)
  product: ReportedProductResponse;

  @Expose()
  @Type(() => ReportedCommentResponse)
  comment: ReportedCommentResponse | null;
}

// PATCH /admin/reports/:id/resolve
export class ReportResolvedResponse {
  @Expose() @Type(() => ReportResponse) report: ReportResponse;
  /** Other open reports on the same target closed with it. */
  @Expose() closedReports: number;
}
