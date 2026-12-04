import { applyDecorators } from '@nestjs/common';
import { Matches } from 'class-validator';
import {
  STRONG_PASSWORD_MESSAGE,
  STRONG_PASSWORD_PATTERN,
} from './password-rules';

export function StrongPassword() {
  return applyDecorators(
    Matches(STRONG_PASSWORD_PATTERN, { message: STRONG_PASSWORD_MESSAGE }),
  );
}
