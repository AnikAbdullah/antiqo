// Every error response carries one of these codes in `code`, so a client can
// react to the case without parsing the message (which is written for people
// and may change). Codes never change meaning once released; new cases get
// new codes. Errors without a specific code get the general one for their
// HTTP status (the first group).
export const ERROR_CODES = {
  // General, by HTTP status
  BAD_REQUEST: 'The request is not valid.',
  VALIDATION_FAILED:
    'Some fields are missing or invalid; `errors` lists them by field.',
  INVALID_JSON: 'The request body is not valid JSON.',
  UNAUTHORIZED: 'No valid access token was sent.',
  FORBIDDEN: 'Your role does not allow this.',
  NOT_FOUND: 'The thing asked for does not exist, or is not visible to you.',
  CONFLICT: 'The request conflicts with the current state.',
  DUPLICATE_VALUE: 'A unique value is already taken.',
  STILL_REFERENCED: 'The record is still used by other data.',
  PAYLOAD_TOO_LARGE: 'The request body or upload is too large.',
  UNPROCESSABLE: 'The request is well-formed but cannot be processed.',
  RATE_LIMITED: 'Too many requests; wait and try again (see Retry-After).',
  INTERNAL_ERROR: 'Something went wrong on the server.',
  BAD_GATEWAY: 'An outside service failed.',
  SERVICE_UNAVAILABLE: 'The service is not available right now.',

  // Accounts and sign-in
  EMAIL_TAKEN: 'An account with this email already exists.',
  INVALID_CREDENTIALS: 'Email or password is wrong.',
  ACCOUNT_SUSPENDED: 'The account is suspended.',
  ACCOUNT_DELETED: 'The account was deleted or can no longer sign in.',
  SESSION_EXPIRED: 'The session ended; log in again.',
  REFRESH_TOKEN_INVALID: 'The refresh token is not recognised.',
  REFRESH_TOKEN_REUSED:
    'An already-used refresh token was sent; every session from that login was ended.',
  RESET_TOKEN_INVALID: 'The password reset token is wrong or already used.',
  RESET_TOKEN_EXPIRED: 'The password reset token has expired.',
  VERIFICATION_TOKEN_INVALID:
    'The email verification token is wrong or already used.',
  VERIFICATION_TOKEN_EXPIRED: 'The email verification token has expired.',
  EMAIL_ALREADY_VERIFIED: 'The email is already verified.',
  EMAIL_NOT_VERIFIED: 'Verify your email address before doing this.',
  PASSWORD_NOT_SET:
    'The account signs in with Google or GitHub and has no password; set one through the password reset email.',
  SOCIAL_LOGIN_DISABLED:
    'Sign-in with this provider is not set up on this server.',
  SOCIAL_LOGIN_FAILED:
    'The provider did not confirm the sign-in (cancelled, expired or tampered with); start again.',
  SOCIAL_EMAIL_UNVERIFIED:
    'The provider account has no verified email address, which Antiqo needs.',
  LOGIN_CODE_INVALID: 'The sign-in code is wrong, already used or expired.',
  PROVIDER_NOT_LINKED: 'That provider is not linked to the account.',
  PROVIDER_ALREADY_LINKED:
    'The account is already linked to a different account at that provider.',
  LAST_SIGN_IN_METHOD:
    'This is the only way to sign in to the account; set a password or link another provider first.',
  WRONG_PASSWORD: 'The current password is wrong.',
  PASSWORD_UNCHANGED: 'The new password is the same as the current one.',
  ADMIN_NOT_DELETABLE: 'Admin accounts cannot be deleted.',
  UNFINISHED_BUSINESS:
    'Orders or returns are still in progress; finish them first.',
  NOT_OWNER: 'This belongs to someone else.',
  SELF_NOT_ALLOWED: 'You cannot do this to yourself or your own item.',

  // Shops and products
  SHOP_REQUIRED: 'You need an approved shop first.',
  SHOP_EXISTS: 'You already have a shop.',
  SHOP_PENDING: 'Your shop application is still under review.',
  SHOP_CLOSED: 'The shop is closed.',
  PRODUCT_UNAVAILABLE: 'The product is not on sale.',
  PRODUCT_DELETED: 'The product was deleted by its seller.',
  PRODUCT_IN_ACTIVE_ORDERS: 'The product is part of orders still in progress.',
  STOCK_INSUFFICIENT: 'Not enough stock.',
  IMAGE_INVALID: 'The file is not a usable JPEG, PNG or WebP image.',
  IMAGE_REQUIRED: 'No image was uploaded.',
  IMAGE_LIMIT_REACHED: 'The product already has the most images allowed.',
  IMAGE_ORDER_INVALID: 'The new order must list every image exactly once.',
  IMAGE_UPLOAD_FAILED:
    'The image service could not save the image; try again in a moment.',
  CATEGORY_NAME_TAKEN: 'A category with this name or slug already exists.',
  CATEGORY_SLUG_REQUIRED: 'Give the category a slug.',
  CATEGORY_DEPTH: 'Categories are two levels deep.',
  CATEGORY_IN_USE: 'The category still has products or subcategories.',

  // Cart, offers and checkout
  CART_EMPTY: 'The cart is empty.',
  CART_SINGLE_SHOP: 'A cart holds items from one shop only.',
  OFFER_PRICE_INVALID: 'An offer must be above zero and below the list price.',
  OFFER_ALREADY_OPEN: 'You already have an open offer on this product.',
  OFFER_NOT_PENDING: 'Only a pending offer can be answered.',
  OFFER_NOT_ACCEPTED: 'Only an accepted offer can be used.',
  OFFER_USED: 'The offer has already been used.',
  OFFER_EXPIRED: 'The offer has expired.',
  OFFER_WRONG_PRODUCT: 'The offer is for a different product.',
  OFFER_QUANTITY_EXCEEDED: 'More units than the offer covers.',

  // Orders, payments and refunds
  ORDER_STATUS_INVALID: 'The order is not in a status that allows this.',
  ORDER_CHANGED: 'The order or return changed in the meantime; reload it.',
  PAYMENT_STATE_INVALID: 'The order’s payment does not allow this.',
  PAYMENT_DEADLINE_PASSED: 'The time to pay for the order has run out.',
  ONLINE_PAYMENT_UNAVAILABLE:
    'Online payment is not set up; use cash on delivery.',
  GATEWAY_UNAVAILABLE: 'The payment gateway could not be reached.',
  GATEWAY_REFUND_FAILED:
    'The gateway refused the refund; it is saved so an admin can retry it.',
  REFUND_AMOUNT_INVALID:
    'A refund must be above zero and no more than what was paid.',
  REFUND_EXISTS: 'A refund already exists for this.',
  REFUND_NOT_RETRYABLE: 'Only a failed gateway refund can be retried.',
  RETURN_WINDOW_CLOSED: 'The return window has closed.',
  RETURN_EXISTS: 'A return was already requested for this order.',
  RETURN_STATUS_INVALID: 'The return is not in a status that allows this.',
  REVIEW_NOT_ALLOWED: 'Only a delivered order can be reviewed.',
  REVIEW_EXISTS: 'You already reviewed this order.',
  IDEMPOTENCY_KEY_INVALID:
    'Idempotency-Key must be 8-128 letters, digits, dashes or underscores.',
  IDEMPOTENCY_KEY_REUSED:
    'This Idempotency-Key was used for a different request.',
  IDEMPOTENCY_IN_PROGRESS:
    'A request with this Idempotency-Key is still running.',

  // Chat, comments and reports
  MESSAGE_EMPTY: 'The message or comment is empty.',
  CHAT_TARGET_REQUIRED: 'Say which shop to message.',
  CHAT_SHOP_MISMATCH: 'The product or order belongs to a different shop.',
  CHAT_CLOSED: 'The other side has closed their shop or deleted their account.',
  NOT_JOINED: 'Join the conversation (conversation:join) first.',
  TICKET_SUBJECT_REQUIRED: 'A support ticket needs a subject.',
  TICKET_CLOSED: 'The support ticket is closed.',
  TICKET_NOT_CLOSED: 'The support ticket is not closed.',
  NOT_A_TICKET: 'Only support tickets can do this.',
  ADMIN_NOT_ACTIVE: 'That user is not an active admin.',
  COMMENTS_CLOSED: 'The product is not open for questions.',
  REPLY_DEPTH: 'Replies go under the question, not under another reply.',
  EDIT_WINDOW_CLOSED: 'Comments can only be edited for 15 minutes.',
  ALREADY_REPORTED: 'You already reported this.',
  REPORT_RESOLVED: 'The report has already been resolved.',
  NOT_SUSPENDABLE: 'This account cannot be suspended from a report.',

  // AI
  AI_DISABLED: 'The AI features are turned off on this server.',
  AI_UNAVAILABLE: 'The AI service is busy or not reachable right now.',
  AI_DAILY_LIMIT: 'You have used all your AI requests for today.',

  // Health
  DATABASE_DOWN: 'The database cannot be reached; this instance is not ready.',
  SHUTTING_DOWN: 'This instance is shutting down; send traffic elsewhere.',
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

// The body to pass to a Nest exception for an error with a specific code:
//   throw new ConflictException(coded('CART_SINGLE_SHOP', 'Your cart…'));
export function coded(code: ErrorCode, message: string) {
  return { code, message };
}

const BY_STATUS: Record<number, ErrorCode> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'UNPROCESSABLE',
  429: 'RATE_LIMITED',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
};

export function defaultCode(status: number): ErrorCode {
  return (
    BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST')
  );
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && value in ERROR_CODES;
}
