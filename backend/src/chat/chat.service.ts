import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, In, IsNull, Repository } from 'typeorm';
import { pageWindow } from '../common/dto/pagination-query.dto';
import { ApprovalStatus } from '../common/enums/approval-status.enum';
import { ConversationType } from '../common/enums/conversation-type.enum';
import { SupportStatus } from '../common/enums/support-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import { AuthUser } from '../common/interfaces/authenticated-request.interface';
import {
  CursorPage,
  cursorPage,
  PaginatedResult,
} from '../common/interfaces/paginated-result.interface';
import { CursorQueryDto } from '../common/dto/cursor-query.dto';
import { plainText } from '../common/utils/plain-text';
import { RateLimiter } from '../common/utils/rate-limiter';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { Shop } from '../shops/entities/shop.entity';
import { User } from '../users/entities/user.entity';
import { ChatRealtime } from './chat-realtime';
import {
  AssignTicketDto,
  ConversationsQueryDto,
  OpenTicketDto,
  StartConversationDto,
  SupportQueryDto,
} from './dto/chat.dto';
import { Conversation } from './entities/conversation.entity';
import { Message } from './entities/message.entity';
import { coded } from '../common/errors/error-codes';

type Side = 'requester' | 'other';

export interface ConversationView {
  id: number;
  type: ConversationType;
  subject: string | null;
  supportStatus: SupportStatus | null;
  shop: { id: number; name: string } | null;
  product: { id: number; title: string } | null;
  orderId: number | null;
  requester: { id: number; name: string };
  assignedAdmin: { id: number; name: string } | null;
  lastMessageAt: Date | null;
  lastMessage: { body: string; senderId: number; createdAt: Date } | null;
  unread: number;
  createdAt: Date;
}

export interface MessageView {
  id: number;
  conversationId: number;
  senderId: number;
  senderName: string;
  fromRequester: boolean;
  body: string;
  readAt: Date | null;
  createdAt: Date;
}

const PREVIEW_LENGTH = 120;

@Injectable()
export class ChatService {
  private readonly limiter: RateLimiter;

  constructor(
    @InjectRepository(Conversation)
    private readonly conversations: Repository<Conversation>,
    @InjectRepository(Message)
    private readonly messages: Repository<Message>,
    @InjectRepository(Shop)
    private readonly shops: Repository<Shop>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly notifications: NotificationsService,
    private readonly realtime: ChatRealtime,
    config: ConfigService,
  ) {
    this.limiter = new RateLimiter(
      Number(config.get<string>('CHAT_MESSAGE_LIMIT') ?? 20),
      60_000,
    );
  }

  // ---------- starting conversations

