import { redact } from './audit.service';

describe('redact', () => {
  it('masks passwords and tokens at any depth', () => {
    expect(
      redact({
        email: 'a@b.test',
        password: 'Secret1!',
        nested: { refreshToken: 'abc', newPassword: 'x', name: 'Lamp' },
      }),
    ).toEqual({
      email: 'a@b.test',
      password: '[redacted]',
      nested: {
        refreshToken: '[redacted]',
        newPassword: '[redacted]',
        name: 'Lamp',
      },
    });
  });

  it('shortens very long strings', () => {
    const result = redact({ note: 'x'.repeat(600) }) as { note: string };
    expect(result.note.length).toBeLessThan(510);
  });
});
