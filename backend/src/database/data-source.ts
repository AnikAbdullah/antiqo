import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';

const ext = __filename.endsWith('.ts') ? 'ts' : 'js';

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [`${__dirname}/../**/*.entity.${ext}`],
  migrations: [`${__dirname}/migrations/*.${ext}`],
  synchronize: false,
});
