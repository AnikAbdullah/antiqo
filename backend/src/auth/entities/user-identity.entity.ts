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
import { SocialProvider } from '../social/social-provider.enum';

// A Google or GitHub account that signs in as this user. Found by the
// provider's own id, so a later change of email at the provider still
// reaches the same account.
@Entity('user_identities')
@Unique('UQ_user_identities_provider_account', ['provider', 'providerUserId'])
@Unique('UQ_user_identities_user_provider', ['userId', 'provider'])
@Index('IDX_user_identities_user', ['userId'])
export class UserIdentity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  userId: number;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'enum', enum: SocialProvider })
  provider: SocialProvider;

  @Column({ length: 255 })
  providerUserId: string;

  // The email the provider reported when it was linked, for support.
  @Column({ type: 'varchar', length: 255, nullable: true })
  email: string | null;

  @CreateDateColumn()
  createdAt: Date;
}
