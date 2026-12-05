export const NotificationType = {
  ORDER_PLACED: 'order.placed',
  ORDER_STATUS: 'order.status',
  ORDER_CANCELLED: 'order.cancelled',
  PAYMENT_CONFIRMED: 'payment.confirmed',
  OFFER_NEW: 'offer.new',
  OFFER_ANSWERED: 'offer.answered',
  OFFER_EXPIRED: 'offer.expired',
  RETURN_REQUESTED: 'return.requested',
  RETURN_UPDATE: 'return.update',
  CHAT_MESSAGE: 'chat.message',
  SUPPORT_TICKET: 'support.ticket',
  SUPPORT_UPDATE: 'support.update',
  COMMENT_QUESTION: 'comment.question',
  COMMENT_REPLY: 'comment.reply',
  REPORT_NEW: 'report.new',
  REPORT_RESOLVED: 'report.resolved',
  CONTENT_HIDDEN: 'moderation.hidden',
} as const;

export type NotificationTypeValue =
  (typeof NotificationType)[keyof typeof NotificationType];

export interface NewNotification {
  type: NotificationTypeValue;
  title: string;
  body: string;
  link?: string | null;
  data?: Record<string, unknown> | null;
}
