import { MigrationInterface, QueryRunner } from 'typeorm';

export class AuditLogs1796408834320 implements MigrationInterface {
  name = 'AuditLogs1796408834320';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" SERIAL NOT NULL,
        "actorId" integer,
        "actorRole" character varying(20),
        "action" character varying(160) NOT NULL,
        "path" character varying(255) NOT NULL,
        "targetId" character varying(64),
        "statusCode" integer NOT NULL,
        "success" boolean NOT NULL,
        "changes" jsonb,
        "requestId" character varying(64),
        "ip" character varying(64),
        "userAgent" character varying(255),
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"),
        CONSTRAINT "FK_2dc33f7f3c22e2e7badafca1d12" FOREIGN KEY ("actorId")
          REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_audit_logs_created" ON "audit_logs" ("createdAt")
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_audit_logs_actor" ON "audit_logs" ("actorId")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "audit_logs"`);
  }
}
