import type { DataSource, EntityManager, Repository } from 'typeorm';

// Small stand-ins for TypeORM in unit tests. Each method is a jest.fn kept
// as a property (so expect(repo.save) is fine), with harmless defaults:
// nothing is found, saves echo back with an id, updates affect one row.
export type MockRepo = {
  findOne: jest.Mock;
  findOneBy: jest.Mock;
  findOneOrFail: jest.Mock;
  find: jest.Mock;
  findAndCount: jest.Mock;
  count: jest.Mock;
  exists: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  update: jest.Mock;
  remove: jest.Mock;
  delete: jest.Mock;
};

export function mockRepo(): MockRepo {
  return {
    findOne: jest.fn().mockResolvedValue(null),
    findOneBy: jest.fn().mockResolvedValue(null),
    findOneOrFail: jest.fn().mockRejectedValue(new Error('not found')),
    find: jest.fn().mockResolvedValue([]),
    findAndCount: jest.fn().mockResolvedValue([[], 0]),
    count: jest.fn().mockResolvedValue(0),
    exists: jest.fn().mockResolvedValue(false),
    create: jest.fn((value: object) => ({ ...value })),
    save: jest.fn((value: object) => Promise.resolve({ id: 1, ...value })),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
    remove: jest.fn((value: unknown) => Promise.resolve(value)),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
  };
}

// The mock, typed as what a service constructor expects.
export function asRepo<T extends object>(mock: MockRepo): Repository<T> {
  return mock as unknown as Repository<T>;
}

export type MockManager = Omit<MockRepo, 'exists'> & {
  query: jest.Mock;
  increment: jest.Mock;
};

// EntityManager methods take the entity first: create(Order, values).
export function mockManager(): MockManager {
  const repo: Partial<MockRepo> = mockRepo();
  delete repo.exists;
  return {
    ...(repo as Omit<MockRepo, 'exists'>),
    create: jest.fn((_entity: unknown, value: object) => ({ ...value })),
    query: jest.fn().mockResolvedValue([]),
    increment: jest.fn().mockResolvedValue({ affected: 1 }),
  };
}

// A DataSource whose transaction() runs the callback with this manager.
export function dataSourceWith(manager: MockManager): DataSource {
  return {
    transaction: (work: (m: EntityManager) => unknown) =>
      work(manager as unknown as EntityManager),
    manager,
  } as unknown as DataSource;
}

export const config = (values: Record<string, string> = {}) => ({
  get: (key: string) => values[key],
});
