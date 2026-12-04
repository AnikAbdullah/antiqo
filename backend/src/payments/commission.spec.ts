import { splitEarnings } from './commission';

describe('splitEarnings', () => {
  it('takes a flat percentage of the items total', () => {
    expect(splitEarnings('1200.00', 10)).toEqual({
      commission: '120.00',
      sellerEarnings: '1080.00',
    });
  });

  it('rounds to the nearest paisa and never loses money', () => {
    const { commission, sellerEarnings } = splitEarnings('99.99', 10);
    expect(commission).toBe('10.00');
    expect(Number(commission) + Number(sellerEarnings)).toBeCloseTo(99.99, 2);
  });
});
