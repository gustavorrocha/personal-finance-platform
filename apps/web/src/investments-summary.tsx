import { useState } from "react";
import type { InvestmentReturnsData } from "./investment-returns";
import { formatMoney, messages, type Locale } from "./locale";
import type { InvestedPoint } from "./spending-overview";
import { useWidth } from "./ui";

// Summary charts for the investments view; the detailed charts sit behind
// "Show details" under each of them.

const HEIGHT = 200;
const PAD = { top: 10, right: 8, bottom: 22, left: 52 };
// Same slots as the invested wealth chart, so a colour always means one class.
const SERIES = 6;

function monthName(month: string, locale: Locale, long = false) {
  return new Intl.DateTimeFormat(locale, {
    month: long ? "long" : "short",
    ...(long ? { year: "numeric" } : {}),
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}

/** Round gridline values from low to high, about four intervals. */
function gridlines(low: number, high: number) {
  const raw = (high - low) / 4 || 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * power).find((n) => n >= raw)!;
  // From a gridline at or below low to one at or above high: nothing is clipped.
  const values = [Math.floor(low / step) * step];
  while (values.at(-1)! < high)
    values.push(Number((values.at(-1)! + step).toFixed(10)));
  return values;
}

const currenciesOf = (rows: { currency: string }[]) =>
  [...new Set(rows.map((row) => row.currency))].sort();

/** Total invested at each month end, all classes summed. */
export function monthTotals(rows: InvestedPoint[], currency: string) {
  const totals = new Map<string, number>();
  for (const row of rows)
    if (row.currency === currency)
      totals.set(row.month, (totals.get(row.month) ?? 0) + Number(row.total));
  return [...totals]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, total]) => ({ month, total }));
}

/** Total invested over the months, as an area from zero. */
export function InvestedArea({
  rows,
  locale,
  selected,
  onSelect,
}: {
  rows: InvestedPoint[];
  locale: Locale;
  /** The month in view, marked on the chart; the latest one by default. */
  selected?: string;
  /** Clicking the chart shows the month under the pointer. */
  onSelect?: (month: string) => void;
}) {
  const copy = messages[locale];
  const [plot, width] = useWidth(520);
  const [hover, setHover] = useState<number>();
  return currenciesOf(rows).map((currency) => {
    const points = monthTotals(rows, currency);
    if (points.length < 2) return null;
    const money = (value: number) =>
      formatMoney(String(value), currency, locale);
    const ticks = gridlines(0, Math.max(1, ...points.map((p) => p.total)));
    const top = ticks.at(-1)!;
    const x = (index: number) =>
      PAD.left + (index / (points.length - 1)) * (width - PAD.left - PAD.right);
    const y = (value: number) =>
      HEIGHT - PAD.bottom - (value / top) * (HEIGHT - PAD.top - PAD.bottom);
    const line = points
      .map((p, index) => `${index ? "L" : "M"}${x(index)},${y(p.total)}`)
      .join("");
    const base = y(0);
    const every = width < 420 ? 2 : 1;
    const found = points.findIndex((p) => p.month === selected);
    const chosen = found < 0 ? points.length - 1 : found;
    const step = (width - PAD.left - PAD.right) / (points.length - 1);
    const first = points[0];
    const last = points.at(-1)!;
    return (
      <div className="plot" ref={plot} key={currency}>
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={`${copy.investedEvolution}: ${monthName(first.month, locale, true)} ${money(first.total)}, ${monthName(last.month, locale, true)} ${money(last.total)}`}
          className={onSelect ? "selectable" : undefined}
          onClick={() => {
            if (onSelect && hover !== undefined) onSelect(points[hover].month);
          }}
          onMouseLeave={() => setHover(undefined)}
          onMouseMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const at = ((event.clientX - box.left) / box.width) * width;
            const index = Math.round(
              ((at - PAD.left) / (width - PAD.left - PAD.right)) *
                (points.length - 1),
            );
            setHover(Math.max(0, Math.min(points.length - 1, index)));
          }}
        >
          {ticks.map((tick) => (
            <g key={tick} className="grid">
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text x={PAD.left - 6} y={y(tick)} dy="0.32em">
                {new Intl.NumberFormat(locale, { notation: "compact" }).format(
                  tick,
                )}
              </text>
            </g>
          ))}
          <rect
            className="selected-band"
            x={Math.max(PAD.left, x(chosen) - step / 2)}
            width={
              Math.min(width - PAD.right, x(chosen) + step / 2) -
              Math.max(PAD.left, x(chosen) - step / 2)
            }
            y={PAD.top}
            height={HEIGHT - PAD.top - PAD.bottom}
          />
          <path
            className="area"
            d={`${line}L${x(points.length - 1)},${base}L${x(0)},${base}Z`}
          />
          <path className="line total" d={line} />
          {points.map((p, index) =>
            index % every === 0 || index === chosen ? (
              <text
                key={p.month}
                className={index === chosen ? "axis current" : "axis"}
                x={x(index)}
                y={HEIGHT - 6}
              >
                {monthName(p.month, locale)}
              </text>
            ) : null,
          )}
          <circle
            className="dot total"
            cx={x(hover ?? chosen)}
            cy={y(points[hover ?? chosen].total)}
            r={4}
          />
        </svg>
        {hover !== undefined && (
          <div
            className="plot-tooltip"
            style={{
              left: `${(x(hover) / width) * 100}%`,
              transform:
                hover > points.length / 2 ? "translateX(-100%)" : undefined,
            }}
          >
            <b>{monthName(points[hover].month, locale, true)}</b>
            <span>{money(points[hover].total)}</span>
          </div>
        )}
      </div>
    );
  });
}

