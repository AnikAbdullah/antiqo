import { MigrationInterface, QueryRunner } from 'typeorm';

// Online payment: payments, refunds, idempotency keys, and the order
// columns for payment method, deadline and commission.
export class OnlinePayments1796410149865 implements MigrationInterface {
  name = 'OnlinePayments1796410149865';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "idempotency_keys" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "key" character varying(128) NOT NULL,
                "requestHash" character(64) NOT NULL,
                "statusCode" integer,
                "responseBody" jsonb,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_idempotency_keys_user_key" UNIQUE ("userId", "key"),
                CONSTRAINT "PK_8ad20779ad0411107a56e53d0f6" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_idempotency_keys_created" ON "idempotency_keys" ("createdAt")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."payments_status_enum" AS ENUM(
                'initiated',
                'succeeded',
                'failed',
                'cancelled',
                'expired',
                'refunded'
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "payments" (
                "id" SERIAL NOT NULL,
                "orderId" integer NOT NULL,
                "provider" character varying(20) NOT NULL,
                "tranId" character varying(30) NOT NULL,
                "amountPaisa" integer NOT NULL,
                "currency" character(3) NOT NULL DEFAULT 'BDT',
                "status" "public"."payments_status_enum" NOT NULL DEFAULT 'initiated',
                "gatewayUrl" character varying(500),
                "valId" character varying(100),
                "bankTranId" character varying(100),
                "method" character varying(80),
                "refundedPaisa" integer NOT NULL DEFAULT '0',
                "failureReason" character varying(255),
                "gatewayResponse" jsonb,
                "paidAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_payments_tran_id" UNIQUE ("tranId"),
                CONSTRAINT "CHK_payments_refunded" CHECK (
                    "refundedPaisa" >= 0
                    AND "refundedPaisa" <= "amountPaisa"
                ),
                CONSTRAINT "CHK_payments_amount" CHECK ("amountPaisa" > 0),
                CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_payments_status" ON "payments" ("status")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_payments_order" ON "payments" ("orderId")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."refunds_status_enum" AS ENUM('pending', 'processing', 'succeeded', 'failed')
        `);
    await queryRunner.query(`
            CREATE TABLE "refunds" (
                "id" SERIAL NOT NULL,
                "orderId" integer NOT NULL,
                "paymentId" integer,
                "returnId" integer,
                "amountPaisa" integer NOT NULL,
                "method" character varying(10) NOT NULL,
                "status" "public"."refunds_status_enum" NOT NULL DEFAULT 'pending',
                "reason" character varying(255) NOT NULL,
                "gatewayRefundId" character varying(100),
                "failureReason" character varying(255),
                "gatewayResponse" jsonb,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_refunds_amount" CHECK ("amountPaisa" > 0),
                CONSTRAINT "PK_5106efb01eeda7e49a78b869738" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_refunds_order" ON "refunds" ("orderId")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."orders_paymentmethod_enum" AS ENUM('cod', 'online')
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "paymentMethod" "public"."orders_paymentmethod_enum" NOT NULL DEFAULT 'cod'
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "paymentDueAt" TIMESTAMP
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "commission" numeric(10, 2)
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "sellerEarnings" numeric(10, 2)
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."orders_status_enum"
            ADD VALUE 'awaiting_payment'
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."orders_paymentstatus_enum"
            ADD VALUE 'unpaid'
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."orders_paymentstatus_enum"
            ADD VALUE 'paid'
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_orders_status_payment_due" ON "orders" ("status", "paymentDueAt")
        `);
    await queryRunner.query(`
            ALTER TABLE "payments"
            ADD CONSTRAINT "FK_af929a5f2a400fdb6913b4967e1" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "refunds"
            ADD CONSTRAINT "FK_605cf4d367799f3e5cfb9f68229" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "refunds"
            ADD CONSTRAINT "FK_a276dea330e561499e4a6e1b309" FOREIGN KEY ("paymentId") REFERENCES "payments"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "refunds"
            ADD CONSTRAINT "FK_3c8887a9c4a3b9780ebf294830a" FOREIGN KEY ("returnId") REFERENCES "returns"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "refunds" DROP CONSTRAINT "FK_3c8887a9c4a3b9780ebf294830a"
        `);
    await queryRunner.query(`
            ALTER TABLE "refunds" DROP CONSTRAINT "FK_a276dea330e561499e4a6e1b309"
        `);
    await queryRunner.query(`
            ALTER TABLE "refunds" DROP CONSTRAINT "FK_605cf4d367799f3e5cfb9f68229"
        `);
    await queryRunner.query(`
            ALTER TABLE "payments" DROP CONSTRAINT "FK_af929a5f2a400fdb6913b4967e1"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_orders_status_payment_due"
        `);
    // Postgres cannot drop enum values, so the old types are rebuilt.
    // Online orders are folded back into the cash-on-delivery states.
    await queryRunner.query(`
            UPDATE "orders" SET "status" = 'cancelled' WHERE "status" = 'awaiting_payment'
        `);
    await queryRunner.query(`
            UPDATE "orders" SET "paymentStatus" = CASE "paymentStatus"
                WHEN 'paid' THEN 'cod_collected'::"public"."orders_paymentstatus_enum"
                ELSE 'cod_pending'::"public"."orders_paymentstatus_enum" END
            WHERE "paymentStatus" IN ('paid', 'unpaid')
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."orders_paymentstatus_enum_old" AS ENUM('cod_pending', 'cod_collected', 'refunded')
        `);
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "paymentStatus" DROP DEFAULT`,
    );
    await queryRunner.query(`
            ALTER TABLE "orders"
            ALTER COLUMN "paymentStatus" TYPE "public"."orders_paymentstatus_enum_old" USING "paymentStatus"::"text"::"public"."orders_paymentstatus_enum_old"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."orders_paymentstatus_enum"
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."orders_paymentstatus_enum_old"
            RENAME TO "orders_paymentstatus_enum"
        `);
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "paymentStatus" SET DEFAULT 'cod_pending'`,
    );
    await queryRunner.query(`
            CREATE TYPE "public"."orders_status_enum_old" AS ENUM(
                'pending',
                'confirmed',
                'shipped',
                'delivered',
                'cancelled'
            )
        `);
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(`
            ALTER TABLE "orders"
            ALTER COLUMN "status" TYPE "public"."orders_status_enum_old" USING "status"::"text"::"public"."orders_status_enum_old"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."orders_status_enum"
        `);
    await queryRunner.query(`
            ALTER TYPE "public"."orders_status_enum_old"
            RENAME TO "orders_status_enum"
        `);
    await queryRunner.query(
      `ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'pending'`,
    );
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "sellerEarnings"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "commission"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "paymentDueAt"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "paymentMethod"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."orders_paymentmethod_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_refunds_order"
        `);
    await queryRunner.query(`
            DROP TABLE "refunds"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."refunds_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_payments_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_payments_status"
        `);
    await queryRunner.query(`
            DROP TABLE "payments"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."payments_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_idempotency_keys_created"
        `);
    await queryRunner.query(`
            DROP TABLE "idempotency_keys"
        `);
  }
}
