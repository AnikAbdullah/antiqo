import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import { ProductComment } from '../comments/entities/product-comment.entity';
import { ListSort, pageWindow } from '../common/dto/pagination-query.dto';
import { CommentStatus } from '../common/enums/comment-status.enum';
import { ProductStatus } from '../common/enums/product-status.enum';
import { ReportOutcome } from '../common/enums/report-outcome.enum';
import { ReportStatus } from '../common/enums/report-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { plainText } from '../common/utils/plain-text';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { Report } from './entities/report.entity';
import { CreateReportDto } from './dto/create-report.dto';
import { ReportsQueryDto } from './dto/reports-query.dto';
import { ResolveReportDto } from './dto/resolve-report.dto';
import { coded } from '../common/errors/error-codes';

const OUTCOME_TEXT: Record<ReportOutcome, string> = {
  [ReportOutcome.DISMISSED]:
    'We looked into it and found nothing that breaks our rules.',
  [ReportOutcome.CONTENT_HIDDEN]: 'We have taken it down.',
  [ReportOutcome.USER_SUSPENDED]:
    'We have taken it down and suspended the account responsible.',
};

@Injectable()
export class ReportsService {
  constructor(
    @InjectRepository(Report)
    private readonly reports: Repository<Report>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly users: UsersService,
    private readonly notifications: NotificationsService,
  ) {}

  // One open report per person and listing (comments are reported through
  // POST /comments/:id/report).
  async create(user: AuthUser, dto: CreateReportDto) {
    const product = await this.products.findOne({
      where: { id: dto.productId, status: ProductStatus.ACTIVE },
      relations: { shop: true },
    });
    if (!product) {
      throw new NotFoundException('Product not found.');
    }
    if (product.shop.sellerId === user.userId) {
      throw new BadRequestException(
        coded('SELF_NOT_ALLOWED', 'You cannot report your own product.'),
      );
    }
    const already = await this.reports.exists({
      where: {
        reporterId: user.userId,
        productId: product.id,
        commentId: IsNull(),
        status: ReportStatus.OPEN,
      },
    });
    if (already) {
      throw new ConflictException(
        coded('ALREADY_REPORTED', 'You have already reported this product.'),
      );
    }
    const report = await this.reports.save(
      this.reports.create({
        reporterId: user.userId,
        productId: product.id,
        reason: plainText(dto.reason),
      }),
    );
    await this.notifications.notifyAdmins({
      type: NotificationType.REPORT_NEW,
      title: 'New report',
      body: `"${product.title}" was reported.`,
      link: `/admin/reports/${report.id}`,
      data: { reportId: report.id, productId: product.id },
    });
    return report;
  }

  // Open reports first, each status oldest first (a review queue) unless
  // sort=newest.
  async list(query: ReportsQueryDto): Promise<PaginatedResult<Report>> {
    const { page, limit, skip, order } = pageWindow(query, ListSort.OLDEST);
    const qb = this.reports
      .createQueryBuilder('r')
      .innerJoin('r.reporter', 'reporter')
      .addSelect(['reporter.id', 'reporter.name'])
      .innerJoinAndSelect('r.product', 'product')
      .innerJoin('product.shop', 'shop')
      .addSelect(['shop.id', 'shop.name', 'shop.sellerId'])
      .leftJoin('r.comment', 'comment')
      .addSelect([
        'comment.id',
        'comment.body',
        'comment.status',
        'comment.authorId',
      ])
      .leftJoin('r.resolvedBy', 'resolvedBy')
      .addSelect(['resolvedBy.id', 'resolvedBy.name'])
      // Open reports first, oldest first: a review queue.
      .orderBy('r.status', 'ASC')
      .addOrderBy('r.createdAt', order)
      .addOrderBy('r.id', order);
    if (query.status) {
      qb.andWhere('r.status = :status', { status: query.status });
    }
    if (query.type === 'product') {
      qb.andWhere('r.commentId IS NULL');
    } else if (query.type === 'comment') {
      qb.andWhere('r.commentId IS NOT NULL');
    }
    if (query.productId) {
      qb.andWhere('r.productId = :productId', { productId: query.productId });
    }
    const [items, total] = await qb.skip(skip).take(limit).getManyAndCount();
    return { items, total, page, limit };
  }

