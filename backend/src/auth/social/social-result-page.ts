import { API_PREFIX } from '../../common/api-version';

function escape(value: string) {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

// Shown after a Google or GitHub sign-in when OAUTH_REDIRECT_URL (a frontend
// page) is not set, so the flow can be tried with just the API.
export function socialResultPage(
  result: { code: string; name: string } | { message: string },
) {
  const ok = 'code' in result;
  const body = ok
    ? `<p style="line-height:1.5">Signed in as <b>${escape(result.name)}</b>.</p>
    <p style="line-height:1.5;color:#4b5563">Exchange this one-time code for tokens within two minutes:</p>
    <pre style="background:#f3f4f6;padding:12px;border-radius:8px;white-space:pre-wrap;word-break:break-all;text-align:left;font-size:13px">POST ${API_PREFIX}/auth/oauth/exchange
{ "code": "${result.code}" }</pre>`
    : `<p style="line-height:1.5">${escape(result.message)}</p>`;
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${ok ? 'Signed in' : 'Sign-in failed'} · Antiqo</title></head>
<body style="margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f4f4f7;color:#1f2937;display:flex;min-height:100vh;align-items:center;justify-content:center">
  <main style="background:#fff;padding:40px 48px;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.08);max-width:520px;text-align:center">
    <div style="font-size:13px;letter-spacing:3px;text-transform:uppercase;color:#6b7280">Antiqo</div>
    <h1 style="color:${ok ? '#15803d' : '#b91c1c'};font-size:24px;margin:16px 0">${ok ? 'Signed in' : 'Sign-in failed'}</h1>
    ${body}
  </main>
</body>
</html>`;
}