/** Return of each calendar month, from cumulative returns: the month's end over
 * the previous month's end. The first month is skipped: it starts mid-month. */
export function monthlyReturns(
  series: InvestmentReturnsData["series"],
  kind: "portfolio" | "cdi" | "class",
  key = "",
) {
  const values =
    series.lines.find(
      (line) => line.kind === kind && (kind !== "class" || line.key === key),
    )?.values ?? [];
  const ends = series.days
    .map((day, index) => ({ month: day.slice(0, 7), index }))
    .filter(
      ({ month, index }) => series.days[index + 1]?.slice(0, 7) !== month,
    );
  const result: { month: string; value: number | null }[] = [];
  for (let k = 1; k < ends.length; k++) {
    const end = values[ends[k].index];
    const start = values[ends[k - 1].index];
    result.push({
      month: ends[k].month,
      value:
        end === null ||
        start === null ||
        end === undefined ||
        start === undefined
          ? null
          : (1 + Number(end)) / (1 + Number(start)) - 1,
    });
  }
  return result;
}

/** The portfolio's (or one class's) return each month as bars, the CDI's as a line. */
export function MonthlyReturns({
  data,
  locale,
  line,
  selected,
  onSelect,
}: {
  data: InvestmentReturnsData;
  locale: Locale;
  /** One class instead of the whole portfolio. */
  line?: { key: string; name: string; swatch: string };
  /** The month in view, marked on the chart; the latest one by default. */
  selected?: string;
  /** Clicking a bar shows that month. */
  onSelect?: (month: string) => void;
}) {
  const copy = messages[locale];
  const [plot, width] = useWidth(520);
  const [hover, setHover] = useState<number>();
  const portfolio = monthlyReturns(
    data.series,
    line ? "class" : "portfolio",
    line?.key,
  ).slice(-12);
  const cdi = new Map(
    monthlyReturns(data.series, "cdi").map((row) => [row.month, row.value]),
  );
  const label = line?.name ?? copy.returnsPortfolio;
  const swatch = line?.swatch ?? "series-1";
  if (!portfolio.some((row) => row.value !== null)) return null;
  const percent = (value: number | null | undefined, digits = 1) =>
    value == null
      ? "—"
      : new Intl.NumberFormat(locale, {
          style: "percent",
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(value);
  const all = [
    ...portfolio.map((row) => row.value ?? 0),
    ...portfolio.map((row) => cdi.get(row.month) ?? 0),
  ];
  const ticks = gridlines(Math.min(0, ...all), Math.max(0.001, ...all));
  const low = ticks[0];
  const high = ticks.at(-1)!;
  const slot = (width - PAD.left - PAD.right) / portfolio.length;
  const cx = (index: number) => PAD.left + slot * (index + 0.5);
  const y = (value: number) =>
    PAD.top + ((high - value) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  const bar = Math.min(28, slot * 0.6);
  const cdiLine = portfolio
    .map((row, index) => {
      const value = cdi.get(row.month);
      return value == null
        ? ""
        : `${index ? "L" : "M"}${cx(index)},${y(value)}`;
    })
    .join("");
  const every = width < 420 ? 2 : 1;
  const found = portfolio.findIndex((row) => row.month === selected);
  const chosen = found < 0 ? portfolio.length - 1 : found;
  return (
    <>
      <ul className="legend">
        <li>
          <i className={`swatch ${swatch}`} aria-hidden="true" />
          {label}
        </li>
        <li>
          <i className="swatch line-cdi" aria-hidden="true" />
          {copy.returnsCdi}
        </li>
      </ul>
      <div className="plot" ref={plot}>
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={portfolio
            .map(
              (row) =>
                `${monthName(row.month, locale, true)}: ${label} ${percent(row.value)}, ${copy.returnsCdi} ${percent(cdi.get(row.month))}`,
            )
            .join("; ")}
          className={onSelect ? "selectable" : undefined}
          onClick={() => {
            if (onSelect && hover !== undefined)
              onSelect(portfolio[hover].month);
          }}
          onMouseLeave={() => setHover(undefined)}
          onMouseMove={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            const at = ((event.clientX - box.left) / box.width) * width;
            const index = Math.floor((at - PAD.left) / slot);
            setHover(Math.max(0, Math.min(portfolio.length - 1, index)));
          }}
        >
          {ticks.map((tick) => (
            <g key={tick} className="grid">
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(tick)}
                y2={y(tick)}
              />
              <text x={PAD.left - 6} y={y(tick)} dy="0.32em">
                {percent(tick)}
              </text>
            </g>
          ))}
          <rect
            className="selected-band"
            x={cx(chosen) - slot / 2}
            width={slot}
            y={PAD.top}
            height={HEIGHT - PAD.top - PAD.bottom}
          />
          {portfolio.map((row, index) =>
            row.value === null ? null : (
              <rect
                key={row.month}
                className={`bar ${swatch}`}
                x={cx(index) - bar / 2}
                y={y(Math.max(0, row.value))}
                width={bar}
                height={Math.abs(y(row.value) - y(0))}
                opacity={hover === undefined || hover === index ? 1 : 0.55}
              />
            ),
          )}
          <path className="line cdi" d={cdiLine} />
          {portfolio.map((row, index) =>
            index % every === 0 || index === chosen ? (
              <text
                key={row.month}
                className={index === chosen ? "axis current" : "axis"}
                x={cx(index)}
                y={HEIGHT - 6}
              >
                {monthName(row.month, locale)}
              </text>
            ) : null,
          )}
        </svg>
        {hover !== undefined && (
          <div
            className="plot-tooltip"
            style={{
              left: `${(cx(hover) / width) * 100}%`,
              transform:
                hover > portfolio.length / 2 ? "translateX(-100%)" : undefined,
            }}
          >
            <b>{monthName(portfolio[hover].month, locale, true)}</b>
            <span>
              {label}: {percent(portfolio[hover].value, 2)}
            </span>
            <span>
              {copy.returnsCdi}: {percent(cdi.get(portfolio[hover].month), 2)}
            </span>
          </div>
        )}
      </div>
    </>
  );
}

export type ClassChoice = {
  key: string;
  name: string;
  swatch: string;
  currency: string;
};

/** How the money invested at the month's end splits across classes. */
/** Each class's colour, as in the class bar: classes by name, unclassified last,
 * and past the sixth the shared "other" colour. */
export function classSwatches(rows: InvestedPoint[]) {
  const names = new Map(rows.map((row) => [row.key, row.name]));
  const ranked = [...names.keys()].sort(
    (a, b) =>
      Number(!a) - Number(!b) ||
      (names.get(a) ?? "").localeCompare(names.get(b) ?? ""),
  );
  return new Map(
    ranked.map((key, index) => [
      key,
      `series-${Math.min(index, SERIES - 1) + 1}`,
    ]),
  );
}

export function ClassMix({
  rows,
  month,
  locale,
  onSelect,
}: {
  rows: InvestedPoint[];
  month: string;
  locale: Locale;
  /** Opens one class's details; a slot folding several classes is not a choice. */
  onSelect?: (choice: ClassChoice) => void;
}) {
  const copy = messages[locale];
  const label = (row: { key: string; name: string }) =>
    row.key ? row.name : copy.unclassifiedInvestment;
  const percent = new Intl.NumberFormat(locale, {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return currenciesOf(rows).map((currency) => {
    const own = rows.filter((row) => row.currency === currency);
    const shown =
      [...new Set(own.map((row) => row.month))]
        .sort()
        .filter((value) => value <= month)
        .at(-1) ?? "";
    // Fixed order (classes by name, unclassified last), as in the history chart.
    const names = new Map(own.map((row) => [row.key, label(row)]));
    const ranked = [...names.keys()].sort(
      (a, b) =>
        Number(!a) - Number(!b) ||
        (names.get(a) ?? "").localeCompare(names.get(b) ?? ""),
    );
    const slots = new Map<
      number,
      { name: string; total: number; keys: Set<string> }
    >();
    for (const row of own.filter((entry) => entry.month === shown)) {
      const index = Math.min(ranked.indexOf(row.key), SERIES - 1);
      const name =
        index === SERIES - 1 && ranked.length > SERIES
          ? copy.otherComponents
          : label(row);
      const slot = slots.get(index) ?? { name, total: 0, keys: new Set() };
      slot.total += Number(row.total);
      slot.keys.add(row.key);
      slots.set(index, slot);
    }
    const items = [...slots.entries()]
      .filter(([, slot]) => slot.total !== 0)
      .sort(([, a], [, b]) => b.total - a.total);
    const sum = items.reduce((total, [, slot]) => total + slot.total, 0);
    if (!items.length || sum <= 0) return null;
    return (
      <div className="class-mix" key={currency}>
        <div className="spend-bar class-bar" aria-hidden="true">
          {items.map(([index, slot]) => (
            <i
              key={index}
              className={`swatch series-${index + 1}`}
              style={{ flexGrow: Math.max(0, slot.total) }}
              title={`${slot.name}: ${formatMoney(String(slot.total), currency, locale)} (${percent.format(slot.total / sum)})`}
              onClick={
                onSelect && slot.keys.size === 1
                  ? () =>
                      onSelect({
                        key: [...slot.keys][0],
                        name: slot.name,
                        swatch: `series-${index + 1}`,
                        currency,
                      })
                  : undefined
              }
            />
          ))}
        </div>
        <dl className="breakdown">
          {items.map(([index, slot]) => (
            <div key={index}>
              <dt>
                <i
                  className={`swatch series-${index + 1}`}
                  aria-hidden="true"
                />
                {onSelect && slot.keys.size === 1 ? (
                  <button
                    type="button"
                    className="class-pick"
                    onClick={() =>
                      onSelect({
                        key: [...slot.keys][0],
                        name: slot.name,
                        swatch: `series-${index + 1}`,
                        currency,
                      })
                    }
                  >
                    {slot.name}
                  </button>
                ) : (
                  slot.name
                )}
              </dt>
              <dd>
                {formatMoney(String(slot.total), currency, locale)}
                <small>{percent.format(slot.total / sum)}</small>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  });
}

/** The portfolio's return in the month of the returns' end date, next to the CDI's. */
export function MonthReturnTile({
  data,
  locale,
}: {
  data: InvestmentReturnsData;
  locale: Locale;
}) {
  const copy = messages[locale];
  const row = data.rows.find((entry) => entry.kind === "portfolio");
  const value = row?.returns.month;
  if (!row || value == null) return null;
  const percent = (number: string) =>
    new Intl.NumberFormat(locale, {
      style: "percent",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(number));
  const name = new Intl.DateTimeFormat(locale, {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${data.end.slice(0, 7)}-01T00:00:00Z`));
  return (
    <div>
      <span>{copy.monthReturn.replace("{month}", name)}</span>
      <strong>{percent(value)}</strong>
      {data.cdi.month != null && (
        <small>
          {copy.monthCdi.replace("{percent}", percent(data.cdi.month))}
        </small>
      )}
    </div>
  );
}
