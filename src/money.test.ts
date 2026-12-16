import { describe, expect, test } from "bun:test";
import { convertCents, fxRateText, totalsCents, weightedTotalCents } from "./money.ts";

const rates = [
  { fromCurrency: "EUR", toCurrency: "USD", rateMicro: 1075400, rateDate: "2026-12-14" },
  { fromCurrency: "EUR", toCurrency: "GBP", rateMicro: 835380, rateDate: "2026-12-14" },
];

describe("nexly-exact-money", () => {
  test("fx rate text keeps full precision", () => {
    expect(fxRateText(1075400)).toBe("1.0754");
    expect(fxRateText(835380)).toBe("0.83538");
  });

  test("€75.00 at 1.0754 is $80.66, not $80.65", () => {
    expect(convertCents(rates, "USD", "2026-12-14", 7500, "EUR")).toBe(8066);
  });

  test("weighted €66.67 + €133.33 at 50% is €100.00, not €100.01", () => {
    expect(
      weightedTotalCents(rates, "EUR", "2026-12-14", [
        { valueCents: 6667, probability: 50, currency: "EUR" },
        { valueCents: 13333, probability: 50, currency: "EUR" },
      ], ["EUR"]),
    ).toBe(10000);
  });

  test("mixed-currency totals round once at the end", () => {
    expect(
      totalsCents(rates, "USD", "2026-12-14", [
        { cents: 2500, currency: "EUR" },
        { cents: 2500, currency: "EUR" },
      ], ["EUR"]),
    ).toBe(5377);
  });

  test("missing rate returns null, not a fake conversion", () => {
    expect(convertCents(rates, "JPY", "2026-12-14", 7500, "EUR")).toBeNull();
  });
});
