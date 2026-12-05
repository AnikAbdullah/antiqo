import { ApiProperty } from '@nestjs/swagger';
import { Expose, Type } from 'class-transformer';
import { ApprovalStatus } from '../../common/enums/approval-status.enum';
import { UserRole } from '../../common/enums/user-role.enum';
import { UserStatus } from '../../common/enums/user-status.enum';
import { ExposeJson } from '../../common/serialization/expose';

export class DashboardUsersResponse {
  @Expose() total: number;
  @Expose() buyers: number;
  @Expose() sellers: number;
  @Expose() admins: number;
  @Expose() suspended: number;
  @Expose() deleted: number;
  @Expose() joinedLast7Days: number;
}

export class DashboardShopsResponse {
  @Expose() approved: number;
  @Expose() pending: number;
  @Expose() rejected: number;
  @Expose() closed: number;
}

export class DashboardProductsResponse {
  @Expose() active: number;
  @Expose() activeOutOfStock: number;
  @Expose() hidden: number;
  @Expose() deleted: number;
}

export class DashboardOrdersResponse {
  @Expose() total: number;
  @Expose() placedLast7Days: number;

  /** Order count for each status. */
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'integer' },
    example: { pending: 3, delivered: 12 },
  })
  @ExposeJson()
  byStatus: Record<string, number>;
}

export class DashboardSalesResponse {
  /** Taka. */
  @Expose() deliveredValue: string;
  @Expose() collectedOnline: string;
  @Expose() commissionEarned: string;
}

export class DashboardAttentionResponse {
  @Expose() pendingShops: number;
  @Expose() openReports: number;
  @Expose() openSupportTickets: number;
  @Expose() returnsToInspect: number;
  @Expose() failedRefunds: number;
}

// GET /admin/dashboard
export class DashboardResponse {
  @Expose() @Type(() => DashboardUsersResponse) users: DashboardUsersResponse;
  @Expose() @Type(() => DashboardShopsResponse) shops: DashboardShopsResponse;

  @Expose()
  @Type(() => DashboardProductsResponse)
  products: DashboardProductsResponse;

  @Expose()
  @Type(() => DashboardOrdersResponse)
  orders: DashboardOrdersResponse;

  @Expose() @Type(() => DashboardSalesResponse) sales: DashboardSalesResponse;

  @Expose()
  @Type(() => DashboardAttentionResponse)
  needsAttention: DashboardAttentionResponse;
}

export class AdminUserShopResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() approvalStatus: ApprovalStatus;
  @Expose() closedAt: Date | null;
}

// GET /admin/users
export class AdminUserResponse {
  @Expose() id: number;
  @Expose() name: string;
  @Expose() email: string;
  @Expose() role: UserRole;
  @Expose() status: UserStatus;
  @Expose() emailVerified: boolean;
  @Expose() createdAt: Date;
  @Expose() deletedAt: Date | null;

  @Expose()
  @Type(() => AdminUserShopResponse)
  shop: AdminUserShopResponse | null;
}
