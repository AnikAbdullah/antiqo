import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

// Remembers the answer to a request sent with an Idempotency-Key header, so
// a retried or double-clicked request gets the same answer instead of
// creating a second order or payment.
@Entity('idempotency_keys')
@Unique('UQ_idempotency_keys_user_key', ['userId', 'key'])
@Index('IDX_idempotency_keys_created', ['createdAt'])
export class IdempotencyKey {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  userId: number;

  @Column({ type: 'varchar', length: 128 })
  key: string;

  @Column({ type: 'char', length: 64 })
  requestHash: string;

  // Null while the first request is still running.
  @Column({ type: 'int', nullable: true })
  statusCode: number | null;

  @Column({ type: 'jsonb', nullable: true })
  responseBody: unknown;

  @CreateDateColumn()
  createdAt: Date;
}
