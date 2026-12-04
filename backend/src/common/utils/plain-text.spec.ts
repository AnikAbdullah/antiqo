import { plainText } from './plain-text';

describe('plainText', () => {
  it('strips tags and stray angle brackets', () => {
    expect(plainText('<b>Hi</b> <script>alert(1)</script>there <')).toBe(
      'Hi alert(1)there',
    );
  });

  it('removes control characters and tidies blank lines', () => {
    expect(plainText(' a\u0000b \n\n\n\nc ')).toBe('ab\n\nc');
  });
});
