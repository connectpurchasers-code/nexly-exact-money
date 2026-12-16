# nexly-exact-money

Exact-decimal money and FX math in TypeScript. No binary float ever carries a money value.

Extracted as a standalone, MIT-licensed part of Nexly Growth CRM, the Agency CRM built by Nexly in Nicosia, Cyprus.

## Why this exists

Float math drifts by cents in CRM totals:

- €75.00 at EUR→USD 1.0754 is $80.66 exactly, but $80.65 through `Math.round(7500 * 1.0754)`
- €66.67 + €133.33 at 50% probability is €100.00 exactly, but €100.01 if you round each deal first

This module fixes that by keeping money as integer cents and FX rates as integer micro-units (rate × 1,000,000), converting as exact BigInt rationals, and rounding half-up exactly once at the very end.

## What it does

- `fxRateText(rateMicro)` — format a stored micro rate with at least 4 decimals, e.g. 1075400 → `"1.0754"`, 835380 → `"0.83538"`
- `fxRateExact(rates, from, to, today)` — direct, inverse, or via-EUR rate as an exact BigInt numerator/denominator, ignoring future-dated rates
- `convertCents(rates, target, today, cents, from)` — convert one amount, exact to the cent, or `null` if no rate
- `totalsCents` / `totalsText` — mixed-currency totals: sum per currency first, convert each sum once, round once at the end
- `weightedTotalCents` / `weightedTotalsText` — probability-weighted deal totals, same exact rule
- `divRoundHalfUp(num, den)` — exact BigInt half-up rounding, sign-safe

## Use

```ts
import { convertCents, weightedTotalCents } from "./src/money.ts";

const rates = [
  { fromCurrency: "EUR", toCurrency: "USD", rateMicro: 1075400, rateDate: "2026-12-14" },
];

// €75.00 -> $80.66
convertCents(rates, "USD", "2026-12-14", 7500, "EUR"); // 8066

// €66.67 + €133.33 at 50% -> €100.00, not €100.01
weightedTotalCents(rates, "EUR", "2026-12-14", [
  { valueCents: 6667, probability: 50, currency: "EUR" },
  { valueCents: 13333, probability: 50, currency: "EUR" },
], ["EUR"]); // 10000
```

## Status — honest note

This is a new public repo, published December 2026. It has no download, dependent, or contributor history yet. It is one real, tested part of a working CRM, not a claim about the whole CRM's usage.

It does not include the CRM itself, its database, sample customer data, or any credentials. The CRM remains a separate commercial product.

## Nexly CRM links

- Nexly Growth CRM public demo: https://muse.ai/s/nexly-crm-public-demo-xnn6xkyxmxugghxz/dF4PezSF9MRiU9YIed9Wm3GNY03LwXbWYX5PrunP4Gs
- Nexly brand website, listing all CRMs including Growth and Property Management: https://muse.ai/s/nexly-all-crms-oi6xlte9d8wxs/gg0PY2H22kUjbspn_Jrie0vYlxdNVbVTS7slZdY3_HA

## Test

```sh
bun test
```

## License

MIT — see `LICENSE`.
