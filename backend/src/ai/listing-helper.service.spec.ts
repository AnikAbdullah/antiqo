import { BadGatewayException } from '@nestjs/common';
import { Category } from '../categories/entities/category.entity';
import { checkDraft } from './listing-helper.service';

const categories = [
  { id: 1, name: 'Lighting' },
  { id: 2, name: 'Clocks' },
] as Category[];

describe('checkDraft', () => {
  it('cleans the model output and keeps only a known category', () => {
    const draft = checkDraft(
      {
        title: '<b>Brass table lamp</b>',
        description: 'A heavy brass lamp from the 1960s with a green shade.',
        tags: ['Brass', 'brass', 'lamp', 42],
        era: ' 1960s ',
        materials: ['Brass', 'glass', 'brass', 7],
        categoryId: 1,
      },
      categories,
    );
    expect(draft).toEqual({
      title: 'Brass table lamp',
      description: 'A heavy brass lamp from the 1960s with a green shade.',
      tags: ['brass', 'lamp'],
      era: '1960s',
      materials: ['brass', 'glass'],
      category: { id: 1, name: 'Lighting' },
    });
    expect(checkDraft({ ...draft, era: null }, categories).era).toBeNull();
    expect(
      checkDraft({ ...draft, categoryId: 99 }, categories).category,
    ).toBeNull();
    expect(
      checkDraft({ ...draft, categoryId: null }, categories).category,
    ).toBeNull();
  });

  it('rejects output that is not a usable draft', () => {
    expect(() => checkDraft('nope', categories)).toThrow(BadGatewayException);
    expect(() =>
      checkDraft({ title: 'x', description: 'short' }, categories),
    ).toThrow(BadGatewayException);
  });
});
