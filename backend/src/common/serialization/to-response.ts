import { ClassConstructor, plainToInstance } from 'class-transformer';

export type ResponseKind = 'object' | 'page' | 'cursor';

// Copies only the fields a response class marks with @Expose (nested ones
// through @Type), so a new or internal entity column never reaches clients
// by accident.
function pick<T>(type: ClassConstructor<T>, value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => pick(type, item));
  }
  return plainToInstance(type, value, {
    excludeExtraneousValues: true,
    exposeUnsetFields: false,
  });
}

export function toResponse<T>(
  type: ClassConstructor<T>,
  value: unknown,
  kind: ResponseKind = 'object',
): unknown {
  if (kind !== 'object' && value && typeof value === 'object') {
    const list = value as { items: unknown };
    return { ...list, items: pick(type, list.items) };
  }
  return pick(type, value);
}
