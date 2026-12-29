type Limits = {
  /**
   * Most items allowed.
   * @default 10
   */
  maxItems?: number;
};

type ByCode = { code: string; percent?: never };
type ByPercent = { percent: number; code?: never };

/** Options for {@link Cart}. */
export type CartOptions = Limits & (ByCode | ByPercent);

const SIZES = { S: 's', M: 'm' } as const;

/** Available sizes. */
export type Size = (typeof SIZES)[keyof typeof SIZES];
