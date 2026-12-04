import { Request } from 'express';
import { UserRole } from '../enums/user-role.enum';

export interface AuthUser {
  userId: number;
  role: UserRole;
  emailVerified: boolean;
}

export interface AuthenticatedRequest extends Request {
  user: AuthUser;
}
