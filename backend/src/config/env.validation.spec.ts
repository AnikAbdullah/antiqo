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

  it('wants a social client id and secret, and the Cloudinary keys, together', () => {
    expect(() =>
      validateEnv({
        ...base,
        GOOGLE_CLIENT_ID: 'id',
        GOOGLE_CLIENT_SECRET: 'secret',
        CLOUDINARY_CLOUD_NAME: 'demo',
        CLOUDINARY_API_KEY: 'key',
        CLOUDINARY_API_SECRET: 'secret',
      }),
    ).not.toThrow();
    expect(() => validateEnv({ ...base, GITHUB_CLIENT_ID: 'id' })).toThrow(
      /GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET must be set together/,
    );
    expect(() =>
      validateEnv({ ...base, CLOUDINARY_CLOUD_NAME: 'demo' }),
    ).toThrow(/CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY/);
    expect(() =>
      validateEnv({ ...base, OAUTH_REDIRECT_URL: 'example.com/done' }),
    ).toThrow(/OAUTH_REDIRECT_URL/);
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
