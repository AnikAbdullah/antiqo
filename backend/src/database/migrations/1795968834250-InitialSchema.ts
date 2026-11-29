import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1795968834250 implements MigrationInterface {
  name = 'InitialSchema1795968834250';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TYPE "public"."users_role_enum" AS ENUM('buyer', 'seller', 'admin')
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."users_status_enum" AS ENUM('active', 'suspended')
        `);
    await queryRunner.query(`
            CREATE TABLE "users" (
                "id" SERIAL NOT NULL,
                "name" character varying NOT NULL,
                "email" character varying NOT NULL,
                "passwordHash" character varying NOT NULL,
                "role" "public"."users_role_enum" NOT NULL DEFAULT 'buyer',
                "status" "public"."users_status_enum" NOT NULL DEFAULT 'active',
                "emailVerified" boolean NOT NULL DEFAULT false,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email"),
                CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "addresses" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "recipientName" character varying NOT NULL,
                "phone" character varying NOT NULL,
                "line1" character varying NOT NULL,
                "line2" character varying,
                "city" character varying NOT NULL,
                "postalCode" character varying NOT NULL,
                "isDefault" boolean NOT NULL DEFAULT false,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_745d8f43d3af10ab8247465e450" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_addresses_user" ON "addresses" ("userId")
        `);
    await queryRunner.query(`
            CREATE TABLE "password_reset_tokens" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "token" character varying NOT NULL,
                "expiresAt" TIMESTAMP NOT NULL,
                "usedAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_ab673f0e63eac966762155508ee" UNIQUE ("token"),
                CONSTRAINT "PK_d16bebd73e844c48bca50ff8d3d" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_password_reset_tokens_user" ON "password_reset_tokens" ("userId")
        `);
    await queryRunner.query(`
            CREATE TABLE "categories" (
                "id" SERIAL NOT NULL,
                "name" character varying NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_8b0be371d28245da6e4f4b61878" UNIQUE ("name"),
                CONSTRAINT "PK_24dbc6126a28ff948da33e97d3b" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."shops_approvalstatus_enum" AS ENUM('pending', 'approved', 'rejected')
        `);
    await queryRunner.query(`
            CREATE TABLE "shops" (
                "id" SERIAL NOT NULL,
                "sellerId" integer NOT NULL,
                "name" character varying NOT NULL,
                "description" text,
                "approvalStatus" "public"."shops_approvalstatus_enum" NOT NULL DEFAULT 'pending',
                "rejectionReason" character varying(500),
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_shops_seller" UNIQUE ("sellerId"),
                CONSTRAINT "PK_3c6aaa6607d287de99815e60b96" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."products_condition_enum" AS ENUM('new', 'like_new', 'good', 'fair', 'used')
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."products_status_enum" AS ENUM('active', 'hidden')
        `);
    await queryRunner.query(`
            CREATE TABLE "products" (
                "id" SERIAL NOT NULL,
                "shopId" integer NOT NULL,
                "categoryId" integer NOT NULL,
                "title" character varying NOT NULL,
                "price" numeric(10, 2) NOT NULL,
                "stock" integer NOT NULL DEFAULT '0',
                "condition" "public"."products_condition_enum" NOT NULL,
                "status" "public"."products_status_enum" NOT NULL DEFAULT 'active',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_products_price" CHECK ("price" >= 0),
                CONSTRAINT "CHK_products_stock" CHECK ("stock" >= 0),
                CONSTRAINT "PK_0806c755e0aca124e67c0cf6d7d" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_products_status_created" ON "products" ("status", "createdAt")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_products_category" ON "products" ("categoryId")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_products_shop" ON "products" ("shopId")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."offers_status_enum" AS ENUM(
                'pending',
                'accepted',
                'rejected',
                'expired',
                'used'
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "offers" (
                "id" SERIAL NOT NULL,
                "buyerId" integer NOT NULL,
                "productId" integer NOT NULL,
                "quantity" integer NOT NULL DEFAULT '1',
                "price" numeric(10, 2) NOT NULL,
                "status" "public"."offers_status_enum" NOT NULL DEFAULT 'pending',
                "expiresAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_offers_price" CHECK ("price" > 0),
                CONSTRAINT "CHK_offers_quantity" CHECK ("quantity" > 0),
                CONSTRAINT "PK_4c88e956195bba85977da21b8f4" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_offers_product_status" ON "offers" ("productId", "status")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_offers_buyer_status" ON "offers" ("buyerId", "status")
        `);
    await queryRunner.query(`
            CREATE TABLE "cart_items" (
                "id" SERIAL NOT NULL,
                "buyerId" integer NOT NULL,
                "productId" integer NOT NULL,
                "quantity" integer NOT NULL DEFAULT '1',
                "offerId" integer,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_cart_items_buyer_product" UNIQUE ("buyerId", "productId"),
                CONSTRAINT "CHK_cart_items_quantity" CHECK ("quantity" > 0),
                CONSTRAINT "PK_6fccf5ec03c172d27a28a82928b" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_cart_items_product" ON "cart_items" ("productId")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."orders_status_enum" AS ENUM(
                'pending',
                'confirmed',
                'shipped',
                'delivered',
                'cancelled'
            )
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."orders_paymentstatus_enum" AS ENUM('cod_pending', 'cod_collected', 'refunded')
        `);
    await queryRunner.query(`
            CREATE TABLE "orders" (
                "id" SERIAL NOT NULL,
                "buyerId" integer NOT NULL,
                "shopId" integer NOT NULL,
                "status" "public"."orders_status_enum" NOT NULL DEFAULT 'pending',
                "itemsTotal" numeric(10, 2) NOT NULL DEFAULT '0',
                "deliveryFee" numeric(10, 2) NOT NULL DEFAULT '0',
                "total" numeric(10, 2) NOT NULL,
                "paymentStatus" "public"."orders_paymentstatus_enum" NOT NULL DEFAULT 'cod_pending',
                "deliveredAt" TIMESTAMP,
                "cancelledAt" TIMESTAMP,
                "cancelledBy" character varying(10),
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "shipRecipientname" character varying(80),
                "shipPhone" character varying(20),
                "shipLine1" character varying(120),
                "shipLine2" character varying(120),
                "shipCity" character varying(60),
                "shipPostalcode" character varying(12),
                CONSTRAINT "CHK_orders_total" CHECK ("total" >= 0),
                CONSTRAINT "PK_710e2d4957aa5878dfe94e4ac2f" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_orders_shop_status" ON "orders" ("shopId", "status")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_orders_buyer_created" ON "orders" ("buyerId", "createdAt")
        `);
    await queryRunner.query(`
            CREATE TABLE "order_items" (
                "id" SERIAL NOT NULL,
                "orderId" integer NOT NULL,
                "productId" integer NOT NULL,
                "productTitle" character varying(120),
                "quantity" integer NOT NULL,
                "unitPrice" numeric(10, 2) NOT NULL,
                "offerId" integer,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "CHK_order_items_quantity" CHECK ("quantity" > 0),
                CONSTRAINT "PK_005269d8574e6fac0493715c308" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_order_items_product" ON "order_items" ("productId")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_order_items_order" ON "order_items" ("orderId")
        `);
    await queryRunner.query(`
            CREATE TABLE "product_images" (
                "id" SERIAL NOT NULL,
                "productId" integer NOT NULL,
                "path" character varying NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_1974264ea7265989af8392f63a1" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_product_images_product" ON "product_images" ("productId")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."reports_status_enum" AS ENUM('open', 'resolved')
        `);
    await queryRunner.query(`
            CREATE TABLE "reports" (
                "id" SERIAL NOT NULL,
                "reporterId" integer NOT NULL,
                "productId" integer NOT NULL,
                "reason" text NOT NULL,
                "status" "public"."reports_status_enum" NOT NULL DEFAULT 'open',
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_d9013193989303580053c0b5ef6" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_reports_status" ON "reports" ("status")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_reports_reporter" ON "reports" ("reporterId")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_reports_product" ON "reports" ("productId")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."returns_status_enum" AS ENUM('requested', 'inspected', 'refunded', 'rejected')
        `);
    await queryRunner.query(`
            CREATE TABLE "returns" (
                "id" SERIAL NOT NULL,
                "orderId" integer NOT NULL,
                "status" "public"."returns_status_enum" NOT NULL DEFAULT 'requested',
                "reason" text,
                "resaleFit" boolean,
                "refundAmount" numeric(10, 2),
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_returns_order" UNIQUE ("orderId"),
                CONSTRAINT "CHK_returns_refund" CHECK (
                    "refundAmount" IS NULL
                    OR "refundAmount" >= 0
                ),
                CONSTRAINT "PK_27a2f1895a71519ebfec7850361" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "reviews" (
                "id" SERIAL NOT NULL,
                "buyerId" integer NOT NULL,
                "shopId" integer NOT NULL,
                "orderId" integer,
                "rating" integer NOT NULL,
                "body" text NOT NULL,
                "visible" boolean NOT NULL DEFAULT true,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_53a68dc905777554b7f702791fa" UNIQUE ("orderId"),
                CONSTRAINT "CHK_reviews_rating" CHECK (
                    "rating" BETWEEN 1 AND 5
                ),
                CONSTRAINT "PK_231ae565c273ee700b283f15c1d" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_reviews_buyer" ON "reviews" ("buyerId")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_reviews_shop_visible" ON "reviews" ("shopId", "visible")
        `);
    await queryRunner.query(`
            CREATE TABLE "settings" (
                "key" character varying NOT NULL,
                "value" character varying NOT NULL,
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_c8639b7626fa94ba8265628f214" PRIMARY KEY ("key")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "email_verification_tokens" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "token" character varying NOT NULL,
                "expiresAt" TIMESTAMP NOT NULL,
                "usedAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_3d1613f95c6a564a3b588d161ae" UNIQUE ("token"),
                CONSTRAINT "PK_417a095bbed21c2369a6a01ab9a" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_email_verification_tokens_user" ON "email_verification_tokens" ("userId")
        `);
    await queryRunner.query(`
            CREATE TABLE "wishlists" (
                "userId" integer NOT NULL,
                "productId" integer NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "PK_5629f2896ea05ee200f7a96af40" PRIMARY KEY ("userId", "productId")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_wishlists_product" ON "wishlists" ("productId")
        `);
    await queryRunner.query(`
            ALTER TABLE "addresses"
            ADD CONSTRAINT "FK_95c93a584de49f0b0e13f753630" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "password_reset_tokens"
            ADD CONSTRAINT "FK_d6a19d4b4f6c62dcd29daa497e2" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "shops"
            ADD CONSTRAINT "FK_94194bc87b70e0b20bf4d1709cf" FOREIGN KEY ("sellerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD CONSTRAINT "FK_51a281693ebef6fa8729de39381" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD CONSTRAINT "FK_ff56834e735fa78a15d0cf21926" FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "offers"
            ADD CONSTRAINT "FK_31bca9f7753201479da158d51a3" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "offers"
            ADD CONSTRAINT "FK_54bcb6bc59c301d3d43146df19f" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items"
            ADD CONSTRAINT "FK_f2816da834205838e684350b6ef" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items"
            ADD CONSTRAINT "FK_72679d98b31c737937b8932ebe6" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items"
            ADD CONSTRAINT "FK_3e6f17255dfb30fa41cfd9f0e2f" FOREIGN KEY ("offerId") REFERENCES "offers"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "FK_9877ffd9a491c3e82f5b32d4f4d" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "FK_7fc658e494680d44c3cc59b31b4" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items"
            ADD CONSTRAINT "FK_f1d359a55923bb45b057fbdab0d" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items"
            ADD CONSTRAINT "FK_cdb99c05982d5191ac8465ac010" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images"
            ADD CONSTRAINT "FK_b367708bf720c8dd62fc6833161" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD CONSTRAINT "FK_4353be8309ce86650def2f8572d" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD CONSTRAINT "FK_3acdb4c6389dc0a795ebcb38b50" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "returns"
            ADD CONSTRAINT "FK_b3851bc6d0e2a7ddc7412806a0f" FOREIGN KEY ("orderId") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "reviews"
            ADD CONSTRAINT "FK_faa909db72029375b93992b03ab" FOREIGN KEY ("buyerId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "reviews"
            ADD CONSTRAINT "FK_8a03915becde062dcf240a0ead4" FOREIGN KEY ("shopId") REFERENCES "shops"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "email_verification_tokens"
            ADD CONSTRAINT "FK_10f285d038feb767bf7c2da14b3" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "wishlists"
            ADD CONSTRAINT "FK_4f3c30555daa6ab0b70a1db772c" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "wishlists"
            ADD CONSTRAINT "FK_063c6f46d6cbebf35f3a5ec3d4e" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "wishlists" DROP CONSTRAINT "FK_063c6f46d6cbebf35f3a5ec3d4e"
        `);
    await queryRunner.query(`
            ALTER TABLE "wishlists" DROP CONSTRAINT "FK_4f3c30555daa6ab0b70a1db772c"
        `);
    await queryRunner.query(`
            ALTER TABLE "email_verification_tokens" DROP CONSTRAINT "FK_10f285d038feb767bf7c2da14b3"
        `);
    await queryRunner.query(`
            ALTER TABLE "reviews" DROP CONSTRAINT "FK_8a03915becde062dcf240a0ead4"
        `);
    await queryRunner.query(`
            ALTER TABLE "reviews" DROP CONSTRAINT "FK_faa909db72029375b93992b03ab"
        `);
    await queryRunner.query(`
            ALTER TABLE "returns" DROP CONSTRAINT "FK_b3851bc6d0e2a7ddc7412806a0f"
        `);
    await queryRunner.query(`
            ALTER TABLE "reports" DROP CONSTRAINT "FK_3acdb4c6389dc0a795ebcb38b50"
        `);
    await queryRunner.query(`
            ALTER TABLE "reports" DROP CONSTRAINT "FK_4353be8309ce86650def2f8572d"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images" DROP CONSTRAINT "FK_b367708bf720c8dd62fc6833161"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items" DROP CONSTRAINT "FK_cdb99c05982d5191ac8465ac010"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items" DROP CONSTRAINT "FK_f1d359a55923bb45b057fbdab0d"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "FK_7fc658e494680d44c3cc59b31b4"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "FK_9877ffd9a491c3e82f5b32d4f4d"
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items" DROP CONSTRAINT "FK_3e6f17255dfb30fa41cfd9f0e2f"
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items" DROP CONSTRAINT "FK_72679d98b31c737937b8932ebe6"
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items" DROP CONSTRAINT "FK_f2816da834205838e684350b6ef"
        `);
    await queryRunner.query(`
            ALTER TABLE "offers" DROP CONSTRAINT "FK_54bcb6bc59c301d3d43146df19f"
        `);
    await queryRunner.query(`
            ALTER TABLE "offers" DROP CONSTRAINT "FK_31bca9f7753201479da158d51a3"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP CONSTRAINT "FK_ff56834e735fa78a15d0cf21926"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP CONSTRAINT "FK_51a281693ebef6fa8729de39381"
        `);
    await queryRunner.query(`
            ALTER TABLE "shops" DROP CONSTRAINT "FK_94194bc87b70e0b20bf4d1709cf"
        `);
    await queryRunner.query(`
            ALTER TABLE "password_reset_tokens" DROP CONSTRAINT "FK_d6a19d4b4f6c62dcd29daa497e2"
        `);
    await queryRunner.query(`
            ALTER TABLE "addresses" DROP CONSTRAINT "FK_95c93a584de49f0b0e13f753630"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_wishlists_product"
        `);
    await queryRunner.query(`
            DROP TABLE "wishlists"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_email_verification_tokens_user"
        `);
    await queryRunner.query(`
            DROP TABLE "email_verification_tokens"
        `);
    await queryRunner.query(`
            DROP TABLE "settings"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_reviews_shop_visible"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_reviews_buyer"
        `);
    await queryRunner.query(`
            DROP TABLE "reviews"
        `);
    await queryRunner.query(`
            DROP TABLE "returns"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."returns_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_reports_product"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_reports_reporter"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_reports_status"
        `);
    await queryRunner.query(`
            DROP TABLE "reports"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."reports_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_product_images_product"
        `);
    await queryRunner.query(`
            DROP TABLE "product_images"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_order_items_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_order_items_product"
        `);
    await queryRunner.query(`
            DROP TABLE "order_items"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_orders_buyer_created"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_orders_shop_status"
        `);
    await queryRunner.query(`
            DROP TABLE "orders"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."orders_paymentstatus_enum"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."orders_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_cart_items_product"
        `);
    await queryRunner.query(`
            DROP TABLE "cart_items"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_offers_buyer_status"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_offers_product_status"
        `);
    await queryRunner.query(`
            DROP TABLE "offers"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."offers_status_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_products_shop"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_products_category"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_products_status_created"
        `);
    await queryRunner.query(`
            DROP TABLE "products"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."products_status_enum"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."products_condition_enum"
        `);
    await queryRunner.query(`
            DROP TABLE "shops"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."shops_approvalstatus_enum"
        `);
    await queryRunner.query(`
            DROP TABLE "categories"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_password_reset_tokens_user"
        `);
    await queryRunner.query(`
            DROP TABLE "password_reset_tokens"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_addresses_user"
        `);
    await queryRunner.query(`
            DROP TABLE "addresses"
        `);
    await queryRunner.query(`
            DROP TABLE "users"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."users_status_enum"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."users_role_enum"
        `);
  }
}
