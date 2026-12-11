import { useEffect, useState } from "react";
import { fetchAccountHistory, type AccountHistory } from "./account-history";
import { connectionLabel, visibleConnections } from "./connections";
import {
  formatMoney,
  formatReportedValue,
  messages,
  type Locale,
} from "./locale";
import type { Snapshot } from "./snapshot";
import { revealOnPhone, useWidth } from "./ui";

type Account = {
  id: string;
  type: string | null;
  balance: string | null;
  currency: string | null;
  observed_at: string;
  name: string | null;
  number_suffix: string | null;
  brand: string | null;
  level: string | null;
  credit_limit: string | null;
  available_credit: string | null;
  minimum_payment: string | null;
  due_date: string | null;
  close_date: string | null;
  disabled: boolean;
};
type AccountSnapshot = Snapshot & { accounts: Account[] };
/** An account with the connection it was reported through. */
type Row = Account & {
  item: string;
  institution: string;
  /** Short name; the institution and the last digits go in `detail`. */
  label: string;
  detail: string;
};

async function setDisabled(item: string, account: string, disabled: boolean) {
  const response = await fetch(`/api/accounts/${account}/disabled`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ item, disabled }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error();
}

async function loadSnapshot(item: string | undefined, signal: AbortSignal) {
  const query = item ? `?${new URLSearchParams({ item })}` : "";
  const response = await fetch(`/api/accounts${query}`, { signal });
  if (!response.ok) throw new Error();
  return (await response.json()) as AccountSnapshot;
}

