import { Throttle } from '@nestjs/throttler';

export const AUTH_THROTTLE_TTL_MS = 60_000;

export const AuthThrottle = () =>
  Throttle({
    default: {
      ttl: AUTH_THROTTLE_TTL_MS,
      limit: () => Number(process.env.AUTH_THROTTLE_LIMIT ?? 10),
    },
  });
