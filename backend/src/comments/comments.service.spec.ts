import { CommentStatus } from '../common/enums/comment-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { NotificationsService } from '../notifications/notifications.service';
import { asRepo, mockRepo } from '../../test/unit/mocks';
import { refusal } from '../../test/unit/errors';
import { CommentsService } from './comments.service';

const AUTHOR = 7;
const SELLER = 20;
const as = (userId: number, role = UserRole.BUYER): AuthUser => ({
  userId,
  role,
  emailVerified: true,
});

function setup(change: object = {}) {
  const comments = mockRepo();
  const products = mockRepo();
  const reports = mockRepo();
  const service = new CommentsService(
    asRepo(comments),
    asRepo(products),
    asRepo(reports),
    {
      notify: jest.fn(),
      notifyAdmins: jest.fn(),
    } as unknown as NotificationsService,
  );
  comments.findOne.mockResolvedValue({
    id: 1,
    productId: 3,
    authorId: AUTHOR,
    status: CommentStatus.VISIBLE,
    deletedAt: null,
    createdAt: new Date(),
    author: { id: AUTHOR, name: 'Ben' },
    product: { title: 'Lamp', shop: { sellerId: SELLER } },
    ...change,
  });
  return { service, comments, reports };
}

describe('CommentsService', () => {
  it('lets only the author edit, within 15 minutes', async () => {
    await expect(
      refusal(setup().service.update(as(8), 1, 'Edited')),
    ).resolves.toBe('403 NOT_OWNER');
    await expect(
      refusal(setup().service.update(as(AUTHOR), 1, 'Edited')),
    ).resolves.toBe('allowed');
    const old = setup({ createdAt: new Date(Date.now() - 16 * 60_000) });
    await expect(
      refusal(old.service.update(as(AUTHOR), 1, 'Edited')),
    ).resolves.toBe('400 EDIT_WINDOW_CLOSED');
  });

  it('lets the author or an admin delete', async () => {
    await expect(refusal(setup().service.remove(as(8), 1))).resolves.toBe(
      '403 NOT_OWNER',
    );
    await expect(
      refusal(setup().service.remove(as(SELLER, UserRole.SELLER), 1)),
    ).resolves.toBe('403 NOT_OWNER');
    await expect(refusal(setup().service.remove(as(AUTHOR), 1))).resolves.toBe(
      'allowed',
    );
    await expect(
      refusal(setup().service.remove(as(1, UserRole.ADMIN), 1)),
    ).resolves.toBe('allowed');
  });

  it("lets the product's seller or an admin hide, not other sellers", async () => {
    await expect(
      refusal(setup().service.setHidden(as(21, UserRole.SELLER), 1, true)),
    ).resolves.toBe('403 NOT_OWNER');
    await expect(
      refusal(setup().service.setHidden(as(SELLER, UserRole.SELLER), 1, true)),
    ).resolves.toBe('allowed');
    await expect(
      refusal(setup().service.setHidden(as(1, UserRole.ADMIN), 1, true)),
    ).resolves.toBe('allowed');
  });

  it('treats a hidden comment as gone, except for moderation', async () => {
    const hidden = { status: CommentStatus.HIDDEN };
    await expect(
      refusal(setup(hidden).service.update(as(AUTHOR), 1, 'x')),
    ).resolves.toBe('404');
    await expect(
      refusal(setup(hidden).service.report(as(8), 1, 'Spam here')),
    ).resolves.toBe('404');
    await expect(
      refusal(
        setup(hidden).service.setHidden(as(SELLER, UserRole.SELLER), 1, false),
      ),
    ).resolves.toBe('allowed');
  });

  it('refuses reporting your own comment, or the same comment twice', async () => {
    await expect(
      refusal(setup().service.report(as(AUTHOR), 1, 'Spam here')),
    ).resolves.toBe('400 SELF_NOT_ALLOWED');
    const twice = setup();
    twice.reports.findOne.mockResolvedValue({ id: 1 });
    await expect(
      refusal(twice.service.report(as(8), 1, 'Spam here')),
    ).resolves.toBe('409 ALREADY_REPORTED');
  });
});
