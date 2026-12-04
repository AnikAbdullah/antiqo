import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AssistantConversation } from './assistant-conversation.entity';

export type AssistantRole = 'user' | 'assistant';

@Entity('assistant_messages')
@Index('IDX_assistant_messages_conversation', ['conversationId', 'id'])
export class AssistantMessage {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  conversationId: number;

  @ManyToOne(() => AssistantConversation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversationId' })
  conversation: AssistantConversation;

  @Column({ type: 'varchar', length: 10 })
  role: AssistantRole;

  @Column({ type: 'text' })
  content: string;

  // The tools the assistant used for this answer (name and arguments), so a
  // client can show "searched the catalogue for ..." under the reply.
  @Column({ type: 'jsonb', nullable: true })
  toolCalls: Array<{ name: string; args: Record<string, unknown> }> | null;

  @CreateDateColumn()
  createdAt: Date;
}
