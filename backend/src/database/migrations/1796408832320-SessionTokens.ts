import { MigrationInterface, QueryRunner } from 'typeorm';

// Refresh tokens, token versions for instant sign-out, and reset/verification
// tokens stored only as sha256 hashes.
export class SessionTokens1796408832320 implements MigrationInterface {
  name = 'SessionTokens1796408832320';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Old reset/verification tokens were stored in plain text. They are
    // short-lived, so they are dropped rather than converted.
    await queryRunner.query(`DELETE FROM "password_reset_tokens"`);
    await queryRunner.query(`DELETE FROM "email_verification_tokens"`);
    await queryRunner.query(`
      ALTER TABLE "password_reset_tokens"
        DROP CONSTRAINT "UQ_ab673f0e63eac966762155508ee",
        DROP COLUMN "token",
        ADD "tokenHash" character(64) NOT NULL,
        ADD CONSTRAINT "UQ_password_reset_tokens_hash" UNIQUE ("tokenHash")
    `);
    await queryRunner.query(`
      ALTER TABLE "email_verification_tokens"
        DROP CONSTRAINT "UQ_3d1613f95c6a564a3b588d161ae",
        DROP COLUMN "token",
        ADD "tokenHash" character(64) NOT NULL,
        ADD CONSTRAINT "UQ_email_verification_tokens_hash" UNIQUE ("tokenHash")
    `);

    await queryRunner.query(`
      ALTER TABLE "users" ADD "tokenVersion" integer NOT NULL DEFAULT '0'
    `);

    await queryRunner.query(`
      CREATE TABLE "refresh_tokens" (
        "id" SERIAL NOT NULL,
        "userId" integer NOT NULL,
        "familyId" uuid NOT NULL,
        "tokenHash" character(64) NOT NULL,
        "expiresAt" TIMESTAMP NOT NULL,
        "revokedAt" TIMESTAMP,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "UQ_refresh_tokens_hash" UNIQUE ("tokenHash"),
        CONSTRAINT "PK_7d8bee0204106019488c4c50ffa" PRIMARY KEY ("id"),
        CONSTRAINT "FK_610102b60fea1455310ccd299de" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_refresh_tokens_family" ON "refresh_tokens" ("familyId")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_refresh_tokens_user" ON "refresh_tokens" ("userId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "refresh_tokens"`);
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "tokenVersion"`);

    await queryRunner.query(`DELETE FROM "email_verification_tokens"`);
    await queryRunner.query(`DELETE FROM "password_reset_tokens"`);
    await queryRunner.query(`
      ALTER TABLE "email_verification_tokens"
        DROP CONSTRAINT "UQ_email_verification_tokens_hash",
        DROP COLUMN "tokenHash",
        ADD "token" character varying NOT NULL,
        ADD CONSTRAINT "UQ_3d1613f95c6a564a3b588d161ae" UNIQUE ("token")
    `);
    await queryRunner.query(`
      ALTER TABLE "password_reset_tokens"
        DROP CONSTRAINT "UQ_password_reset_tokens_hash",
        DROP COLUMN "tokenHash",
        ADD "token" character varying NOT NULL,
        ADD CONSTRAINT "UQ_ab673f0e63eac966762155508ee" UNIQUE ("token")
    `);
  }
}
