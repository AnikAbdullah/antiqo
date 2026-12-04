import { MigrationInterface, QueryRunner } from 'typeorm';

export class ImageThumbnails1796408833320 implements MigrationInterface {
  name = 'ImageThumbnails1796408833320';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "product_images" ADD "thumbnailPath" character varying
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "product_images" DROP COLUMN "thumbnailPath"`,
    );
  }
}
