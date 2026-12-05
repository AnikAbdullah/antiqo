import { REDACTED, redact, redactText } from './redact';

describe('redact', () => {
  it('hides secrets in query strings, headers and JWTs', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjd9.c2lnbmF0dXJl';
    expect(
      redactText(
        `GET /validator?val_id=V1&store_id=s1&store_passwd=hunter2 key=AIza123 token=abc`,
      ),
    ).toBe(
      `GET /validator?val_id=V1&store_id=s1&store_passwd=${REDACTED} key=${REDACTED} token=${REDACTED}`,
    );
    expect(redactText(`Authorization: Bearer ${jwt}`)).toBe(
      `Authorization: Bearer ${REDACTED}`,
    );
    expect(redactText(`got ${jwt} back`)).toBe(`got ${REDACTED} back`);
  });

  it('leaves ordinary text alone', () => {
    const line =
      'POST /v1/orders 201 14ms; monkey=3; Key (email)=(a@b.c) exists';
    expect(redactText(line)).toBe(line);
  });

  it('hides secret fields at any depth and keeps the rest', () => {
    expect(
      redact({
        email: 'ben@example.com',
        password: 'Password123!',
        nested: { refreshToken: 'r', apiKey: 'k', count: 2 },
        list: [{ store_passwd: 'x', amount: 10 }],
      }),
    ).toEqual({
      email: 'ben@example.com',
      password: REDACTED,
      nested: { refreshToken: REDACTED, apiKey: REDACTED, count: 2 },
      list: [{ store_passwd: REDACTED, amount: 10 }],
    });
  });

  it("logs an error's message and stack, not its other fields", () => {
    const error = Object.assign(new Error('duplicate key'), {
      query: 'INSERT INTO "user" ...',
      parameters: ['ben@example.com', '$argon2id$hash'],
    });
    expect(redact(error)).toEqual({
      name: 'Error',
      message: 'duplicate key',
      stack: error.stack,
    });
  });

  it('copes with cycles', () => {
    const loop: Record<string, unknown> = { name: 'a' };
    loop.self = loop;
    expect(redact(loop)).toEqual({ name: 'a', self: '[circular]' });
  });
});
