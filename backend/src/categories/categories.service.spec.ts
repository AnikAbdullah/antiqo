import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { Product } from '../products/entities/product.entity';
import { CategoriesService } from './categories.service';
import { Category } from './entities/category.entity';

type Row = Pick<Category, 'id' | 'name' | 'slug' | 'parentId'>;

// An in-memory stand-in for the two repositories the service uses.
function service(rows: Row[], productCounts: Record<number, number> = {}) {
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => {
      if (value && typeof value === 'object' && '_value' in value) {
        return row[key as keyof Row] !== value._value;
      }
      return row[key as keyof Row] === value;
    });
  const remove = jest.fn(() => Promise.resolve());
  const categories = {
    findOne: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(rows.find((r) => matches(r, where)) ?? null),
    exists: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(rows.some((r) => matches(r, where))),
    count: ({ where }: { where: Record<string, unknown> }) =>
      Promise.resolve(rows.filter((r) => matches(r, where)).length),
    create: (data: Partial<Row>) => data,
    save: jest.fn((data: Partial<Row>) => Promise.resolve({ id: 99, ...data })),
    remove,
  } as unknown as Repository<Category>;
  const products = {
    count: ({ where }: { where: { categoryId: number } }) =>
      Promise.resolve(productCounts[where.categoryId] ?? 0),
  } as unknown as Repository<Product>;
  return { svc: new CategoriesService(categories, products), remove };
}

const tree: Row[] = [
  { id: 1, name: 'Lighting', slug: 'lighting', parentId: null },
  { id: 2, name: 'Table Lamps', slug: 'table-lamps', parentId: 1 },
  { id: 3, name: 'Clocks', slug: 'clocks', parentId: null },
];

describe('CategoriesService', () => {
  it('makes the slug from the name and nests under a top-level parent', async () => {
    const { svc } = service(tree);
    await expect(
      svc.create({ name: 'Floor Lamps', parentId: 1 }),
    ).resolves.toMatchObject({ slug: 'floor-lamps', parentId: 1 });
  });

  it('never makes a slug that looks like an id', async () => {
    const { svc } = service(tree);
    await expect(svc.create({ name: '1920' })).resolves.toMatchObject({
      slug: 'category-1920',
    });
  });

  it('refuses a third level and a missing parent', async () => {
    const { svc } = service(tree);
    await expect(
      svc.create({ name: 'Desk Lamps', parentId: 2 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      svc.create({ name: 'Orphans', parentId: 42 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('refuses names and slugs already taken', async () => {
    const { svc } = service(tree);
    await expect(svc.create({ name: 'Clocks' })).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      svc.create({ name: 'Other Lamps', slug: 'table-lamps' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('will not turn a parent into a subcategory', async () => {
    const { svc } = service(tree);
    await expect(svc.update(1, { parentId: 3 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(svc.update(3, { parentId: 3 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('refuses to delete a category that has products or subcategories', async () => {
    const { svc, remove } = service(tree, { 2: 4 });
    await expect(svc.remove(2)).rejects.toThrow(/4 product/);
    await expect(svc.remove(1)).rejects.toThrow(/1 subcategory/);
    await expect(svc.remove(3)).resolves.toEqual({ deleted: true });
    expect(remove).toHaveBeenCalledTimes(1);
  });
});