  // Applies the outcome to the reported item and closes every open report
  // about it (other people may have reported the same thing), all in one
  // transaction. Reporters hear back; the seller or author is told when
  // their item is taken down.
  async resolve(admin: AuthUser, id: number, dto: ResolveReportDto) {
    const report = await this.reports.findOne({
      where: { id },
      relations: { product: { shop: true }, comment: true },
    });
    if (!report) {
      throw new NotFoundException('Report not found.');
    }
    if (report.status !== ReportStatus.OPEN) {
      throw new ConflictException(
        coded('REPORT_RESOLVED', 'This report has already been resolved.'),
      );
    }
    const { product, comment } = report;
    const ownerId = comment ? comment.authorId : product.shop.sellerId;
    const owner = await this.dataSource
      .getRepository(User)
      .findOne({ where: { id: ownerId } });
    if (dto.outcome === ReportOutcome.USER_SUSPENDED) {
      if (!owner || owner.deletedAt || owner.role === UserRole.ADMIN) {
        throw new BadRequestException(
          coded(
            'NOT_SUSPENDABLE',
            'This account cannot be suspended from a report.',
          ),
        );
      }
      if (owner.id === admin.userId) {
        throw new BadRequestException(
          coded('SELF_NOT_ALLOWED', 'You cannot suspend yourself.'),
        );
      }
    }
    const note = dto.note ? plainText(dto.note) || null : null;
    const takeDown = dto.outcome !== ReportOutcome.DISMISSED;

    const closed = await this.dataSource.transaction(async (manager) => {
      const update = manager
        .createQueryBuilder()
        .update(Report)
        .set({
          status: ReportStatus.RESOLVED,
          outcome: dto.outcome,
          resolutionNote: note,
          resolvedById: admin.userId,
          resolvedAt: () => 'now()',
        })
        .where('status = :open', { open: ReportStatus.OPEN });
      if (comment) {
        update.andWhere('"commentId" = :commentId', { commentId: comment.id });
      } else {
        update
          .andWhere('"productId" = :productId', { productId: product.id })
          .andWhere('"commentId" IS NULL');
      }
      const result = await update.returning(['id', 'reporterId']).execute();

      if (takeDown) {
        if (comment) {
          await manager.update(
            ProductComment,
            { id: comment.id },
            { status: CommentStatus.HIDDEN },
          );
        } else {
          await manager.update(
            Product,
            { id: product.id },
            { status: ProductStatus.HIDDEN },
          );
        }
      }
      if (dto.outcome === ReportOutcome.USER_SUSPENDED) {
        await this.users.suspendWithin(manager, ownerId);
      }
      return result.raw as Array<{ id: number; reporterId: number }>;
    });

    const what = comment
      ? `a comment on "${product.title}"`
      : `"${product.title}"`;
    await this.notifications.notify(
      closed.map((r) => r.reporterId),
      {
        type: NotificationType.REPORT_RESOLVED,
        title: 'Your report was reviewed',
        body: `Thanks for reporting ${what}. ${OUTCOME_TEXT[dto.outcome]}`,
        link: comment ? `/products/${product.id}` : null,
        data: { productId: product.id, outcome: dto.outcome },
      },
    );
    if (dto.outcome === ReportOutcome.CONTENT_HIDDEN) {
      await this.notifications.notify(ownerId, {
        type: NotificationType.CONTENT_HIDDEN,
        title: comment ? 'Your comment was hidden' : 'Your listing was hidden',
        body: `${comment ? 'Your comment on' : 'Your listing'} "${product.title}" was hidden after a report.${note ? ` Note from the team: ${note}` : ''}`,
        link: comment ? `/products/${product.id}` : `/seller/products`,
        data: {
          productId: product.id,
          commentId: comment?.id ?? null,
        },
      });
    }

    const resolved = await this.reports.findOneOrFail({ where: { id } });
    return { report: resolved, closedReports: closed.length };
  }
}
