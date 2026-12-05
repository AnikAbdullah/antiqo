// What goes on the mail queue. The job name is the kind; the email itself
// is rendered by the worker when the job runs.
export type MailJob = (
  | { kind: 'verify-email'; to: string; token: string }
  | { kind: 'password-reset'; to: string; token: string }
  | { kind: 'welcome'; to: string; name: string }
  | { kind: 'order-confirmation'; to: string; orderId: number; total: string }
  | { kind: 'return-update'; to: string; returnId: number; status: string }
) & {
  // The request that queued it, so the worker's log lines name it too.
  requestId?: string;
};
