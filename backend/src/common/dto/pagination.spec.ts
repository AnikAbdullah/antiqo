import 'reflect-metadata';
import { cursorPage } from '../interfaces/paginated-result.interface';
import { ListSort, pageWindow } from './pagination-query.dto';

describe('pageWindow', () => {
  it('defaults to page 1 of 20, newest first', () => {
    expect(pageWindow({})).toEqual({
      page: 1,
      limit: 20,
      skip: 0,
      order: 'DESC',
    });
  });

  it('skips earlier pages and honours sort', () => {
    expect(pageWindow({ page: 3, limit: 10, sort: ListSort.OLDEST })).toEqual({
      page: 3,
      limit: 10,
      skip: 20,
      order: 'ASC',
    });
  });

  it('lets a review queue default to oldest first', () => {
    expect(pageWindow({}, ListSort.OLDEST).order).toBe('ASC');
    expect(pageWindow({ sort: ListSort.NEWEST }, ListSort.OLDEST).order).toBe(
      'DESC',
    );
  });
});

describe('cursorPage', () => {
  const rows = (...ids: number[]) => ids.map((id) => ({ id }));

  it('points at the oldest row shown when there is more', () => {
    expect(cursorPage(rows(9, 8, 7, 6), 3)).toEqual({
      rows: rows(9, 8, 7),
      nextBefore: 7,
    });
  });

  it('ends the feed when the extra row is missing', () => {
    expect(cursorPage(rows(9, 8), 3)).toEqual({
      rows: rows(9, 8),
      nextBefore: null,
    });
  });
});
