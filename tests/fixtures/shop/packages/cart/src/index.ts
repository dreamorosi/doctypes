import type { Money } from '@shop/money';
import type { CartOptions as Options } from './types.js';

/** Something that holds items. */
abstract class Container {
  /** Removes everything. */
  public clear(): void {}
  /** Counts the items. */
  public abstract size(): number;
}

/**
 * A shopping cart.
 *
 * @example
 * ```ts
 * class Shop {
 *   @inject()
 *   cart = new Cart();
 * }
 * ```
 *
 * Then call {@link Cart.add | `add()`}, or read {@link Missing}.
 */
export class Cart extends Container {
  #items: Money[] = [];
  private secret = 1;
  /** Whether checkout has started. */
  public readonly locked: boolean = false;

  public constructor(options: Options = { code: '' }) {
    super();
  }

  /**
   * Adds an item.
   *
   * @param price - what it costs | per unit
   * @param wrong - not a parameter
   */
  public add(price: Money, quantity = 1) {
    return this.#items.push(price) * quantity;
  }

  public size(): number {
    return this.#items.length;
  }

  /** Recalculates the total. */
  protected recalculate(): void {}

  /** @internal */
  public debug(): void {}
}

/** Stores carts, set up with {@link Options} or {@link types.Size | sizes}. */
export interface Store {
  readonly name: string;
  /**
   * Loads a cart.
   *
   * @param id - which cart
   */
  load(id: string): Cart;
  save(cart: Cart): void;
  save(cart: Cart, id: string): void;
}

/** Formats a price. */
export function format(price: Money): string;
export function format(price: Money, locale: string): string;
export function format(price: Money, locale?: string): string {
  return `${price.amount}${locale}`;
}

/** Handlers for events. */
export const handlers = {
  // Runs on checkout
  checkout(total: Money): boolean {
    return total.amount > 0;
  },
};

/** @internal */
export const hidden = 1;
