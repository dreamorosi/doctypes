/** An amount in a currency. */
export interface Money {
  /** Minor units, such as cents. */
  amount: number;
  currency: 'EUR' | 'USD';
}
