import { ValidationError } from 'class-validator';

export interface FieldError {
  // Dotted path for nested fields, e.g. "shipping.city" or "items.0.quantity".
  field: string;
  messages: string[];
}

// class-validator's tree of errors, flattened to one entry per field.
export function fieldErrors(
  errors: ValidationError[],
  parent = '',
): FieldError[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    const own = Object.values(error.constraints ?? {});
    return [
      ...(own.length > 0 ? [{ field, messages: own }] : []),
      ...fieldErrors(error.children ?? [], field),
    ];
  });
}
