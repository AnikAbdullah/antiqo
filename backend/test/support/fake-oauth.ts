import { randomBytes } from 'node:crypto';
import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import type { SocialSettings } from '../../src/auth/social/social-settings';

export interface GoogleAccount {
  sub: string;
  name: string;
  email: string;
  email_verified: boolean;
}

export interface GitHubAccount {
  id: number;
  login: string;
  name: string | null;
  emails: { email: string; primary: boolean; verified: boolean }[];
}

type Grant =
  | { provider: 'google'; account: GoogleAccount }
  | { provider: 'github'; account: GitHubAccount };

// Google and GitHub as the API talks to them, server to server: a token
// endpoint that swaps an authorization code for an access token, and the
// profile endpoints that token opens. A test plays the person on the
// provider's page with approve(), which returns the code the provider would
// put on the callback URL.
export class FakeOAuth {
  private readonly codes = new Map<string, Grant>();
  private readonly tokens = new Map<string, Grant>();
  private server!: Server;
  private base = '';

  static async start(): Promise<FakeOAuth> {
    const fake = new FakeOAuth();
    fake.server = createServer((req, res) => {
      void fake.handle(req, res);
    });
    await new Promise<void>((resolve) =>
      fake.server.listen(0, '127.0.0.1', resolve),
    );
    const { port } = fake.server.address() as AddressInfo;
    fake.base = `http://127.0.0.1:${port}`;
    return fake;
  }

  // Both providers on, pointing here. The callback URLs are only sent to
  // the provider, which this fake does not check.
  settings(redirectUrl?: string): SocialSettings {
    const callback = (p: string) =>
      `http://localhost:3000/v1/auth/${p}/callback`;
    return {
      providers: {
        google: {
          clientID: 'google-client',
          clientSecret: 'google-secret',
          callbackURL: callback('google'),
          authorizationURL: `${this.base}/google/authorize`,
          tokenURL: `${this.base}/google/token`,
          userProfileURL: `${this.base}/google/userinfo`,
        },
        github: {
          clientID: 'github-client',
          clientSecret: 'github-secret',
          callbackURL: callback('github'),
          authorizationURL: `${this.base}/github/authorize`,
          tokenURL: `${this.base}/github/token`,
          userProfileURL: `${this.base}/github/user`,
          userEmailURL: `${this.base}/github/emails`,
        },
      },
      redirectUrl,
      secureCookies: false,
    };
  }

  approve(grant: Grant): string {
    const code = randomBytes(12).toString('hex');
    this.codes.set(code, grant);
    return code;
  }

  close(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', this.base);
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (req.method === 'POST' && url.pathname.endsWith('/token')) {
      const form = new URLSearchParams(await readBody(req));
      const grant = this.codes.get(form.get('code') ?? '');
      const provider = url.pathname.split('/')[1];
      if (
        !grant ||
        grant.provider !== provider ||
        form.get('client_secret') !== `${provider}-secret`
      ) {
        return json(400, { error: 'invalid_grant' });
      }
      this.codes.delete(form.get('code')!); // a code works once
      const token = randomBytes(12).toString('hex');
      this.tokens.set(token, grant);
      return json(200, { access_token: token, token_type: 'Bearer' });
    }

    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
    const grant = this.tokens.get(
      bearer?.[1] ?? url.searchParams.get('access_token') ?? '',
    );
    if (!grant) {
      return json(401, { error: 'invalid_token' });
    }
    if (url.pathname === '/google/userinfo' && grant.provider === 'google') {
      return json(200, grant.account);
    }
    if (url.pathname === '/github/user' && grant.provider === 'github') {
      const { id, login, name } = grant.account;
      return json(200, { id, login, name });
    }
    if (url.pathname === '/github/emails' && grant.provider === 'github') {
      return json(200, grant.account.emails);
    }
    return json(404, { error: 'not_found' });
  }
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: Buffer) => (body += chunk.toString()));
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}
