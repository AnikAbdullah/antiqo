import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

// The one-time code a Google or GitHub sign-in hands to the browser. The
// client swaps it for tokens (POST /auth/oauth/exchange) within two
// minutes, so tokens never travel in a URL. Stored as a SHA-256 hash.
@Entity('login_codes')
@Unique('UQ_login_codes_hash', ['codeHash'])
@Index('IDX_login_codes_user', ['userId'])
export class LoginCode {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'char', length: 64 })
  codeHash: string;

  @Column()
  expiresAt: Date;

  @Column({ type: 'timestamp', nullable: true })
  usedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