  // Starts (or reuses) a buyer's chat with a shop. The shop can be given
  // directly or taken from a product or one of the buyer's orders. There is
  // one chat per buyer, shop and product, plus one general chat per shop.
  async startShopChat(user: AuthUser, dto: StartConversationDto) {
    let shopId = dto.shopId ?? null;
    let productId: number | null = null;
    let orderId: number | null = null;

    if (dto.productId) {
      const product = await this.products.findOne({
        where: { id: dto.productId },
      });
      if (!product) {
        throw new NotFoundException('Product not found.');
      }
      shopId = this.sameShop(shopId, product.shopId);
      productId = product.id;
    }
    if (dto.orderId) {
      const order = await this.orders.findOne({ where: { id: dto.orderId } });
      if (!order || order.buyerId !== user.userId) {
        throw new NotFoundException('Order not found.');
      }
      shopId = this.sameShop(shopId, order.shopId);
      orderId = order.id;
    }
    if (!shopId) {
      throw new BadRequestException(
        coded(
          'CHAT_TARGET_REQUIRED',
          'Say which shop to message: shopId, productId or orderId.',
        ),
      );
    }
    const shop = await this.shops.findOne({ where: { id: shopId } });
    if (
      !shop ||
      shop.deletedAt ||
      shop.approvalStatus !== ApprovalStatus.APPROVED
    ) {
      throw new NotFoundException('Shop not found.');
    }
    if (shop.sellerId === user.userId) {
      throw new BadRequestException(
        coded('SELF_NOT_ALLOWED', 'You cannot message your own shop.'),
      );
    }

    const { conversation, created } = await this.dataSource.transaction(
      async (manager) => {
        // Serialises "find or create" for this buyer and shop, so two quick
        // clicks cannot open two chats.
        await manager.query('SELECT pg_advisory_xact_lock($1, $2)', [
          user.userId,
          shop.id,
        ]);
        const existing = await manager.findOne(Conversation, {
          where: {
            type: ConversationType.SHOP,
            requesterId: user.userId,
            shopId: shop.id,
            productId: productId ?? IsNull(),
          },
        });
        if (existing) {
          if (orderId && !existing.orderId) {
            existing.orderId = orderId;
            await manager.save(existing);
          }
          return { conversation: existing, created: false };
        }
        const fresh = await manager.save(
          manager.create(Conversation, {
            type: ConversationType.SHOP,
            requesterId: user.userId,
            shopId: shop.id,
            productId,
            orderId,
          }),
        );
        return { conversation: fresh, created: true };
      },
    );

    if (dto.message) {
      await this.send(user, conversation.id, dto.message);
    }
    return { created, conversation: await this.view(user, conversation.id) };
  }

  // A buyer or seller opens a support ticket with the admin team.
  async openTicket(user: AuthUser, dto: OpenTicketDto) {
    if (dto.orderId) {
      await this.assertOrderVisible(user, dto.orderId);
    }
    const subject = plainText(dto.subject);
    if (subject.length < 3) {
      throw new BadRequestException(
        coded('TICKET_SUBJECT_REQUIRED', 'Please give the ticket a subject.'),
      );
    }
    const ticket = await this.conversations.save(
      this.conversations.create({
        type: ConversationType.SUPPORT,
        requesterId: user.userId,
        subject,
        orderId: dto.orderId ?? null,
        supportStatus: SupportStatus.OPEN,
      }),
    );
    // The first message goes out without a chat notification: admins get
    // the "new ticket" notification below instead.
    await this.send(user, ticket.id, dto.message, { notify: false });
    const requester = await this.users.findOneByOrFail({ id: user.userId });
    await this.notifications.notifyAdmins({
      type: NotificationType.SUPPORT_TICKET,
      title: `New support ticket #${ticket.id}`,
      body: `${requester.name}: ${subject}`,
      link: `/admin/support/${ticket.id}`,
      data: { conversationId: ticket.id },
    });
    return this.view(user, ticket.id);
  }

  // ---------- reading

  async listMine(
    user: AuthUser,
    query: ConversationsQueryDto,
  ): Promise<PaginatedResult<ConversationView>> {
    const { page, limit, skip, order } = pageWindow(query);
    const qb = this.conversations
      .createQueryBuilder('c')
      .leftJoin('c.shop', 'shop');
    if (user.role === UserRole.ADMIN) {
      // Admins work from the support inbox; here they see tickets they own.
      qb.where('c.type = :support', {
        support: ConversationType.SUPPORT,
      }).andWhere('c.assignedAdminId = :me', { me: user.userId });
    } else {
      qb.where(
        new Brackets((w) => {
          w.where('c.requesterId = :me', { me: user.userId }).orWhere(
            'c.type = :shopType AND shop.sellerId = :me',
            { shopType: ConversationType.SHOP, me: user.userId },
          );
        }),
      );
    }
    if (query.type) {
      qb.andWhere('c.type = :type', { type: query.type });
    }
    const [rows, total] = await qb
      .orderBy('c.lastMessageAt', order, 'NULLS LAST')
      .addOrderBy('c.id', order)
      .skip(skip)
      .take(limit)
      .getManyAndCount();
    return { items: await this.views(user, rows), total, page, limit };
  }

