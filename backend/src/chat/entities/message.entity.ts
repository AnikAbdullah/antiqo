import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Conversation } from './conversation.entity';

@Entity('messages')
@Index('IDX_messages_conversation', ['conversationId', 'id'])
@Check('CHK_messages_body', `char_length("body") BETWEEN 1 AND 2000`)
export class Message {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  conversationId: number;

  @ManyToOne(() => Conversation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversationId' })
  conversation: Conversation;

  @Column()
  senderId: number;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'senderId' })
  sender: User;

  // Which side wrote it: the requester, or the other side (the shop's
  // seller, or any admin for support). Read receipts and unread counts
  // work per side, so any admin reading a ticket marks it read.
  @Column()
  fromRequester: boolean;

  @Column({ type: 'text' })
  body: string;

  // When the other side first read it.
  @Column({ type: 'timestamp', nullable: true })
  readAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
