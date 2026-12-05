import type { Request } from 'express';
import { timingSafeEqual } from 'crypto';
import { API_PREFIX } from '../../common/api-version';
import { createToken } from '../../common/utils/token.util';

const COOKIE_PATH = `${API_PREFIX}/auth`;
const STATE_TTL_MS = 10 * 60 * 1000;

// The OAuth `state` that stops login CSRF: a random value sent to the
// provider and also kept in an httpOnly cookie on this browser. The
// callback is accepted only when the two match, so nobody can finish a
// sign-in that this browser did not start. Each value works once.
// (The API keeps no server sessions, so the cookie is where it lives.)
export class CookieStateStore {
  private readonly cookie: string;

  constructor(
    provider: string,
    private readonly secure: boolean,
  ) {
    this.cookie = `antiqo_oauth_${provider}`;
  }

  store(req: Request, done: (err: Error | null, state?: string) => void) {
    const state = createToken(24);
    req.res?.cookie(this.cookie, state, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.secure,
      path: COOKIE_PATH,
      maxAge: STATE_TTL_MS,
    });
    done(null, state);
  }

  verify(
    req: Request,
    state: string,
    done: (err: Error | null, ok: boolean, info?: { message: string }) => void,
  ) {
    const expected = readCookie(req, this.cookie);
    req.res?.clearCookie(this.cookie, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.secure,
      path: COOKIE_PATH,
    });
    if (!expected || !state || !sameText(expected, state)) {
      return done(null, false, {
        message: 'The sign-in did not start in this browser, or took too long.',
      });
    }
    done(null, true);
  }
}

function sameText(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at !== -1 && part.slice(0, at).trim() === name) {
      try {
        return decodeURIComponent(part.slice(at + 1).trim());
      } catch {
        return null; // a mangled cookie is no cookie
      }
    }
  }
  return null;
}
