import { applyDecorators, SetMetadata } from '@nestjs/common';
import { ApiExtension } from '@nestjs/swagger';
import { UserRole } from '../enums/user-role.enum';

export const ROLES_KEY = 'roles';

// Also lists the roles in the docs; buildSwaggerDocument writes them into
// the route's description. A method's roles replace its controller's.
export const ROLES_EXTENSION = 'x-roles';

export const Roles = (...roles: UserRole[]) =>
  applyDecorators(
    SetMetadata(ROLES_KEY, roles),
    ApiExtension(ROLES_EXTENSION, roles),
  );
