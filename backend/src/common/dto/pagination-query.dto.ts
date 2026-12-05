import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export enum ListSort {
  NEWEST = 'newest',
  OLDEST = 'oldest',
}

// page, limit and sort for every page-numbered list. `sort` orders by the
// date the list is kept in (created, or last activity for conversations).
export class PaginationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @IsEnum(ListSort)
  sort?: ListSort;
}

export function pageWindow(
  query: PaginationQueryDto,
  defaultSort: ListSort = ListSort.NEWEST,
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 20;
  const sort = query.sort ?? defaultSort;
  return {
    page,
    limit,
    skip: (page - 1) * limit,
    order: sort === ListSort.OLDEST ? ('ASC' as const) : ('DESC' as const),
  };
}
