import { NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, Repository } from 'typeorm';
import { ConversationType } from '../common/enums/conversation-type.enum';
import { SupportStatus } from '../common/enums/support-status.enum';
import { UserRole } from '../common/enums/user-role.enum';
import { AuthUser } from '../common/interfaces/authenticated-request.interface';
import { NotificationsService } from '../notifications/notifications.service';
import { ChatRealtime } from './chat-realtime';
import { ChatService } from './chat.service';
import { Conversation } from './entities/conversation.entity';

const user = (userId: number, role = UserRole.BUYER): AuthUser => ({
  userId,
  role,
  emailVerified: true,
});

function serviceWith(conversation: Partial<Conversation>) {
  const conversations = {
    findOne: () => Promise.resolve(conversation),
  } as unknown as Repository<Conversation>;
  const none = {} as Repository<never>;
  return new ChatService(
    conversations,
    none,
    none,
    none,
    none,
    none,
    {} as DataSource,
    {} as NotificationsService,
    new ChatRealtime(),
    { get: () => undefined } as unknown as ConfigService,
  );
}

describe('ChatService access rules', () => {
  const shopChat = {
    id: 1,
    type: ConversationType.SHOP,
    requesterId: 10,
    shop: { sellerId: 20 } as Conversation['shop'],
  };
  const ticket = {
    id: 2,
    type: ConversationType.SUPPORT,
    requesterId: 10,
    supportStatus: SupportStatus.OPEN,
    shop: null,
  };

  it('lets the buyer and the shop seller into a shop chat', async () => {
    const chat = serviceWith(shopChat);
    await expect(chat.access(user(10), 1)).resolves.toMatchObject({
      side: 'requester',
    });
    await expect(
      chat.access(user(20, UserRole.SELLER), 1),
    ).resolves.toMatchObject({ side: 'other' });
  });

  it('hides a shop chat from other sellers and from admins', async () => {
    const chat = serviceWith(shopChat);
    await expect(chat.access(user(30, UserRole.SELLER), 1)).rejects.toThrow(
      NotFoundException,
    );
    await expect(chat.access(user(40, UserRole.ADMIN), 1)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('lets the requester and any admin into a support ticket', async () => {
    const chat = serviceWith(ticket);
    await expect(chat.access(user(10), 2)).resolves.toMatchObject({
      side: 'requester',
    });
    await expect(
      chat.access(user(40, UserRole.ADMIN), 2),
    ).resolves.toMatchObject({ side: 'other' });
    await expect(chat.access(user(11), 2)).rejects.toThrow(NotFoundException);
  });
});
