import {
  CreateDateColumn,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

// One row per AI call a user makes, for the daily limit.
@Entity('ai_requests')
@Index('IDX_ai_requests_user_created', ['userId', 'createdAt'])
export class AiRequest {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  // assistant | listing
  @Column({ type: 'varchar', length: 20 })
  feature: string;

  @CreateDateColumn()
  createdAt: Date;
}
