/**
 * Money display.
 *
 * One rule everywhere: the market's symbol in front, thousands grouped, and cents
 * only when there are any (`$4,860`, `$12.50`, never `$4,860.00`). Pass
 * `{ cents: 'always' }` where a fixed two decimals is required (an invoice line).
 *
 * The currency is always the one the API returned for the row (the market's
 * `currency_code`, resolved on the server). These helpers only display it; never
 * derive a currency from the device locale or the UI language.
 */

export type CurrencyCode = string | null | undefined;

/** What every helper returns for a missing or non-finite amount. */
export const EMPTY_MONEY = '—';

const DEFAULT_CURRENCY = 'USD';

export interface MoneyOptions {
  /** `'auto'` (default): cents only when non-zero. `'always'`: the currency's usual decimals. */
  cents?: 'auto' | 'always';
}

const symbolOverrides = new Map<string, string>();

/**
 * Operator-set symbols per currency code (`CAD` -> `C$`), usually from the markets
 * API (`currency_symbol`). Replaces the whole table on each call; an empty symbol
 * leaves the automatic `Intl` glyph for that currency.
 */
export function setCurrencySymbolOverrides(
  markets: ReadonlyArray<{ currency?: string | null; currency_symbol?: string | null }>,
): void {
  symbolOverrides.clear();
  for (const m of markets) {
    const code = m.currency?.trim().toUpperCase();
    const symbol = m.currency_symbol?.trim();
    if (code && symbol) symbolOverrides.set(code, symbol);
  }
}

const normalize = (currency: CurrencyCode): string => currency?.trim().toUpperCase() || DEFAULT_CURRENCY;

const isMissing = (n: number | null | undefined): n is null | undefined =>
  n === null || n === undefined || !Number.isFinite(n);

function render(amount: number, currency: CurrencyCode, extra: Intl.NumberFormatOptions = {}): string {
  const code = normalize(currency);
  const override = symbolOverrides.get(code);
  let formatter: Intl.NumberFormat;
  try {
    // `narrowSymbol` gives a plain `$` for every dollar market (not `CA$`), and keeps
    // distinct symbols intact: `₹`, `£`, `€`.
    formatter = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      currencyDisplay: 'narrowSymbol',
      ...extra,
    });
  } catch {
    // An unknown code still has to render readably: the number is the part that matters.
    const number = new Intl.NumberFormat('en-US', { ...extra, style: 'decimal' }).format(amount);
    return override ? `${override}${number}` : `${number} ${code}`;
  }
  if (!override) return formatter.format(amount);
  return formatter
    .formatToParts(amount)
    .map((part) => (part.type === 'currency' ? override : part.value))
    .join('');
}

function digits(amount: number, options: MoneyOptions): Intl.NumberFormatOptions {
  if (options.cents === 'always') return {};
  const hasCents = Math.round(Math.abs(amount) * 100) % 100 !== 0;
  return hasCents ? {} : { minimumFractionDigits: 0, maximumFractionDigits: 0 };
}

/** A decimal amount (`25.5`) -> `$25.50`; `4860` -> `$4,860`. */
export function formatMoney(
  amount: number | null | undefined,
  currency?: CurrencyCode,
  options: MoneyOptions = {},
): string {
  if (isMissing(amount)) return EMPTY_MONEY;
  return render(amount, currency, digits(amount, options));
}

/** Integer cents (`amount_cents`) -> `$1,234.50`. */
export function formatCents(
  cents: number | null | undefined,
  currency?: CurrencyCode,
  options: MoneyOptions = {},
): string {
  if (isMissing(cents)) return EMPTY_MONEY;
  return formatMoney(cents / 100, currency, options);
}

/** An hourly rate -> `$25/hr`. Pass `unit` for anything other than `hr`. */
export function formatRate(
  amount: number | null | undefined,
  currency?: CurrencyCode,
  options: MoneyOptions & { unit?: string } = {},
): string {
  const { unit = 'hr', ...rest } = options;
  const money = formatMoney(amount, currency, rest);
  return money === EMPTY_MONEY ? EMPTY_MONEY : `${money}/${unit}`;
}

/** The bare symbol for a currency (`$`, `₹`), for a column header or an input hint. */
export function currencySymbol(currency?: CurrencyCode): string {
  return render(0, currency, { minimumFractionDigits: 0, maximumFractionDigits: 0 }).replaceAll(/[\d.,\s]/g, '');
}

/** Compact money for dashboards: `$1.2M`, `$12.3K`, `$950`. */
export function formatMoneyCompact(amount: number | null | undefined, currency?: CurrencyCode): string {
  if (isMissing(amount)) return EMPTY_MONEY;
  // ICU versions disagree on whether a whole compact value keeps `.0` (`$1.0M` vs
  // `$1M`), so drop it here: the same amount must read the same on every runtime.
  return render(amount, currency, { notation: 'compact', maximumFractionDigits: 1 }).replace(/\.0(?=[KMBT]?$)/, '');
}
