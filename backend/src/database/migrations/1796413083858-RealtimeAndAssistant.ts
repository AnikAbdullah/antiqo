import { MigrationInterface, QueryRunner } from 'typeorm';

// Phase 3: chat and support tickets, product comments, notifications, the
// AI assistant's history and usage, and comment reports.
export class RealtimeAndAssistant1796413083858 implements MigrationInterface {
  name = 'RealtimeAndAssistant1796413083858';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "ai_requests" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "feature" character varying(20) NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_d4998cd9c5fa6ec72b322504924" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_ai_requests_user_created" ON "ai_requests" ("userId", "createdAt")
        `);
    await queryRunner.query(`
            CREATE TABLE "assistant_conversations" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "title" character varying(120) NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_ba3c0e4c991d8449c4c80dcc866" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_assistant_conversations_user" ON "assistant_conversations" ("userId", "updatedAt")
        `);
    await queryRunner.query(`
            CREATE TABLE "assistant_messages" (
                "id" SERIAL NOT NULL,
                "conversationId" integer NOT NULL,
                "role" character varying(10) NOT NULL,
                "content" text NOT NULL,
                "toolCalls" jsonb,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_2e3cd3325f853089044baca6b77" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_assistant_messages_conversation" ON "assistant_messages" ("conversationId", "id")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."conversations_type_enum" AS ENUM('shop', 'support')
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."conversations_supportstatus_enum" AS ENUM('open', 'pending', 'closed')
        `);
    await queryRunner.query(`
            CREATE TABLE "conversations" (
                "id" SERIAL NOT NULL,
                "type" "public"."conversations_type_enum" NOT NULL,
                "requesterId" integer NOT NULL,
                "shopId" integer,
                "productId" integer,
                "orderId" integer,
                "subject" character varying(160),
                "supportStatus" "public"."conversations_supportstatus_enum",
                "assignedAdminId" integer,
                "lastMessageAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_conversations_kind" CHECK (
                    (
                        "type" = 'shop'
                        AND "shopId" IS NOT NULL
                        AND "supportStatus" IS NULL
                    )
                    OR (
                        "type" = 'support'
                        AND "shopId" IS NULL
                        AND "supportStatus" IS NOT NULL
                    )
                ),
                CONSTRAINT "PK_ee34f4f7ced4ec8681f26bf04ef" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_conversations_support" ON "conversations" ("type", "supportStatus")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_conversations_shop" ON "conversations" ("shopId", "lastMessageAt")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_conversations_requester" ON "conversations" ("requesterId", "lastMessageAt")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_conversations_shop_product" ON "conversations" ("requesterId", "shopId", "productId")
            WHERE "type" = 'shop'
                AND "productId" IS NOT NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "messages" (
                "id" SERIAL NOT NULL,
                "conversationId" integer NOT NULL,
                "senderId" integer NOT NULL,
                "fromRequester" boolean NOT NULL,
                "body" text NOT NULL,
                "readAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_messages_body" CHECK (
                    char_length("body") BETWEEN 1 AND 2000
                ),
                CONSTRAINT "PK_18325f38ae6de43878487eff986" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_messages_conversation" ON "messages" ("conversationId", "id")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."product_comments_status_enum" AS ENUM('visible', 'hidden')
        `);
    await queryRunner.query(`
            CREATE TABLE "product_comments" (
                "id" SERIAL NOT NULL,
                "productId" integer NOT NULL,
                "authorId" integer NOT NULL,
                "parentId" integer,
                "body" text NOT NULL,
                "status" "public"."product_comments_status_enum" NOT NULL DEFAULT 'visible',
                "editedAt" TIMESTAMP,
                "deletedAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_product_comments_body" CHECK (
                    char_length("body") BETWEEN 1 AND 2000
                ),
                CONSTRAINT "PK_89c843deed630c2b3d226d04a1b" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_product_comments_author" ON "product_comments" ("authorId")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_product_comments_parent" ON "product_comments" ("parentId")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_product_comments_thread" ON "product_comments" ("productId", "parentId", "createdAt")
        `);
    await queryRunner.query(`
            CREATE TABLE "notifications" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "type" character varying(40) NOT NULL,
                "title" character varying(160) NOT NULL,
                "body" character varying(500) NOT NULL,
                "link" character varying(255),
                "data" jsonb,
                "readAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_6a72c3c0f683f6462415e653c3a" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_notifications_user_read" ON "notifications" ("userId", "readAt")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_notifications_user_created" ON "notifications" ("userId", "createdAt")
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD "commentId" integer
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_reports_comment" ON "reports" ("commentId")
        `);
    await queryRunner.query(`
            ALTER TABLE "ai_requests"
            ADD CONSTRAINT "FK_85f5e90fe320c21a4d74ee29f08" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "assistant_conversations"
            ADD CONSTRAINT "FK_f28c4d8ed8fcbee957fed4a6191" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "assistant_messages"
            ADD CONSTRAINT "FK_8e9c052ae338e02911581179386" FOREIGN KEY ("conversationId") REFERENCES "assistant_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations"
            ADD CONSTRAINT "FK_bfb25d7b7851461e61992435b7d" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations"
            ADD CONSTRAINT "FK_de1572a6f7605ea6150d95b4c85" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations"
            ADD CONSTRAINT "FK_1fbaa33ad249de15b683ffcb110" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations"
            ADD CONSTRAINT "FK_1fc3133b966bb83dc957188b712" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations"
            ADD CONSTRAINT "FK_355b7679501547ab24cb54c1a4c" FOREIGN KEY ("assignedAdminId") REFERENCES "users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "messages"
            ADD CONSTRAINT "FK_e5663ce0c730b2de83445e2fd19" FOREIGN KEY ("conversationId") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "messages"
            ADD CONSTRAINT "FK_2db9cf2b3ca111742793f6c37ce" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_comments"
            ADD CONSTRAINT "FK_d006299400ef25c37fb0cc6c260" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_comments"
            ADD CONSTRAINT "FK_8a59c70b24f6b5350ae41e745bd" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_comments"
            ADD CONSTRAINT "FK_0da21099dd984245a245092699d" FOREIGN KEY ("parentId") REFERENCES "product_comments"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "notifications"
            ADD CONSTRAINT "FK_692a909ee0fa9383e7859f9b406" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD CONSTRAINT "FK_1a7a328279e62111bebddfc2649" FOREIGN KEY ("commentId") REFERENCES "product_comments"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "reports" DROP CONSTRAINT "FK_1a7a328279e62111bebddfc2649"
        `);
    await queryRunner.query(`
            ALTER TABLE "notifications" DROP CONSTRAINT "FK_692a909ee0fa9383e7859f9b406"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_comments" DROP CONSTRAINT "FK_0da21099dd984245a245092699d"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_comments" DROP CONSTRAINT "FK_8a59c70b24f6b5350ae41e745bd"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_comments" DROP CONSTRAINT "FK_d006299400ef25c37fb0cc6c260"
        `);
    await queryRunner.query(`
            ALTER TABLE "messages" DROP CONSTRAINT "FK_2db9cf2b3ca111742793f6c37ce"
        `);
    await queryRunner.query(`
            ALTER TABLE "messages" DROP CONSTRAINT "FK_e5663ce0c730b2de83445e2fd19"
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations" DROP CONSTRAINT "FK_355b7679501547ab24cb54c1a4c"
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations" DROP CONSTRAINT "FK_1fc3133b966bb83dc957188b712"
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations" DROP CONSTRAINT "FK_1fbaa33ad249de15b683ffcb110"
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations" DROP CONSTRAINT "FK_de1572a6f7605ea6150d95b4c85"
        `);
    await queryRunner.query(`
            ALTER TABLE "conversations" DROP CONSTRAINT "FK_bfb25d7b7851461e61992435b7d"
        `);
    await queryRunner.query(`
            ALTER TABLE "assistant_messages" DROP CONSTRAINT "FK_8e9c052ae338e02911581179386"
        `);
    await queryRunner.query(`
            ALTER TABLE "assistant_conversations" DROP CONSTRAINT "FK_f28c4d8ed8fcbee957fed4a6191"
        `);
    await queryRunner.query(`
            ALTER TABLE "ai_requests" DROP CONSTRAINT "FK_85f5e90fe320c21a4d74ee29f08"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_reports_comment"
        `);
    await queryRunner.query(`
            ALTER TABLE "reports" DROP COLUMN "commentId"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_notifications_user_created"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_notifications_user_read"
        `);
    await queryRunner.query(`
            DROP TABLE "notifications"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_product_comments_thread"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_product_comments_parent"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_product_comments_author"
        `);
    await queryRunner.query(`
            DROP TABLE "product_comments"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."product_comments_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_messages_conversation"
        `);
    await queryRunner.query(`
            DROP TABLE "messages"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_conversations_shop_product"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_conversations_requester"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_conversations_shop"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_conversations_support"
        `);
    await queryRunner.query(`
            DROP TABLE "conversations"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."conversations_supportstatus_enum"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."conversations_type_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_assistant_messages_conversation"
        `);
    await queryRunner.query(`
            DROP TABLE "assistant_messages"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_assistant_conversations_user"
        `);
    await queryRunner.query(`
            DROP TABLE "assistant_conversations"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_ai_requests_user_created"
        `);
    await queryRunner.query(`
            DROP TABLE "ai_requests"
        `);
  }
}
