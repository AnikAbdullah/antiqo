import { Expose, Type } from 'class-transformer';
import { CommentStatus } from '../../common/enums/comment-status.enum';

export class CommentAuthorResponse {
  @Expose() id: number;
  @Expose() name: string;
  /** True when the author owns the product's shop. */
  @Expose() isSeller: boolean;
}

export class CommentResponse {
  @Expose() id: number;
  /** Null once removed. */
  @Expose() body: string | null;
  @Expose() removed: boolean;

  @Expose()
  @Type(() => CommentAuthorResponse)
  author: CommentAuthorResponse | null;

  @Expose() editedAt: Date | null;
  @Expose() createdAt: Date;
}

// GET /products/:id/comments: a question with its replies, oldest first.
export class QuestionResponse extends CommentResponse {
  @Expose() @Type(() => CommentResponse) replies: CommentResponse[];
}

export class CommentStatusResponse {
  @Expose() id: number;
  @Expose() status: CommentStatus;
}
