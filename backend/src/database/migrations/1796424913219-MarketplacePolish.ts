import { MigrationInterface, QueryRunner } from 'typeorm';

// Phase 4: richer products with ordered photos, full-text and fuzzy search,
// nested categories with slugs, stored shop ratings, and report outcomes.
export class MarketplacePolish1796424913219 implements MigrationInterface {
  name = 'MarketplacePolish1796424913219';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "product_images" DROP CONSTRAINT "FK_b367708bf720c8dd62fc6833161"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_product_images_product"
        `);
    await queryRunner.query(`
            ALTER TABLE "categories"
            ADD "slug" character varying(80)
        `);
    // Slugs for existing categories: the name in kebab case, with the id
    // added when two names give the same slug.
    await queryRunner.query(`
            UPDATE "categories"
            SET "slug" = NULLIF(
                    TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE("name", '[^a-zA-Z0-9]+', '-', 'g'))),
                    ''
                )
        `);
    await queryRunner.query(`
            UPDATE "categories" c
            SET "slug" = LEFT(COALESCE(c."slug", 'category'), 70) || '-' || c."id"
            WHERE c."slug" IS NULL
                OR EXISTS (
                    SELECT 1 FROM "categories" d
                    WHERE d."slug" = c."slug" AND d."id" < c."id"
                )
        `);
    await queryRunner.query(`
            ALTER TABLE "categories"
            ALTER COLUMN "slug" SET NOT NULL
        `);
    await queryRunner.query(`
            ALTER TABLE "categories"
            ADD CONSTRAINT "UQ_420d9f679d41281f282f5bc7d09" UNIQUE ("slug")
        `);
    await queryRunner.query(`
            ALTER TABLE "categories"
            ADD "parentId" integer
        `);
    await queryRunner.query(`
            ALTER TABLE "shops"
            ADD "ratingAverage" numeric(2, 1)
        `);
    await queryRunner.query(`
            ALTER TABLE "shops"
            ADD "ratingCount" integer NOT NULL DEFAULT '0'
        `);
    await queryRunner.query(`
            UPDATE "shops" s
            SET "ratingAverage" = r."average",
                "ratingCount" = r."count"
            FROM (
                SELECT "shopId", ROUND(AVG("rating")::numeric, 1) AS "average", COUNT(*) AS "count"
                FROM "reviews"
                WHERE "visible" = true
                GROUP BY "shopId"
            ) r
            WHERE r."shopId" = s."id"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images"
            ADD "position" integer NOT NULL DEFAULT '0'
        `);
    // Existing photos keep their upload order; the first becomes primary.
    await queryRunner.query(`
            UPDATE "product_images" i
            SET "position" = o."position"
            FROM (
                SELECT "id", ROW_NUMBER() OVER (PARTITION BY "productId" ORDER BY "id") - 1 AS "position"
                FROM "product_images"
            ) o
            WHERE o."id" = i."id"
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD "description" text
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD "era" character varying(60)
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD "year" integer
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD "materials" text array NOT NULL DEFAULT '{}'
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD "dimensions" character varying(120)
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD "authenticity" text
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD "searchVector" tsvector
        `);
    // The search document: title first, then description, then era and
    // materials. A trigger keeps it current because array_to_string is
    // not immutable, so a generated column cannot be used.
    await queryRunner.query(`
            CREATE FUNCTION "products_search_vector_update"() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                NEW."searchVector" :=
                    setweight(to_tsvector('english', COALESCE(NEW."title", '')), 'A')
                    || setweight(to_tsvector('english', COALESCE(NEW."description", '')), 'B')
                    || setweight(to_tsvector('english',
                        COALESCE(NEW."era", '') || ' ' || array_to_string(NEW."materials", ' ')), 'C');
                RETURN NEW;
            END
            $$
        `);
    await queryRunner.query(`
            CREATE TRIGGER "TRG_products_search_vector"
            BEFORE INSERT OR UPDATE OF "title", "description", "era", "materials" ON "products"
            FOR EACH ROW EXECUTE FUNCTION "products_search_vector_update"()
        `);
    await queryRunner.query(`
            UPDATE "products" SET "title" = "title"
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_products_search" ON "products" USING GIN ("searchVector")
        `);
    await queryRunner.query(`
            CREATE EXTENSION IF NOT EXISTS "pg_trgm"
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_products_title_trgm" ON "products" USING GIN ("title" gin_trgm_ops)
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."reports_outcome_enum" AS ENUM('dismissed', 'content_hidden', 'user_suspended')
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD "outcome" "public"."reports_outcome_enum"
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD "resolutionNote" text
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD "resolvedById" integer
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD "resolvedAt" TIMESTAMP
        `);
    // Before reports are limited to one open report per person and item,
    // close older duplicates as dismissed.
    await queryRunner.query(`
            UPDATE "reports" r
            SET "status" = 'resolved',
                "outcome" = 'dismissed',
                "resolutionNote" = 'Duplicate of a newer report.',
                "resolvedAt" = now()
            WHERE r."status" = 'open'
                AND EXISTS (
                    SELECT 1 FROM "reports" d
                    WHERE d."status" = 'open'
                        AND d."reporterId" = r."reporterId"
                        AND d."productId" = r."productId"
                        AND d."commentId" IS NOT DISTINCT FROM r."commentId"
                        AND d."id" > r."id"
                )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_categories_parent" ON "categories" ("parentId")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_shops_approval" ON "shops" ("approvalStatus")
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_product_images_product" ON "product_images" ("productId", "position")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_reports_open_comment" ON "reports" ("reporterId", "commentId")
            WHERE "commentId" IS NOT NULL
                AND "status" = 'open'
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "UQ_reports_open_product" ON "reports" ("reporterId", "productId")
            WHERE "commentId" IS NULL
                AND "status" = 'open'
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD CONSTRAINT "CHK_products_year" CHECK (
                    "year" BETWEEN 1000 AND 2100
                )
        `);
    await queryRunner.query(`
            ALTER TABLE "categories"
            ADD CONSTRAINT "FK_9a6f051e66982b5f0318981bcaa" FOREIGN KEY ("parentId") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images"
            ADD CONSTRAINT "FK_b367708bf720c8dd62fc6833161" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "reports"
            ADD CONSTRAINT "FK_96c48f2061ac14169c54a3f2d0e" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "reports" DROP CONSTRAINT "FK_96c48f2061ac14169c54a3f2d0e"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images" DROP CONSTRAINT "FK_b367708bf720c8dd62fc6833161"
        `);
    await queryRunner.query(`
            ALTER TABLE "categories" DROP CONSTRAINT "FK_9a6f051e66982b5f0318981bcaa"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP CONSTRAINT "CHK_products_year"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_reports_open_product"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."UQ_reports_open_comment"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_product_images_product"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_shops_approval"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_categories_parent"
        `);
    await queryRunner.query(`
            ALTER TABLE "reports" DROP COLUMN "resolvedAt"
        `);
    await queryRunner.query(`
            ALTER TABLE "reports" DROP COLUMN "resolvedById"
        `);
    await queryRunner.query(`
            ALTER TABLE "reports" DROP COLUMN "resolutionNote"
        `);
    await queryRunner.query(`
            ALTER TABLE "reports" DROP COLUMN "outcome"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."reports_outcome_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_products_title_trgm"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_products_search"
        `);
    await queryRunner.query(`
            DROP TRIGGER "TRG_products_search_vector" ON "products"
        `);
    await queryRunner.query(`
            DROP FUNCTION "products_search_vector_update"()
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP COLUMN "searchVector"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP COLUMN "authenticity"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP COLUMN "dimensions"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP COLUMN "materials"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP COLUMN "year"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP COLUMN "era"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP COLUMN "description"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images" DROP COLUMN "position"
        `);
    await queryRunner.query(`
            ALTER TABLE "shops" DROP COLUMN "ratingCount"
        `);
    await queryRunner.query(`
            ALTER TABLE "shops" DROP COLUMN "ratingAverage"
        `);
    await queryRunner.query(`
            ALTER TABLE "categories" DROP COLUMN "parentId"
        `);
    await queryRunner.query(`
            ALTER TABLE "categories" DROP CONSTRAINT "UQ_420d9f679d41281f282f5bc7d09"
        `);
    await queryRunner.query(`
            ALTER TABLE "categories" DROP COLUMN "slug"
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_product_images_product" ON "product_images" USING btree ("productId")
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images"
            ADD CONSTRAINT "FK_b367708bf720c8dd62fc6833161" FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
  }
}
