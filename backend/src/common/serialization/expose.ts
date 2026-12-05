import { applyDecorators } from '@nestjs/common';
import { Expose, Transform } from 'class-transformer';

// For free-form JSON (notification data, audit changes): copied as it is,
// since whitelisting would empty an object that has no response class.
export function ExposeJson(): PropertyDecorator {
  return applyDecorators(
    Expose(),
    Transform(({ obj, key }: { obj: Record<string, unknown>; key: string }) =>
      obj[key] === undefined ? undefined : obj[key],
    ),
  );
}
