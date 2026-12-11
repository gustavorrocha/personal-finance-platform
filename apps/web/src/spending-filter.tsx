import { categorySwatch, type CategoryNode } from "./categories";
import { formatMoney, messages, type Locale } from "./locale";
import {
  categoryComparison,
  change,
  currencies,
  monthlyTotals,
  previousMonth,
  throughDay,
  type DailyRow,
  type HistoryRow,
} from "./spending-history";

export type Filter = { category: string; subcategory?: string };

function monthName(month: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}

function percent(ratio: number | null, locale: Locale) {
  return ratio === null
    ? "—"
    : new Intl.NumberFormat(locale, {
        style: "percent",
        signDisplay: "exceptZero",
        maximumFractionDigits: 0,
      }).format(ratio);
}

/** The month's spending and how it compares with the month before. */
export function SpendingTotal({
  rows,
  daily,
  today,
  month,
  locale,
}: {
  rows: HistoryRow[];
  daily: DailyRow[];
  today: string;
  month: string;
  locale: Locale;
}) {
  const copy = messages[locale];
  return currencies(rows).map((currency) => {
    const [previous, current] = monthlyTotals(rows, currency, month, 2);
    // A month under way compares with the previous one up to the same day.
    const sameDay =
      today.slice(0, 7) === month
        ? throughDay(daily, currency, month, Number(today.slice(8)))
        : undefined;
    const ratio = sameDay
      ? change(sameDay.current, sameDay.previous)
      : change(current.total, previous.total);
    return (
      <div className="spending-total" key={currency}>
        <span>
          {copy.spentIn.replace("{month}", monthName(month, locale))}
          {currency !== "BRL" && ` · ${currency}`}
        </span>
        <strong>{formatMoney(String(current.total), currency, locale)}</strong>
        <small>
          {ratio === null
            ? copy.noPreviousSpending
            : (sameDay
                ? ratio > 0
                  ? copy.spentAboveSameDay
                  : copy.spentBelowSameDay
                : ratio > 0
                  ? copy.spentAbove
                  : copy.spentBelow
              )
                .replace(
                  "{percent}",
                  new Intl.NumberFormat(locale, {
                    style: "percent",
                    maximumFractionDigits: 0,
                  }).format(Math.abs(ratio)),
                )
                .replace("{month}", monthName(previousMonth(month), locale))}
        </small>
      </div>
    );
  });
}

/** Categories of the month as a filter for the expense list; the chosen one
 * opens its subcategories. */
export function CategoryFilter({
  rows,
  month,
  filter,
  categories,
  locale,
  disabled,
  onSelect,
}: {
  rows: HistoryRow[];
  month: string;
  filter: Filter | undefined;
  categories: CategoryNode[];
  locale: Locale;
  disabled: boolean;
  onSelect: (filter: Filter | undefined) => void;
}) {
  const copy = messages[locale];
  return currencies(rows).map((currency) => {
    const entries = categoryComparison(rows, currency, month);
    if (!entries.length) return null;
    const money = (value: number) =>
      formatMoney(String(value), currency, locale);
    const total = entries.reduce((sum, row) => sum + row.current, 0);
    const line = (
      key: string,
      label: string,
      current: number,
      previous: number | null,
      chosen: boolean,
      next: Filter | undefined,
      child = false,
      swatch?: string,
    ) => {
      const ratio = previous === null ? null : change(current, previous);
      return (
        <li key={key} className={child ? "child" : undefined}>
          <button
            type="button"
            aria-pressed={chosen}
            disabled={disabled}
            onClick={() => onSelect(next)}
          >
            <span className="name">
              {swatch && (
                <i className={`swatch ${swatch}`} aria-hidden="true" />
              )}
              {label}
            </span>
            <span className="numeric">{money(current)}</span>
            <small
              className={
                ratio === null ? "" : ratio > 0 ? "up" : ratio < 0 ? "down" : ""
              }
            >
              {previous === null ? "" : percent(ratio, locale)}
            </small>
          </button>
        </li>
      );
    };
    return (
      <ul className="category-filter" key={currency}>
        {line("all", copy.allShort, total, null, !filter, undefined)}
        {entries.map((entry) => {
          const chosen = filter?.category === entry.category;
          return [
            line(
              entry.category,
              entry.category || copy.uncategorized,
              entry.current,
              entry.previous,
              chosen && filter?.subcategory === undefined,
              { category: entry.category },
              false,
              categorySwatch(categories, entry.category),
            ),
            ...(chosen
              ? entry.subcategories.map((sub) =>
                  line(
                    `${entry.category}/${sub.category}`,
                    sub.category || copy.noSubcategory,
                    sub.current,
                    sub.previous,
                    filter?.subcategory === sub.category,
                    { category: entry.category, subcategory: sub.category },
                    true,
                  ),
                )
              : []),
          ];
        })}
      </ul>
    );
  });
}

/** The filtered category this month, last month and on average over six. */
export function FilterStats({
  rows,
  month,
  filter,
  locale,
}: {
  rows: HistoryRow[];
  month: string;
  filter: Filter;
  locale: Locale;
}) {
  const copy = messages[locale];
  const spent = (currency: string, value: string) =>
    rows
      .filter(
        (row) =>
          row.currency === currency &&
          row.month === value &&
          row.category === filter.category &&
          (filter.subcategory === undefined ||
            (row.subcategory ?? "") === filter.subcategory),
      )
      .reduce((sum, row) => sum + Number(row.total), 0);
  return currencies(rows).map((currency) => {
    const money = (value: number) =>
      formatMoney(String(value), currency, locale);
    const last = previousMonth(month);
    const six = Array.from({ length: 6 }, (_, index) =>
      spent(currency, previousMonth(month, index + 1)),
    );
    return (
      <dl className="filter-stats" key={currency}>
        <div>
          <dt>{monthName(month, locale)}</dt>
          <dd>{money(spent(currency, month))}</dd>
        </div>
        <div>
          <dt>{monthName(last, locale)}</dt>
          <dd>{money(spent(currency, last))}</dd>
        </div>
        <div>
          <dt>{copy.sixMonthAverage}</dt>
          <dd>{money(six.reduce((sum, value) => sum + value, 0) / 6)}</dd>
        </div>
      </dl>
    );
  });
}
