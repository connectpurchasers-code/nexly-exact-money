// Exact-decimal money math for Nexly Growth CRM (client side).
//
// Money is always integer cents and FX rates are always integer micro-units
// (rate x 1,000,000). No binary float ever carries a money value: rates are
// exact rationals (BigInt numerator/denominator) built only from the stored
// micro rates, sums are formed first and rounded half-up exactly ONCE at the
// very end. This mirrors server/src/money.ts (same vectors, same results) so
// client and server can never disagree by a cent.
//
// Pure module: no React, no DOM, no imports — bun/node tests import it
// directly and exercise the exact functions the UI renders with.

export interface FxRateLike {
  fromCurrency: string;
  toCurrency: string;
  rateMicro: number;
  rateDate: string;
}

export interface MoneyItem {
  cents: number;
  currency: string;
}

export interface DealLike {
  valueCents: number;
  probability: number;
  currency: string;
}

export type MoneyFormatter = (cents: number, currency: string) => string;

/** FX rate text: at least 4 decimals, more when the stored rate has them
 *  (ECB GBP rates carry 5, e.g. 0.83538) — never rounded to 2 decimals.
 *  Formatted from the integer micro rate only, never through a float:
 *  1075400 -> "1.0754", 835380 -> "0.83538", 1080000 -> "1.0800". */
export function fxRateText(rateMicro: number): string {
  const sign = rateMicro < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(rateMicro));
  const whole = Math.floor(abs / 1_000_000);
  const frac = String(abs % 1_000_000).padStart(6, "0").replace(/0+$/, "").padEnd(4, "0");
  return `${sign}${whole}.${frac}`;
}

/** Latest FX rate dated today or earlier (future rates ignored). Direct,
 *  inverse, or via EUR. Exact rational rate as a numerator/denominator pair
 *  (BigInt), built only from the integer micro rates stored in the DB — a
 *  conversion must never pass through a binary float, because e.g. €75.00 at
 *  EUR→USD 1.0754 converts to $80.66 exactly but $80.65 through float math
 *  (Math.round(7500 * 1.0754)). */
export function fxRateExact(
  rates: FxRateLike[],
  from: string,
  to: string,
  today: string,
): { num: bigint; den: bigint } | null {
  if (from === to) return { num: 1n, den: 1n };
  const usable = rates.filter((r) => r.rateDate <= today);
  const direct = usable.find((r) => r.fromCurrency === from && r.toCurrency === to);
  if (direct) return { num: BigInt(direct.rateMicro), den: 1000000n };
  const inverse = usable.find((r) => r.fromCurrency === to && r.toCurrency === from);
  if (inverse && inverse.rateMicro > 0) return { num: 1000000n, den: BigInt(inverse.rateMicro) };
  if (from !== "EUR" && to !== "EUR") {
    const a = fxRateExact(rates, from, "EUR", today);
    const b = fxRateExact(rates, "EUR", to, today);
    if (a !== null && b !== null) return { num: a.num * b.num, den: a.den * b.den };
  }
  return null;
}

/** Round half-up of num/den, exact BigInt math (sign-safe: halves round
 *  away from zero, so a negative balance total rounds the same way). */
export function divRoundHalfUp(num: bigint, den: bigint): bigint {
  const sign = num < 0n ? -1n : 1n;
  const abs = num < 0n ? -num : num;
  return sign * ((2n * abs + den) / (2n * den));
}

/** One deal's weighted value in its own currency, exact to the cent:
 *  round half-up of valueCents * probability / 100, integer math only. */
export function weightedDealCents(d: { valueCents: number; probability: number }): number {
  return Number(divRoundHalfUp(BigInt(d.valueCents) * BigInt(d.probability), 100n));
}

export interface WeightedSums {
  target: string;
  byCurrency: { c: string; v: number }[];
  missing: string[];
  cents: number | null;
}

/** Exact weighted sums for a set of deals: per-currency sums of
 *  valueCents * probability (integer cent·percent units), each currency's sum
 *  converted as one exact rational, all fractions added exactly, and rounded
 *  half-up ONCE at the very end. Rounding per deal first drifts:
 *  €66.67 + €133.33 at 50% rounded per deal gives €100.01, exact is €100.00. */
