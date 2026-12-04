import { fromPaisa, toPaisa } from './money.util';

describe('money util', () => {
  it('converts decimal strings to paisa exactly', () => {
    expect(toPaisa('4500.00')).toBe(450000);
    expect(toPaisa('12.5')).toBe(1250);
    expect(toPaisa('0.07')).toBe(7);
    expect(toPaisa('-5.05')).toBe(-505);
  });

  it('converts numbers with up to two decimals to paisa', () => {
    expect(toPaisa(60)).toBe(6000);
    expect(toPaisa(19.99)).toBe(1999);
  });

  it('avoids floating point drift when adding and multiplying', () => {
    expect(toPaisa('0.10') + toPaisa('0.20')).toBe(30);
    expect(fromPaisa(toPaisa(0.1) * 3)).toBe('0.30');
    expect(fromPaisa(toPaisa('1234.56') * 3)).toBe('3703.68');
  });

  it('formats paisa as a two-decimal string', () => {
    expect(fromPaisa(456000)).toBe('4560.00');
    expect(fromPaisa(5)).toBe('0.05');
    expect(fromPaisa(-505)).toBe('-5.05');
    expect(fromPaisa(0)).toBe('0.00');
  });
});