/** Every account of every connection, grouped by kind, one shown in detail. */
export function AccountsView({ locale }: { locale: Locale }) {
  const copy = messages[locale];
  const [rows, setRows] = useState<Row[]>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<string>();
  const [histories, setHistories] = useState(
    new Map<string, AccountHistory | null>(),
  );
  // Changes made on this page, shown before the next reload.
  const [toggled, setToggled] = useState(new Map<string, boolean>());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    const request = new AbortController();
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(15000),
    ]);
    setError(false);
    void (async () => {
      const first = await loadSnapshot(undefined, signal);
      const connections = visibleConnections(first.connections);
      const snapshots = await Promise.all(
        connections.map((connection) => loadSnapshot(connection.id, signal)),
      );
      const number = new Intl.NumberFormat(locale);
      const next = snapshots.flatMap((snapshot, index) => {
        const connection = connections[index];
        const institution = connectionLabel(
          first.connections,
          connection,
          copy.connection,
          copy.syntheticDemo,
        );
        return snapshot.accounts.map((account, position) => {
          const kind =
            account.type === "BANK"
              ? copy.bankAccount
              : account.type === "CREDIT"
                ? copy.creditCard
                : copy.account;
          // Banks often name the account after themselves: say what it is instead.
          const own = (account.name ?? "").toLowerCase();
          const bank = institution.toLowerCase();
          const name =
            account.name && !bank.includes(own) && !own.includes(bank)
              ? account.name
              : account.name
                ? kind
                : `${kind} ${number.format(position + 1)}`;
          return {
            ...account,
            item: connection.id,
            institution,
            label: name,
            detail: account.number_suffix
              ? `${institution} · ${copy.accountEnding.replace("{digits}", account.number_suffix)}`
              : institution,
          };
        });
      });
      if (request.signal.aborted) return;
      setTruncated(snapshots.some((snapshot) => snapshot.truncated));
      setRows(next);
      // Sparklines and the detail chart share one history request per account.
      for (const row of next)
        void fetchAccountHistory(row.item, row.id, signal)
          .then((history) =>
            setHistories((current) => new Map(current).set(row.id, history)),
          )
          .catch(() => undefined);
    })().catch(() => {
      if (!request.signal.aborted) setError(true);
    });
    return () => request.abort();
  }, [retry, locale, copy]);

  const isDisabled = (row: Row) => toggled.get(row.id) ?? row.disabled;

  async function toggle(row: Row) {
    const disabled = !isDisabled(row);
    setBusy(true);
    setFailed(false);
    try {
      await setDisabled(row.item, row.id, disabled);
      setToggled((current) => new Map(current).set(row.id, disabled));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const groups = [
    {
      title: copy.bankAccounts,
      rows: (rows ?? []).filter((r) => !isDisabled(r) && r.type === "BANK"),
    },
    {
      title: copy.creditCards,
      rows: (rows ?? []).filter((r) => !isDisabled(r) && r.type === "CREDIT"),
    },
    {
      title: copy.otherAccounts,
      rows: (rows ?? []).filter(
        (r) => !isDisabled(r) && r.type !== "BANK" && r.type !== "CREDIT",
      ),
    },
    {
      title: copy.inactiveAccounts,
      rows: (rows ?? []).filter((r) => isDisabled(r)),
    },
  ].filter((group) => group.rows.length);
  const current =
    rows?.find((row) => row.id === selected) ?? groups[0]?.rows[0];

  return (
    <main className="frame accounts-view" aria-busy={!rows && !error}>
      <div className="intro page-intro">
        <h1>{copy.accounts}</h1>
      </div>
      {!rows && !error && <p role="status">{copy.loadingAccounts}</p>}
      {error && (
        <p role="alert">
          {copy.accountsError}{" "}
          <button type="button" onClick={() => setRetry((value) => value + 1)}>
            {copy.reload}
          </button>
        </p>
      )}
      {rows && !rows.length && <p className="empty">{copy.noAccounts}</p>}
      {rows && current && (
        <div className="split-layout">
          <nav className="account-list" aria-label={copy.accounts}>
            {groups.map((group) => (
              <section key={group.title}>
                <h2>{group.title}</h2>
                <ul>
                  {group.rows.map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        aria-current={row.id === current.id || undefined}
                        onClick={() => {
                          setSelected(row.id);
                          revealOnPhone("account-detail");
                        }}
                      >
                        <span className="account-name">
                          <strong>{row.label}</strong>
                          <small>{row.detail}</small>
                        </span>
                        <Sparkline
                          history={histories.get(row.id)}
                          tone={
                            isDisabled(row)
                              ? "off"
                              : row.type === "CREDIT"
                                ? "debt"
                                : "on"
                          }
                        />
                        <span
                          className={
                            row.type === "CREDIT" && !isDisabled(row)
                              ? "numeric debt"
                              : "numeric"
                          }
                        >
                          {formatReportedValue(
                            row.balance,
                            locale,
                            row.currency,
                          )}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {truncated && <p className="hint">{copy.accountLimit}</p>}
          </nav>
          <AccountDetail
            key={current.id}
            row={current}
            history={histories.get(current.id)}
            disabled={isDisabled(current)}
            busy={busy}
            failed={failed}
            onToggle={() => void toggle(current)}
            locale={locale}
          />
        </div>
      )}
    </main>
  );
}

const HEIGHT = 220;
const PAD = { top: 10, right: 8, bottom: 22, left: 52 };

/** Balances oldest first, as numbers; observations without one are skipped. */
function points(history: AccountHistory | null | undefined) {
  return (history?.observations ?? [])
    .filter((row) => row.balance !== null)
    .map((row) => ({ at: row.observed_at, value: Number(row.balance) }))
    .reverse();
}

function Sparkline({
  history,
  tone,
}: {
  history: AccountHistory | null | undefined;
  tone: "on" | "debt" | "off";
}) {
  const values = points(history).map((point) => point.value);
  if (values.length < 2) return <span className="sparkline" />;
  const low = Math.min(...values);
  const span = Math.max(...values) - low || 1;
  const d = values
    .map(
      (value, index) =>
        `${index ? "L" : "M"}${((index / (values.length - 1)) * 96 + 2).toFixed(1)},${(22 - ((value - low) / span) * 20).toFixed(1)}`,
    )
    .join("");
  return (
    <svg
      className={`sparkline ${tone}`}
      viewBox="0 0 100 24"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function AccountDetail({
  row,
  history,
  disabled,
  busy,
  failed,
  onToggle,
  locale,
}: {
  row: Row;
  history: AccountHistory | null | undefined;
  disabled: boolean;
  busy: boolean;
  failed: boolean;
  onToggle: () => void;
  locale: Locale;
}) {
  const copy = messages[locale];
  const [expanded, setExpanded] = useState<AccountHistory | null>();
  const [plot, width] = useWidth(560);
  const [hover, setHover] = useState<number>();
  const observed = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const day = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
  const date = (value: string) => day.format(new Date(`${value}T00:00:00Z`));
  const money = (value: string) =>
    formatMoney(value, row.currency ?? "BRL", locale);
  const shown = expanded ?? history;
  const series = points(shown);
  const facts = [
    row.due_date && copy.creditDue.replace("{date}", date(row.due_date)),
    row.close_date && copy.creditCloses.replace("{date}", date(row.close_date)),
    row.minimum_payment &&
      copy.creditMinimum.replace("{amount}", money(row.minimum_payment)),
    row.credit_limit && `${copy.creditLimit} ${money(row.credit_limit)}`,
    row.available_credit &&
      copy.creditAvailable.replace("{amount}", money(row.available_credit)),
    [row.brand, row.level].filter(Boolean).join(" "),
  ].filter(Boolean);

  const values = series.map((point) => point.value);
  const low = Math.min(0, ...values);
  const high = Math.max(1, ...values);
  const t0 = series.length ? Date.parse(series[0].at) : 0;
  const t1 = series.length ? Date.parse(series.at(-1)!.at) : 1;
  const x = (at: string) =>
    PAD.left +
    ((Date.parse(at) - t0) / (t1 - t0 || 1)) * (width - PAD.left - PAD.right);
  const y = (value: number) =>
    PAD.top +
    ((high - value) / (high - low || 1)) * (HEIGHT - PAD.top - PAD.bottom);
  const compact = new Intl.NumberFormat(locale, { notation: "compact" });

  return (
    <section className="account-detail" aria-labelledby="account-detail">
      <span className="eyebrow">{row.detail}</span>
      <h2 id="account-detail">{row.label}</h2>
      <strong className="account-balance">
        {formatReportedValue(row.balance, locale, row.currency)}
      </strong>
      <p className="hint">
        {copy.accountReportedAt.replace(
          "{date}",
          observed.format(new Date(row.observed_at)),
        )}
        {facts.length > 0 && <> · {facts.join(" · ")}</>}
      </p>
      <label className="switch">
        <input
          type="checkbox"
          role="switch"
          checked={!disabled}
          disabled={busy}
          onChange={onToggle}
        />
        {copy.accountUse}
      </label>
      {failed && <p role="alert">{copy.accountToggleError}</p>}

      <h3>{copy.accountHistory}</h3>
      {history === undefined && <p role="status">{copy.loadingHistory}</p>}
      {history === null && <p>{copy.noHistory}</p>}
      {series.length > 1 && (
        <div className="plot" ref={plot}>
          <svg
            viewBox={`0 0 ${width} ${HEIGHT}`}
            role="img"
            aria-label={`${copy.accountHistory}: ${observed.format(new Date(series[0].at))} ${money(String(series[0].value))}, ${observed.format(new Date(series.at(-1)!.at))} ${money(String(series.at(-1)!.value))}`}
            onMouseLeave={() => setHover(undefined)}
            onMouseMove={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              const at = ((event.clientX - box.left) / box.width) * width;
              // The observation nearest to the pointer.
              let best = 0;
              series.forEach((point, index) => {
                if (
                  Math.abs(x(point.at) - at) < Math.abs(x(series[best].at) - at)
                )
                  best = index;
              });
              setHover(best);
            }}
          >
            {[low, (low + high) / 2, high].map((tick) => (
              <g key={tick} className="grid">
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={y(tick)}
                  y2={y(tick)}
                />
                <text x={PAD.left - 6} y={y(tick)} dy="0.32em">
                  {compact.format(tick)}
                </text>
              </g>
            ))}
            <path
              className={`line ${row.type === "CREDIT" ? "debt" : "total"}`}
              d={series
                .map(
                  (point, index) =>
                    `${index ? "L" : "M"}${x(point.at)},${y(point.value)}`,
                )
                .join("")}
            />
            {hover !== undefined && series[hover] && (
              <>
                <line
                  className="crosshair"
                  x1={x(series[hover].at)}
                  x2={x(series[hover].at)}
                  y1={PAD.top}
                  y2={HEIGHT - PAD.bottom}
                />
                <circle
                  className="dot total"
                  cx={x(series[hover].at)}
                  cy={y(series[hover].value)}
                  r={4}
                />
              </>
            )}
            {[series[0], series.at(-1)!].map((point, index) => (
              <text
                key={point.at}
                className="axis"
                x={x(point.at)}
                y={HEIGHT - 6}
                style={{ textAnchor: index ? "end" : "start" }}
              >
                {day.format(new Date(point.at))}
              </text>
            ))}
          </svg>
          {hover !== undefined && series[hover] && (
            <div
              className="plot-tooltip"
              style={{
                left: `${(x(series[hover].at) / width) * 100}%`,
                transform:
                  hover > series.length / 2 ? "translateX(-100%)" : undefined,
              }}
            >
              <b>{observed.format(new Date(series[hover].at))}</b>
              <span>{money(String(series[hover].value))}</span>
            </div>
          )}
        </div>
      )}
      {shown && shown.observations.length > 0 && (
        <>
          <div className="table-wrap">
            <table aria-labelledby="account-detail">
              <thead>
                <tr>
                  <th scope="col">{copy.observedAt}</th>
                  <th scope="col" className="numeric">
                    {copy.balance}
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.observations.map((entry) => (
                  <tr key={entry.observed_at}>
                    <td>
                      <time dateTime={entry.observed_at}>
                        {observed.format(new Date(entry.observed_at))}
                      </time>
                    </td>
                    <td className="numeric">
                      {formatReportedValue(
                        entry.balance,
                        locale,
                        entry.currency,
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {shown.truncated &&
            (expanded ? (
              <p className="hint">{copy.expandedHistoryLimit}</p>
            ) : (
              <button
                type="button"
                onClick={() =>
                  void fetchAccountHistory(
                    row.item,
                    row.id,
                    AbortSignal.timeout(8000),
                    200,
                  )
                    .then(setExpanded)
                    .catch(() => undefined)
                }
              >
                {copy.expandHistory}
              </button>
            ))}
        </>
      )}
    </section>
  );
}