  async view(user: AuthUser, id: number): Promise<ConversationView> {
    const { conversation } = await this.access(user, id);
    const [view] = await this.views(user, [conversation]);
    return view;
  }

  // Newest first in pages, each page returned oldest-to-newest for display.
  async history(
    user: AuthUser,
    id: number,
    query: CursorQueryDto,
  ): Promise<CursorPage<MessageView>> {
    await this.access(user, id);
    const limit = query.limit ?? 30;
    const qb = this.messages
      .createQueryBuilder('m')
      .leftJoin('m.sender', 'sender')
      .addSelect(['sender.id', 'sender.name'])
      .where('m.conversationId = :id', { id })
      .orderBy('m.id', 'DESC')
      .take(limit + 1);
    if (query.before) {
      qb.andWhere('m.id < :before', { before: query.before });
    }
    const { rows, nextBefore } = cursorPage(await qb.getMany(), limit);
    return {
      items: rows.reverse().map((m) => this.messageView(m)),
      nextBefore,
    };
  }

  // ---------- sending and reading receipts

  async send(
    user: AuthUser,
    conversationId: number,
    rawBody: string,
    options: { notify?: boolean } = {},
  ): Promise<MessageView> {
    const wait = this.limiter.take(`chat:${user.userId}`);
    if (wait > 0) {
      throw new HttpException(
        coded(
          'RATE_LIMITED',
          `You are sending messages too fast. Try again in ${wait}s.`,
        ),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const { conversation, side } = await this.access(user, conversationId);
    if (conversation.supportStatus === SupportStatus.CLOSED) {
      throw new BadRequestException(
        coded(
          'TICKET_CLOSED',
          side === 'requester'
            ? 'This ticket is closed. Reopen it to continue.'
            : 'This ticket is closed.',
        ),
      );
    }
    await this.assertCanReply(conversation, side);
    const body = plainText(rawBody);
    if (!body) {
      throw new BadRequestException(
        coded('MESSAGE_EMPTY', 'The message is empty.'),
      );
    }

    const message = await this.messages.save(
      this.messages.create({
        conversationId,
        senderId: user.userId,
        fromRequester: side === 'requester',
        body,
      }),
    );
    const changes: Partial<Conversation> = { lastMessageAt: message.createdAt };
    if (conversation.type === ConversationType.SUPPORT) {
      changes.supportStatus =
        side === 'requester' ? SupportStatus.OPEN : SupportStatus.PENDING;
      // The first admin to answer an unassigned ticket takes it.
      if (side === 'other' && !conversation.assignedAdminId) {
        changes.assignedAdminId = user.userId;
      }
    }
    await this.conversations.update(conversationId, changes);
    Object.assign(conversation, changes);

    const sender = await this.users.findOneByOrFail({ id: user.userId });
    const view = this.messageView({ ...message, sender });
    this.realtime.toConversation(conversationId, 'message:new', view);

    // Recipients are always on the other side from the sender.
    const recipients = await this.recipients(conversation, side);
    const unread = await this.unreadFor(
      conversation,
      side === 'requester' ? 'other' : 'requester',
    );
    for (const userId of recipients) {
      this.realtime.toUser(userId, 'conversation:updated', {
        conversationId,
        lastMessage: this.preview(view),
        unread,
      });
    }
    if (options.notify !== false) {
      await this.notifications.notifyChat(recipients, conversationId, {
        type: NotificationType.CHAT_MESSAGE,
        title:
          conversation.type === ConversationType.SUPPORT
            ? `Support ticket #${conversationId}`
            : `Message from ${sender.name}`,
        body: body.slice(0, PREVIEW_LENGTH),
        link: `/conversations/${conversationId}`,
      });
    }
    return view;
  }

  // Marks everything the other side wrote as read and tells the room.
  async markRead(user: AuthUser, conversationId: number) {
    const { side } = await this.access(user, conversationId);
    const readAt = new Date();
    const result = await this.messages.update(
      {
        conversationId,
        fromRequester: side !== 'requester',
        readAt: IsNull(),
      },
      { readAt },
    );
    const updated = result.affected ?? 0;
    if (updated > 0) {
      this.realtime.toConversation(conversationId, 'message:read', {
        conversationId,
        readerId: user.userId,
        side,
        readAt,
      });
    }
    await this.notifications.markConversationRead(user.userId, conversationId);
    return { conversationId, updated, readAt };
  }

  // ---------- support tickets

  async reopen(user: AuthUser, id: number) {
    const { conversation, side } = await this.access(user, id);
    if (conversation.type !== ConversationType.SUPPORT) {
      throw new BadRequestException(
        coded('NOT_A_TICKET', 'Only support tickets can be reopened.'),
      );
    }
    if (side !== 'requester') {
      throw new ForbiddenException(
        coded('NOT_OWNER', 'Only the person who opened it can reopen it.'),
      );
    }
    if (conversation.supportStatus !== SupportStatus.CLOSED) {
      throw new BadRequestException(
        coded('TICKET_NOT_CLOSED', 'This ticket is not closed.'),
      );
    }
    await this.conversations.update(id, { supportStatus: SupportStatus.OPEN });
    const notice = {
      type: NotificationType.SUPPORT_UPDATE,
      title: `Ticket #${id} reopened`,
      body: conversation.subject ?? 'A support ticket was reopened.',
      link: `/admin/support/${id}`,
      data: { conversationId: id },
    } as const;
    if (conversation.assignedAdminId) {
      await this.notifications.notify(conversation.assignedAdminId, notice);
    } else {
      await this.notifications.notifyAdmins(notice);
    }
    this.realtime.toConversation(id, 'ticket:status', {
      conversationId: id,
      status: SupportStatus.OPEN,
    });
    return this.view(user, id);
  }

  async listSupport(
    admin: AuthUser,
    query: SupportQueryDto,
  ): Promise<PaginatedResult<ConversationView>> {
    const { page, limit, skip, order } = pageWindow(query);
    const qb = this.conversations
      .createQueryBuilder('c')
      .where('c.type = :support', { support: ConversationType.SUPPORT });
    if (query.status) {
      qb.andWhere('c.supportStatus = :status', { status: query.status });
    }
    if (query.assigned === 'me') {
      qb.andWhere('c.assignedAdminId = :me', { me: admin.userId });
    } else if (query.assigned === 'none') {
      qb.andWhere('c.assignedAdminId IS NULL');
    }
    const [rows, total] = await qb
      .orderBy('c.lastMessageAt', order, 'NULLS LAST')
      .addOrderBy('c.id', order)
      .skip(skip)
      .take(limit)
      .getManyAndCount();
    return { items: await this.views(admin, rows), total, page, limit };
  }

  async assign(admin: AuthUser, id: number, dto: AssignTicketDto) {
    const ticket = await this.findTicket(id);
    const adminId = dto.adminId ?? admin.userId;
    if (adminId !== admin.userId) {
      const target = await this.users.findOne({ where: { id: adminId } });
      if (
        !target ||
        target.role !== UserRole.ADMIN ||
        target.status !== UserStatus.ACTIVE
      ) {
        throw new BadRequestException(
          coded('ADMIN_NOT_ACTIVE', 'That user is not an active admin.'),
        );
      }
    }
    ticket.assignedAdminId = adminId;
    await this.conversations.save(ticket);
    if (adminId !== admin.userId) {
      await this.notifications.notify(adminId, {
        type: NotificationType.SUPPORT_TICKET,
        title: `Ticket #${id} assigned to you`,
        body: ticket.subject ?? 'A support ticket was assigned to you.',
        link: `/admin/support/${id}`,
        data: { conversationId: id },
      });
    }
    return this.view(admin, id);
  }

  async setStatus(admin: AuthUser, id: number, status: SupportStatus) {
    const ticket = await this.findTicket(id);
    if (ticket.supportStatus === status) {
      return this.view(admin, id);
    }
    ticket.supportStatus = status;
    if (!ticket.assignedAdminId) {
      ticket.assignedAdminId = admin.userId;
    }
    await this.conversations.save(ticket);
    this.realtime.toConversation(id, 'ticket:status', {
      conversationId: id,
      status,
    });
    await this.notifications.notify(ticket.requesterId, {
      type: NotificationType.SUPPORT_UPDATE,
      title:
        status === SupportStatus.CLOSED
          ? `Ticket #${id} closed`
          : `Ticket #${id} updated`,
      body:
        status === SupportStatus.CLOSED
          ? 'The support team closed your ticket. You can reopen it if you need more help.'
          : `Your ticket is now ${status}.`,
      link: `/conversations/${id}`,
      data: { conversationId: id, status },
    });
    return this.view(admin, id);
  }

  // ---------- access rules

  // A shop chat is visible to its buyer and the shop's seller; a support
  // ticket to its requester and every admin. Everyone else gets 404, so ids
  // of other people's conversations are not confirmed to exist.
  async access(
    user: AuthUser,
    id: number,
  ): Promise<{ conversation: Conversation; side: Side }> {
    const conversation = await this.conversations.findOne({
      where: { id },
      relations: { shop: true },
    });
    const side = conversation ? this.sideFor(user, conversation) : null;
    if (!conversation || !side) {
      throw new NotFoundException('Conversation not found.');
    }
    return { conversation, side };
  }

  // Everyone who should see this conversation live (used by the gateway).
  participantIds(conversation: Conversation): number[] {
    const ids = [conversation.requesterId];
    if (conversation.type === ConversationType.SHOP && conversation.shop) {
      ids.push(conversation.shop.sellerId);
    }
    if (conversation.assignedAdminId) {
      ids.push(conversation.assignedAdminId);
    }
    return ids;
  }

  private sideFor(user: AuthUser, conversation: Conversation): Side | null {
    if (conversation.requesterId === user.userId) {
      return 'requester';
    }
    if (conversation.type === ConversationType.SHOP) {
      return conversation.shop?.sellerId === user.userId ? 'other' : null;
    }
    return user.role === UserRole.ADMIN ? 'other' : null;
  }

  // Past messages stay readable, but nobody can write to a closed shop or to
  // someone who deleted their account.
  private async assertCanReply(conversation: Conversation, side: Side) {
    if (
      conversation.type === ConversationType.SHOP &&
      conversation.shop?.deletedAt
    ) {
      throw new BadRequestException(
        coded('CHAT_CLOSED', 'This shop has closed.'),
      );
    }
    if (side === 'other') {
      const requester = await this.users.findOne({
        select: { id: true, deletedAt: true },
        where: { id: conversation.requesterId },
      });
      if (requester?.deletedAt) {
        throw new BadRequestException(
          coded('CHAT_CLOSED', 'This person has deleted their account.'),
        );
      }
    }
  }

  private async recipients(conversation: Conversation, from: Side) {
    if (from === 'other') {
      return [conversation.requesterId];
    }
    if (conversation.type === ConversationType.SHOP) {
      return conversation.shop ? [conversation.shop.sellerId] : [];
    }
    if (conversation.assignedAdminId) {
      return [conversation.assignedAdminId];
    }
    const admins = await this.users.find({
      select: { id: true },
      where: { role: UserRole.ADMIN, status: UserStatus.ACTIVE },
    });
    return admins.map((a) => a.id);
  }

  private async unreadFor(conversation: Conversation, side: Side) {
    return this.messages.count({
      where: {
        conversationId: conversation.id,
        fromRequester: side !== 'requester',
        readAt: IsNull(),
      },
    });
  }

  private sameShop(current: number | null, next: number) {
    if (current && current !== next) {
      throw new BadRequestException(
        coded(
          'CHAT_SHOP_MISMATCH',
          'The product or order belongs to a different shop.',
        ),
      );
    }
    return next;
  }

  private async assertOrderVisible(user: AuthUser, orderId: number) {
    const order = await this.orders.findOne({ where: { id: orderId } });
    if (order && order.buyerId === user.userId) {
      return;
    }
    if (order && user.role === UserRole.SELLER) {
      const shop = await this.shops.findOne({
        where: { sellerId: user.userId },
      });
      if (shop && order.shopId === shop.id) {
        return;
      }
    }
    throw new NotFoundException('Order not found.');
  }

  private async findTicket(id: number) {
    const ticket = await this.conversations.findOne({
      where: { id, type: ConversationType.SUPPORT },
    });
    if (!ticket) {
      throw new NotFoundException('Ticket not found.');
    }
    return ticket;
  }

  // ---------- views

  private async views(
    user: AuthUser,
    rows: Conversation[],
  ): Promise<ConversationView[]> {
    if (rows.length === 0) {
      return [];
    }
    const ids = rows.map((c) => c.id);
    const full = await this.conversations.find({
      where: { id: In(ids) },
      relations: {
        shop: true,
        product: true,
        requester: true,
        assignedAdmin: true,
      },
    });
    const byId = new Map(full.map((c) => [c.id, c]));

    const last: Array<{
      conversationId: number;
      body: string;
      senderId: number;
      createdAt: Date;
    }> = await this.messages
      .createQueryBuilder('m')
      .distinctOn(['m.conversationId'])
      .select('m.conversationId', 'conversationId')
      .addSelect('m.body', 'body')
      .addSelect('m.senderId', 'senderId')
      .addSelect('m.createdAt', 'createdAt')
      .where('m.conversationId IN (:...ids)', { ids })
      .orderBy('m.conversationId')
      .addOrderBy('m.id', 'DESC')
      .getRawMany();
    const lastById = new Map(last.map((m) => [Number(m.conversationId), m]));

    const unread = new Map<number, number>();
    for (const c of full) {
      const side = this.sideFor(user, c) ?? 'other';
      unread.set(c.id, await this.unreadFor(c, side));
    }

    return rows.map((row) => {
      const c = byId.get(row.id) ?? row;
      const m = lastById.get(c.id);
      return {
        id: c.id,
        type: c.type,
        subject: c.subject,
        supportStatus: c.supportStatus,
        shop: c.shop ? { id: c.shop.id, name: c.shop.name } : null,
        product: c.product
          ? { id: c.product.id, title: c.product.title }
          : null,
        orderId: c.orderId,
        requester: {
          id: c.requester?.id ?? c.requesterId,
          name: c.requester?.name ?? '',
        },
        assignedAdmin: c.assignedAdmin
          ? { id: c.assignedAdmin.id, name: c.assignedAdmin.name }
          : null,
        lastMessageAt: c.lastMessageAt,
        lastMessage: m
          ? {
              body: m.body.slice(0, PREVIEW_LENGTH),
              senderId: Number(m.senderId),
              createdAt: m.createdAt,
            }
          : null,
        unread: unread.get(c.id) ?? 0,
        createdAt: c.createdAt,
      };
    });
  }

  private messageView(m: Message): MessageView {
    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      senderName: m.sender?.name ?? '',
      fromRequester: m.fromRequester,
      body: m.body,
      readAt: m.readAt ?? null,
      createdAt: m.createdAt,
    };
  }

  private preview(view: MessageView) {
    return {
      body: view.body.slice(0, PREVIEW_LENGTH),
      senderId: view.senderId,
      createdAt: view.createdAt,
    };
  }
}
