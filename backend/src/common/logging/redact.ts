// Keeps secrets out of the logs. Used by AppLogger on every message, so a
// careless log line (or an error that carries its request) cannot leak a
// password, a token or the gateway's store password.

export const REDACTED = '[redacted]';

// Object keys whose values are never logged.
const SECRET_KEY =
  /pass(word|wd)?|secret|token|authorization|cookie|api[-_]?key|^key$|^parameters$/i;

// The same names as query or form parameters (store_passwd=…, ?key=…), plus
// the OAuth callback's code and state (?code=…&state=…).
const SECRET_PARAM =
  /\b([\w-]*(?:pass(?:word|wd)?|secret|token|api[-_]?key)|key|code|state)=([^&\s"',;]+)/gi;
const BEARER = /\b(Bearer)\s+[\w.~+/-]+=*/gi;
// A JWT anywhere in a string (header.payload.signature, base64url).
const JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]+/g;

const MAX_DEPTH = 6;

export function redactText(text: string): string {
  return text
    .replace(SECRET_PARAM, `$1=${REDACTED}`)
    .replace(BEARER, `$1 ${REDACTED}`)
    .replace(JWT, REDACTED);
}

// A copy of value that is safe to log. Errors become their name, message
// and stack only: their other fields (a database error's SQL parameters,
// a gateway error's request) are left out.
export function redact(
  value: unknown,
  depth = 0,
  seen = new WeakSet(),
): unknown {
  if (typeof value === 'string') {
    return redactText(value);
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactText(value.message),
      ...(value.stack ? { stack: redactText(value.stack) } : {}),
    };
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[circular]';
  }
  if (depth >= MAX_DEPTH) {
    return '[nested]';
  }
  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1, seen));
  }
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    copy[key] = SECRET_KEY.test(key) ? REDACTED : redact(item, depth + 1, seen);
  }
  return copy;
}
