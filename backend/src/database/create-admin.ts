import 'reflect-metadata';
import 'dotenv/config';
import * as argon2 from 'argon2';
import { createInterface } from 'readline/promises';
import { parseArgs } from 'util';
import { UserRole } from '../common/enums/user-role.enum';
import { UserStatus } from '../common/enums/user-status.enum';
import {
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_PATTERN,
} from '../common/validators/password-rules';
import { User } from '../users/entities/user.entity';
import dataSource from './data-source';

// Creates the first admin, or promotes an existing account to admin.
//   npm run create-admin -- --email you@example.com --name "Your Name"
// The password is read from ADMIN_PASSWORD or asked for on the terminal, so it
// never ends up in shell history.

async function askPassword(): Promise<string> {
  if (process.env.ADMIN_PASSWORD) {
    return process.env.ADMIN_PASSWORD;
  }
  if (!process.stdin.isTTY) {
    throw new Error('Set ADMIN_PASSWORD when not running in a terminal.');
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question('Password for the new admin: ');
  } finally {
    rl.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
    },
  });
  const email = values.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Pass a valid --email.');
  }

  await dataSource.initialize();
  try {
    await dataSource.runMigrations();
    const users = dataSource.getRepository(User);
    const existing = await users
      .createQueryBuilder('user')
      .where('LOWER(user.email) = :email', { email })
      .getOne();

    if (existing) {
      await users.update(
        { id: existing.id },
        {
          role: UserRole.ADMIN,
          status: UserStatus.ACTIVE,
          tokenVersion: existing.tokenVersion + 1,
        },
      );
      console.log(`Promoted ${email} to admin. They need to log in again.`);
      return;
    }

    const password = await askPassword();
    if (!STRONG_PASSWORD_PATTERN.test(password)) {
      throw new Error(STRONG_PASSWORD_MESSAGE);
    }
    await users.save(
      users.create({
        name: values.name?.trim() || 'Antiqo Admin',
        email,
        passwordHash: await argon2.hash(password),
        role: UserRole.ADMIN,
        emailVerified: true,
      }),
    );
    console.log(`Created admin ${email}.`);
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  console.error((error as Error).message);
  process.exit(1);
});
