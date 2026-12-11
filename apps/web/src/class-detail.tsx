import type { CSSProperties } from "react";
import {
  PERIOD_LABELS,
  PERIODS,
  type InvestmentReturnsData,
} from "./investment-returns";
import {
  InvestedArea,
  MonthlyReturns,
  type ClassChoice,
} from "./investments-summary";
import { formatMoney, messages, type Locale } from "./locale";
import type { InvestedPoint } from "./spending-overview";

type Row = InvestmentReturnsData["rows"][number];

/** One investment class: its value and share, its returns against the CDI by
 * period and month by month, how its value moved, and its positions. */
export function ClassDetail({
  choice,
  history,
  returns,
  month,
  locale,
}: {
  choice: ClassChoice;
  history: InvestedPoint[];
  returns?: InvestmentReturnsData;
  month: string;
  locale: Locale;
}) {
  const copy = messages[locale];
  const percent = (value: string | number | null | undefined, digits = 2) =>
    value == null
      ? "—"
      : new Intl.NumberFormat(locale, {
          style: "percent",
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(Number(value));
  const ofCdi = (value: string | null, cdi: string | null) =>
    // A share of the CDI only reads well for a gain over a positive CDI.
    value === null || cdi === null || !(Number(cdi) > 0) || Number(value) < 0
      ? "—"
      : percent(Number(value) / Number(cdi), 0);
  const money = (value: number | string) =>
    formatMoney(String(value), choice.currency, locale);

  // Value and share at the month shown, as in the class list.
  const own = history.filter((row) => row.currency === choice.currency);
  const shown =
    [...new Set(own.map((row) => row.month))]
      .sort()
      .filter((value) => value <= month)
      .at(-1) ?? "";
  const atMonth = own.filter((row) => row.month === shown);
  const total = atMonth.reduce((sum, row) => sum + Number(row.total), 0);
  const value = atMonth
    .filter((row) => row.key === choice.key)
    .reduce((sum, row) => sum + Number(row.total), 0);
  const monthName = shown
    ? new Intl.DateTimeFormat(locale, {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(new Date(`${shown}-01T00:00:00Z`))
    : "";

  // Returns are in BRL: a class row is followed by its positions.
  const brl = choice.currency === "BRL" ? returns : undefined;
  let classRow: Row | undefined;
  const positions: Row[] = [];
  let inside = false;
  for (const row of brl?.rows ?? []) {
    if (row.kind === "class") {
      inside = row.key === choice.key;
      if (inside) classRow = row;
    } else if (row.kind === "position" && inside) positions.push(row);
  }

  return (
    <div className="class-detail">
      <dl className="class-facts">
        <div>
          <dt>{copy.classValue.replace("{month}", monthName)}</dt>
          <dd>{money(value)}</dd>
        </div>
        <div>
          <dt>{copy.classShare}</dt>
          <dd>{percent(total > 0 ? value / total : null, 1)}</dd>
        </div>
        {classRow && (
          <div>
            <dt>{copy.returnsTile}</dt>
            <dd>
              {percent(classRow.returns["12m"])}
              <small>
                {copy.returnsOfCdi.replace(
                  "{percent}",
                  ofCdi(classRow.returns["12m"], classRow.cdi["12m"]),
                )}
              </small>
            </dd>
          </div>
        )}
      </dl>

      {classRow && brl ? (
        <>
          <div className="table-wrap">
            <table className="class-returns">
              <thead>
                <tr>
                  <td />
                  {PERIODS.map((period) => (
                    <th key={period} scope="col" className="numeric">
                      {copy[PERIOD_LABELS[period]]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">
                    <i className={`swatch ${choice.swatch}`} aria-hidden />
                    {choice.name}
                  </th>
                  {PERIODS.map((period) => (
                    <td key={period} className="numeric">
                      {percent(classRow.returns[period])}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">
                    <i className="swatch line-cdi" aria-hidden />
                    {copy.returnsCdi}
                  </th>
                  {PERIODS.map((period) => (
                    <td key={period} className="numeric">
                      {percent(classRow.cdi[period])}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">{copy.ofCdiColumn}</th>
                  {PERIODS.map((period) => (
                    <td key={period} className="numeric">
                      {ofCdi(classRow.returns[period], classRow.cdi[period])}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>

          <section aria-labelledby="class-monthly">
            <h3 id="class-monthly">{copy.classMonthly}</h3>
            <MonthlyReturns
              data={brl}
              locale={locale}
              selected={month}
              line={{
                key: choice.key,
                name: choice.name,
                swatch: choice.swatch,
              }}
            />
          </section>
        </>
      ) : (
        <p className="hint">{copy.classNoReturns}</p>
      )}

      <section
        aria-labelledby="class-evolution"
        // The area chart draws in the first series colour: here, the class's.
        style={
          {
            "--s1": `var(--s${choice.swatch.slice("series-".length)})`,
          } as CSSProperties
        }
      >
        <h3 id="class-evolution">{copy.investedEvolution}</h3>
        <InvestedArea
          rows={own.filter((row) => row.key === choice.key)}
          locale={locale}
          selected={month}
        />
      </section>

      {positions.length > 0 && (
        <section aria-labelledby="class-positions">
          <h3 id="class-positions">{copy.classPositions}</h3>
          <div className="table-wrap">
            <table className="class-positions">
              <thead>
                <tr>
                  <th scope="col">{copy.position}</th>
                  <th scope="col" className="numeric">
                    {copy.amount}
                  </th>
                  <th scope="col" className="numeric">
                    {copy.periodMonth}
                  </th>
                  <th scope="col" className="numeric">
                    {copy.period12m}
                  </th>
                  <th scope="col" className="numeric">
                    {copy.ofCdiColumn}
                  </th>
                </tr>
              </thead>
              <tbody>
                {positions.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">{row.name}</th>
                    <td className="numeric">{money(row.value)}</td>
                    <td className="numeric">{percent(row.returns.month)}</td>
                    <td className="numeric">{percent(row.returns["12m"])}</td>
                    <td className="numeric">
                      {ofCdi(row.returns["12m"], row.cdi["12m"])}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">{copy.classPositionsHint}</p>
        </section>
      )}
    </div>
  );
}
