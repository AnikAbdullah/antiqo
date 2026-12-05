import 'reflect-metadata';
import { validateEnv } from './env.validation';

const base = {
  NODE_ENV: 'development',
  DATABASE_URL: 'postgres://user:pass@localhost:5432/antiqo',
  JWT_SECRET: 'a-dev-secret-of-20ch',
};

describe('validateEnv', () => {
  it('accepts a minimal development config', () => {
    expect(() => validateEnv(base)).not.toThrow();
  });

  it('rejects a missing JWT secret', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: undefined })).toThrow(
      /JWT_SECRET/,
    );
  });

  it('rejects a bad database url and expiry format', () => {
    expect(() =>
      validateEnv({ ...base, DATABASE_URL: 'mysql://x', JWT_EXPIRES_IN: '1y' }),
    ).toThrow(
      /DATABASE_URL[\s\S]*JWT_EXPIRES_IN|JWT_EXPIRES_IN[\s\S]*DATABASE_URL/,
    );
  });

  it('wants the Cloudinary keys together', () => {
    expect(() =>
      validateEnv({
        ...base,
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'key',
        CLOUDINARY_API_SECRET: 'secret',
      }),
    ).not.toThrow();
    expect(() =>
      validateEnv({ ...base, CLOUDINARY_CLOUD_NAME: 'demo' }),
    ).toThrow(/CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY/);
  });

  it('requires a 32+ character secret in production', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      /at least 32 characters in production/,
    );
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        JWT_SECRET: 'x'.repeat(40),
      }),
    ).not.toThrow();
  });
});
