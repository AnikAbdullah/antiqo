import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';

// Sign-in with Google or GitHub: the linked accounts (user_identities), the
// one-time codes the callback hands to the browser (login_codes), and an
// optional password for accounts made that way.
export class SocialSignIn1796494033977 implements MigrationInterface {
  name = 'SocialSignIn1796494033977';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "login_codes" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "codeHash" character(64) NOT NULL,
                "expiresAt" TIMESTAMP NOT NULL,
                "usedAt" TIMESTAMP,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_login_codes_hash" UNIQUE ("codeHash"),
                CONSTRAINT "PK_c6e5935d9a5af45bc8d83fd418f" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_login_codes_user" ON "login_codes" ("userId")
        `);
    await queryRunner.query(`
            CREATE TYPE "public"."user_identities_provider_enum" AS ENUM('google', 'github')
        `);
    await queryRunner.query(`
            CREATE TABLE "user_identities" (
                "id" SERIAL NOT NULL,
                "userId" integer NOT NULL,
                "provider" "public"."user_identities_provider_enum" NOT NULL,
                "providerUserId" character varying(255) NOT NULL,
                "email" character varying(255),
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                CONSTRAINT "UQ_user_identities_user_provider" UNIQUE ("userId", "provider"),
                CONSTRAINT "UQ_user_identities_provider_account" UNIQUE ("provider", "providerUserId"),
                CONSTRAINT "PK_e23bff04e9c3e7b785e442b262c" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "IDX_user_identities_user" ON "user_identities" ("userId")
        `);
    await queryRunner.query(`
            ALTER TABLE "users"
            ALTER COLUMN "passwordHash" DROP NOT NULL
        `);
    await queryRunner.query(`
            ALTER TABLE "login_codes"
            ADD CONSTRAINT "FK_5bcc529db4c8585a339b20248fb" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "user_identities"
            ADD CONSTRAINT "FK_084cef3785217102f222e90ea7c" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "user_identities" DROP CONSTRAINT "FK_084cef3785217102f222e90ea7c"
        `);
    await queryRunner.query(`
            ALTER TABLE "login_codes" DROP CONSTRAINT "FK_5bcc529db4c8585a339b20248fb"
        `);
    // Accounts made with Google or GitHub get a password nobody knows;
    // they can set one with "forgot password".
    await queryRunner.query(
      `UPDATE "users" SET "passwordHash" = $1 WHERE "passwordHash" IS NULL`,
      [await argon2.hash(randomBytes(32).toString('hex'))],
    );
    await queryRunner.query(`
            ALTER TABLE "users"
            ALTER COLUMN "passwordHash"
            SET NOT NULL
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_user_identities_user"
        `);
    await queryRunner.query(`
            DROP TABLE "user_identities"
        `);
    await queryRunner.query(`
            DROP TYPE "public"."user_identities_provider_enum"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."IDX_login_codes_user"
        `);
    await queryRunner.query(`
            DROP TABLE "login_codes"
        `);
  }
}
