// What an admin decided about a report. Hiding and suspending act on the
// reported item: the product (or the comment) and its seller (or author).
export enum ReportOutcome {
  DISMISSED = 'dismissed',
  CONTENT_HIDDEN = 'content_hidden',
  USER_SUSPENDED = 'user_suspended',
}
