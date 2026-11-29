import { Column } from 'typeorm';

export class ShippingAddress {
  @Column({ type: 'varchar', length: 80, nullable: true })
  recipientName: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  phone: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  line1: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  line2: string | null;

  @Column({ type: 'varchar', length: 60, nullable: true })
  city: string | null;

  @Column({ type: 'varchar', length: 12, nullable: true })
  postalCode: string | null;
}
