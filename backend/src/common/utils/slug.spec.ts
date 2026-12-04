import { slugify } from './slug';

describe('slugify', () => {
  it('makes URL-safe kebab case', () => {
    expect(slugify('Lamps & Lighting')).toBe('lamps-lighting');
    expect(slugify('  Art Déco / 1920s  ')).toBe('art-deco-1920s');
  });

  it('can come out empty, so callers need a fallback', () => {
    expect(slugify('***')).toBe('');
  });

  it('cuts long names without a trailing dash', () => {
    expect(slugify('a'.repeat(9) + ' b', 10)).toBe('aaaaaaaaa');
  });
});
