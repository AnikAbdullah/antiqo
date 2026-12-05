export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

// `nextBefore` is the cursor for the next (older) page, or null at the end.
export interface CursorPage<T> {
  items: T[];
  nextBefore: number | null;
}

// Rows are fetched with one extra to tell whether an older page exists.
export function cursorPage<T extends { id: number }>(
  rows: T[],
  limit: number,
): { rows: T[]; nextBefore: number | null } {
  const page = rows.slice(0, limit);
  return {
    rows: page,
    nextBefore: rows.length > limit ? page[page.length - 1].id : null,
  };
}
