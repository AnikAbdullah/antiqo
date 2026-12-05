# 0008. Google and GitHub sign-in runs on the API and ends in a one-time code

Status: accepted

## Context

People expect to sign up with an account they already have. The API is stateless (JWTs, no server sessions) and there is no frontend yet, so the flow has to work with only the API and a browser. Linking by email is convenient but dangerous: anyone can register an Antiqo account with someone else's address and wait for its owner to arrive through Google.

## Decision

- **Authorization code flow on the server**, through Passport's official Google and GitHub strategies. The client secret never leaves the API, and a strategy is only created for a provider whose keys are set; the others answer `503 SOCIAL_LOGIN_DISABLED`.
- **CSRF:** the `state` sent to the provider is also kept in an httpOnly, SameSite=Lax cookie for ten minutes, compared in constant time, and cleared on use. With no server sessions, the cookie is where it can live.
- **Tokens never go in a URL.** The callback stores a random **one-time code** (SHA-256 hashed, two minutes, single use) and sends the browser to `OAUTH_REDIRECT_URL?code=…`, or shows it on a small page. The client swaps it at `POST /auth/oauth/exchange` for the usual token pair, so browser history, logs and `Referer` headers only ever see a dead code. `code` and `state` are also redacted from the access log.
- **Linking rules:** a linked provider account wins. Otherwise only an email the provider has verified may link or create an account. If the matching Antiqo account never verified its email, its password is removed and its sessions end, because nobody proved they own that address. A second provider account for the same email at the same provider is refused rather than added quietly.
- `passwordHash` became nullable. Accounts without one answer `PASSWORD_NOT_SET` where a password is needed and set one through password reset; unlinking keeps at least one way in.

## Consequences

- Works today with Swagger or a browser, and a future frontend only needs a callback page that posts the code.
- The flow needs a browser and a cookie, so it cannot be driven from Postman alone; the e2e tests use a fake provider server instead.
- Taking over an unverified account is the right call for security but can surprise someone who signed up and never opened the verification email: they keep the account but lose the password they set.
- Adding a provider is a new strategy class and a profile mapper.