export function weightedSums(
  rates: FxRateLike[],
  target: string,
  today: string,
  deals: DealLike[],
  currencies: string[],
): WeightedSums {
  const byCurrency = currencies
    .map((c) => ({ c, v: deals.filter((d) => d.currency === c).reduce((sum, d) => sum + d.valueCents * d.probability, 0) }))
    .filter((x) => x.v !== 0);
  const missing: string[] = [];
  let num = 0n;
  let den = 1n;
  for (const x of byCurrency) {
    const rate = fxRateExact(rates, x.c, target, today);
    if (rate === null) {
      missing.push(x.c);
      continue;
    }
    const fNum = BigInt(x.v) * rate.num;
    const fDen = 100n * rate.den;
    num = num * fDen + fNum * den;
    den = den * fDen;
  }
  return { target, byCurrency, missing, cents: missing.length === 0 ? Number(divRoundHalfUp(num, den)) : null };
}

/** Exact weighted total as display text (per-currency fallback when a rate is missing). */
export function weightedTotalsText(
  rates: FxRateLike[],
  target: string,
  today: string,
  deals: DealLike[],
  currencies: string[],
  format: MoneyFormatter,
): { text: string; converted: boolean; missing: string[] } {
  const w = weightedSums(rates, target, today, deals, currencies);
  if (w.byCurrency.length === 0) return { text: format(0, w.target), converted: true, missing: [] };
  if (w.missing.length > 0) {
    return { text: w.byCurrency.map((x) => format(Number(divRoundHalfUp(BigInt(x.v), 100n)), x.c)).join(" · "), converted: false, missing: w.missing };
  }
  return { text: format(w.cents ?? 0, w.target), converted: true, missing: w.missing };
}

/** Exact weighted total in the display currency as integer cents (null if a rate is missing). */
export function weightedTotalCents(
  rates: FxRateLike[],
  target: string,
  today: string,
  deals: DealLike[],
  currencies: string[],
): number | null {
  return weightedSums(rates, target, today, deals, currencies).cents;
}

export interface MoneySums {
  target: string;
  byCurrency: { c: string; v: number }[];
  missing: string[];
  cents: number | null;
}

/** Exact mixed-currency sums: integer cents are summed per currency first,
 *  each currency's sum is converted as one exact rational, all fractions are
 *  added exactly, and the result is rounded half-up ONCE at the very end.
 *  (Converting and rounding item by item first drifts by cents — e.g. two
 *  €25.00 payments at EUR→USD 1.0754 are $53.77 together, not $53.78.) */
export function moneySums(
  rates: FxRateLike[],
  target: string,
  today: string,
  items: MoneyItem[],
  currencies: string[],
): MoneySums {
  const byCurrency = currencies
    .map((c) => ({ c, v: items.filter((i) => i.currency === c).reduce((sum, i) => sum + i.cents, 0) }))
    .filter((x) => x.v !== 0);
  const missing: string[] = [];
  let num = 0n;
  let den = 1n;
  for (const x of byCurrency) {
    const rate = fxRateExact(rates, x.c, target, today);
    if (rate === null) {
      missing.push(x.c);
      continue;
    }
    const fNum = BigInt(x.v) * rate.num;
    const fDen = rate.den;
    num = num * fDen + fNum * den;
    den = den * fDen;
  }
  return { target, byCurrency, missing, cents: missing.length === 0 ? Number(divRoundHalfUp(num, den)) : null };
}

/** Converts a mixed-currency list into the display currency as display text.
 *  If any rate is missing, returns honest per-currency totals instead of a
 *  fake conversion. */
export function totalsText(
  rates: FxRateLike[],
  target: string,
  today: string,
  items: MoneyItem[],
  currencies: string[],
  format: MoneyFormatter,
): { text: string; converted: boolean; missing: string[] } {
  const s = moneySums(rates, target, today, items, currencies);
  if (s.byCurrency.length === 0) return { text: format(0, s.target), converted: true, missing: [] };
  if (s.missing.length > 0) {
    return { text: s.byCurrency.map((x) => format(x.v, x.c)).join(" · "), converted: false, missing: s.missing };
  }
  return { text: format(s.cents ?? 0, s.target), converted: true, missing: s.missing };
}

/** Exact mixed-currency total in the display currency as integer cents
 *  (null if a rate is missing). Use this for every numeric total — never sum
 *  per-item convertCents() results, which rounds each item first. */
export function totalsCents(
  rates: FxRateLike[],
  target: string,
  today: string,
  items: MoneyItem[],
  currencies: string[],
): number | null {
  return moneySums(rates, target, today, items, currencies).cents;
}

/** Convert one amount to the display currency, exact to the cent (null if
 *  no rate). For totals use totalsCents(), never a sum of convertCents(). */
export function convertCents(
  rates: FxRateLike[],
  target: string,
  today: string,
  cents: number,
  from: string,
): number | null {
  const rate = fxRateExact(rates, from, target, today);
  return rate === null ? null : Number(divRoundHalfUp(BigInt(cents) * rate.num, rate.den));
}
