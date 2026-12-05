import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { ProductSearchService } from '../products/product-search.service';
import { asRepo, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { ShopsService } from './shops.service';

function setup() {
  const shops = mockRepo();
  const users = mockRepo();
  const service = new ShopsService(
    asRepo(shops),
    asRepo(users),
    {} as ProductSearchService,
  );
  return { service, shops, users };
}

const apply = (s: ShopsService) => s.apply(7, { name: 'Old Things' });

describe('ShopsService', () => {
  it.each([
    [ApprovalStatus.PENDING, '409 SHOP_PENDING'],
    [ApprovalStatus.APPROVED, '409 SHOP_EXISTS'],
  ])('refuses a new application while one is %s', async (status, expected) => {
    const { service, shops } = setup();
    shops.findOne.mockResolvedValue({
      approvalStatus: status,
      deletedAt: null,
    });
    await expect(refusal(apply(service))).resolves.toBe(expected);
  });

  it.each([
    [
      'rejected',
      {
        approvalStatus: ApprovalStatus.REJECTED,
        deletedAt: null,
        rejectionReason: 'Not vintage',
      },
    ],
    [
      'closed',
      {
        approvalStatus: ApprovalStatus.APPROVED,
        deletedAt: new Date(),
        rejectionReason: null,
      },
    ],
  ])(
    'sends a %s shop back to review when its owner applies again',
    async (_what, shop) => {
      const { service, shops } = setup();
      shops.findOne.mockResolvedValue({ ...shop });
      await apply(service);
      expect(shops.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Old Things',
          approvalStatus: ApprovalStatus.PENDING,
          rejectionReason: null,
          deletedAt: null,
        }),
      );
    },
  );

  it('makes the applicant a seller on approval', async () => {
    const { service, shops, users } = setup();
    shops.findOne.mockResolvedValue({ id: 1, sellerId: 7, deletedAt: null });
    users.findOne.mockResolvedValue({ id: 7, role: UserRole.BUYER });
    await service.approve(1);
    expect(users.save).toHaveBeenCalledWith(
      expect.objectContaining({ role: UserRole.SELLER }),
    );
  });

  it('leaves a closed shop alone', async () => {
    const { service, shops } = setup();
    shops.findOne.mockResolvedValue({ id: 1, deletedAt: new Date() });
    await expect(refusal(service.approve(1))).resolves.toBe('409 SHOP_CLOSED');
    await expect(refusal(service.reject(1, 'No'))).resolves.toBe(
      '409 SHOP_CLOSED',
    );
  });
});
