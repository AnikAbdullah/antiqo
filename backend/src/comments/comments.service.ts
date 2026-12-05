import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { CursorQueryDto } from '../common/dto/cursor-query.dto';
import { CommentStatus } from '../common/enums/comment-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { ReportStatus } from '../common/enums/report-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { AuthUser } from '../common/interfaces/authenticated-request.interface';
import {
  CursorPage,
  cursorPage,
} from '../common/interfaces/paginated-result.interface';
import { plainText } from '../common/utils/plain-text';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { Product } from '../products/entities/product.entity';
import { Report } from '../reports/entities/report.entity';
import { CreateCommentDto } from './dto/comment.dto';
import { ProductComment } from './entities/product-comment.entity';
import { coded } from '../common/errors/error-codes';

export const EDIT_WINDOW_MS = 15 * 60 * 1000;

export interface CommentView {
  id: number;
  body: string | null;
  removed: boolean;
  author: { id: number; name: string; isSeller: boolean } | null;
  editedAt: Date | null;
  createdAt: Date;
  replies?: CommentView[];
}

@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(ProductComment)
    private readonly comments: Repository<ProductComment>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Report)
    private readonly reports: Repository<Report>,
    private readonly notifications: NotificationsService,
  ) {}

  // Newest questions first, each with its replies oldest first. A removed
  // question still shows (as removed) while it has visible replies.
  async list(
    productId: number,
    query: CursorQueryDto,
  ): Promise<CursorPage<CommentView>> {
    const product = await this.productOrFail(productId);
    const limit = query.limit ?? 20;

    const qb = this.comments
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.author', 'author')
      .where('c.productId = :productId', { productId })
      .andWhere('c.parentId IS NULL')
      .andWhere(
        `((c.status = :visible AND c.deletedAt IS NULL) OR EXISTS (
          SELECT 1 FROM product_comments r
          WHERE r."parentId" = c.id AND r.status = :visible AND r."deletedAt" IS NULL))`,
        { visible: CommentStatus.VISIBLE },
      )
      .orderBy('c.id', 'DESC')
      .take(limit + 1);
    if (query.before) {
      qb.andWhere('c.id < :before', { before: query.before });
    }
    const { rows: roots, nextBefore } = cursorPage(await qb.getMany(), limit);

    const replies = roots.length
      ? await this.comments.find({
          where: {
            parentId: In(roots.map((r) => r.id)),
            status: CommentStatus.VISIBLE,
            deletedAt: IsNull(),
          },
          relations: { author: true },
          order: { createdAt: 'ASC', id: 'ASC' },
        })
      : [];

    const sellerId = product.shop.sellerId;
    const items = roots.map((root) => ({
      ...this.view(root, sellerId),
      replies: replies
        .filter((r) => r.parentId === root.id)
        .map((r) => this.view(r, sellerId)),
    }));
    return { items, nextBefore };
  }

  async create(user: AuthUser, productId: number, dto: CreateCommentDto) {
    const product = await this.productOrFail(productId);
    if (product.status !== ProductStatus.ACTIVE) {
      throw new BadRequestException(
        coded('COMMENTS_CLOSED', 'This product is not open for questions.'),
      );
    }
    const body = plainText(dto.body);
    if (!body) {
      throw new BadRequestException(
        coded('MESSAGE_EMPTY', 'The comment is empty.'),
      );
    }

    let parent: ProductComment | null = null;
    if (dto.parentId) {
      parent = await this.comments.findOne({ where: { id: dto.parentId } });
      if (!parent || parent.productId !== productId || !isShown(parent)) {
        throw new NotFoundException('The comment you are replying to is gone.');
      }
      if (parent.parentId) {
        throw new BadRequestException(
          coded(
            'REPLY_DEPTH',
            'Replies go under the original question, not under another reply.',
          ),
        );
      }
    }

    const saved = await this.comments.save(
      this.comments.create({
        productId,
        authorId: user.userId,
        parentId: parent?.id ?? null,
        body,
      }),
    );
    const comment = await this.comments.findOneOrFail({
      where: { id: saved.id },
      relations: { author: true },
    });

    const sellerId = product.shop.sellerId;
    const link = `/products/${productId}#comment-${comment.id}`;
    if (!parent && user.userId !== sellerId) {
      await this.notifications.notify(sellerId, {
        type: NotificationType.COMMENT_QUESTION,
        title: `New question on ${product.title}`,
        body: `${comment.author.name}: ${body.slice(0, 200)}`,
        link,
        data: { productId, commentId: comment.id },
      });
    }
    if (parent && parent.authorId !== user.userId) {
      const isSeller = user.userId === sellerId;
      await this.notifications.notify(parent.authorId, {
        type: NotificationType.COMMENT_REPLY,
        title: isSeller
          ? `The seller answered your question on ${product.title}`
          : `New reply on ${product.title}`,
        body: `${comment.author.name}: ${body.slice(0, 200)}`,
        link,
        data: { productId, commentId: comment.id },
      });
    }
    return this.view(comment, sellerId);
  }

  async update(user: AuthUser, id: number, rawBody: string) {
    const comment = await this.findShown(id);
    if (comment.authorId !== user.userId) {
      throw new ForbiddenException(
        coded('NOT_OWNER', 'You can only edit your own comments.'),
      );
    }
    if (Date.now() - comment.createdAt.getTime() > EDIT_WINDOW_MS) {
      throw new BadRequestException(
        coded(
          'EDIT_WINDOW_CLOSED',
          'Comments can only be edited within 15 minutes of posting.',
        ),
      );
    }
    const body = plainText(rawBody);
    if (!body) {
      throw new BadRequestException(
        coded('MESSAGE_EMPTY', 'The comment is empty.'),
      );
    }
    comment.body = body;
    comment.editedAt = new Date();
    await this.comments.save(comment);
    return this.view(comment, comment.product.shop.sellerId);
  }

  async remove(user: AuthUser, id: number) {
    const comment = await this.findShown(id, { allowHidden: true });
    if (comment.authorId !== user.userId && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException(
        coded('NOT_OWNER', 'You can only delete your own comments.'),
      );
    }
    comment.deletedAt = new Date();
    await this.comments.save(comment);
    return { deleted: true };
  }

  // Admins, and the seller of the product, can hide abusive comments.
  async setHidden(user: AuthUser, id: number, hidden: boolean) {
    const comment = await this.findShown(id, { allowHidden: true });
    const isSeller = comment.product.shop.sellerId === user.userId;
    if (user.role !== UserRole.ADMIN && !isSeller) {
      throw new ForbiddenException(
        coded('NOT_OWNER', 'You cannot moderate this comment.'),
      );
    }
    comment.status = hidden ? CommentStatus.HIDDEN : CommentStatus.VISIBLE;
    await this.comments.save(comment);
    return {
      id: comment.id,
      status: comment.status,
    };
  }

  async report(user: AuthUser, id: number, reason: string) {
    const comment = await this.findShown(id);
    if (comment.authorId === user.userId) {
      throw new BadRequestException(
        coded('SELF_NOT_ALLOWED', 'You cannot report your own comment.'),
      );
    }
    const already = await this.reports.findOne({
      where: {
        reporterId: user.userId,
        commentId: id,
        status: ReportStatus.OPEN,
      },
    });
    if (already) {
      throw new ConflictException(
        coded('ALREADY_REPORTED', 'You have already reported this comment.'),
      );
    }
    const report = await this.reports.save(
      this.reports.create({
        reporterId: user.userId,
        productId: comment.productId,
        commentId: comment.id,
        reason: plainText(reason),
      }),
    );
    await this.notifications.notifyAdmins({
      type: NotificationType.REPORT_NEW,
      title: 'New report',
      body: `A comment on "${comment.product.title}" was reported.`,
      link: `/admin/reports/${report.id}`,
      data: { reportId: report.id, commentId: comment.id },
    });
    return report;
  }

  private async productOrFail(id: number) {
    const product = await this.products.findOne({
      where: { id },
      relations: { shop: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    return product;
  }

  private async findShown(id: number, options: { allowHidden?: boolean } = {}) {
    const comment = await this.comments.findOne({
      where: { id },
      relations: { author: true, product: { shop: true } },
    });
    if (
      !comment ||
      comment.deletedAt ||
      (!options.allowHidden && comment.status !== CommentStatus.VISIBLE)
    ) {
      throw new NotFoundException('Comment not found.');
    }
    return comment;
  }

  private view(comment: ProductComment, sellerId: number): CommentView {
    if (!isShown(comment)) {
      return {
        id: comment.id,
        body: null,
        removed: true,
        author: null,
        editedAt: null,
        createdAt: comment.createdAt,
      };
    }
    return {
      id: comment.id,
      body: comment.body,
      removed: false,
      author: {
        id: comment.author.id,
        name: comment.author.name,
        isSeller: comment.author.id === sellerId,
      },
      editedAt: comment.editedAt,
      createdAt: comment.createdAt,
    };
  }
}

function isShown(comment: ProductComment) {
  return comment.status === CommentStatus.VISIBLE && !comment.deletedAt;
}
