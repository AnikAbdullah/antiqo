// Payment state of an order as a whole.
export enum PaymentStatus {
  COD_PENDING = 'cod_pending',
  COD_COLLECTED = 'cod_collected',
  UNPAID = 'unpaid',
  PAID = 'paid',
  REFUNDED = 'refunded',
}
