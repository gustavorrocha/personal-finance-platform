import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { AccountsView } from "./accounts";
import { CategoriesView, categoryPath, type CategoryNode } from "./categories";
import { connectionLabel, visibleConnections } from "./connections";
import {
  InvestmentsView,
  MonthlyInvestmentPositions,
  type MonthlyPosition,
} from "./investments";
import {
  ExpenseDialog,
  type DialogExpense,
  type RuleScope,
} from "./expense-dialog";
import {
  CategoryFilter,
  FilterStats,
  SpendingTotal,
  type Filter,
} from "./spending-filter";
import { CashFlow, MonthPace, ReturnsTile, type DailyRow } from "./insights";
import {
  ClassMix,
  InvestedArea,
  MonthlyReturns,
  MonthReturnTile,
  type ClassChoice,
} from "./investments-summary";
import { ClassDetail } from "./class-detail";
import { ManualExpenses } from "./manual-expenses";
import { SavingsBoxSuggestions } from "./savings-suggestions";
import { SyncControl } from "./sync-control";
import { AllocationPlanner } from "./allocation-view";
import { Choice, Dialog, Icon, Menu, Toast, Help, revealOnPhone } from "./ui";
import {
  previousMonth,
  type HistoryRow,
  type InvestmentRow,
} from "./spending-history";
import {
  CategoryChart,
  Commitments,
  type CommitmentRow,
  type InstallmentRow,
  NetWorthTile,
  type NetWorthRow,
  CategoryMonthsTable,
  InvestmentComparison,
  InvestedEvolution,
  type InvestedGap,
  type InvestedPoint,
  InvestedTotal,
  type InvestedRow,
  MonthlyComparison,
  MonthOverview,
} from "./spending-overview";
import {
  InvestmentReturns,
  type InvestmentReturnsData,
} from "./investment-returns";
import {
  TransactionDetailCell,
  type TransactionDetails,
} from "./transaction-details";
import {
  deviceLocale,
  formatDate,
  formatMoney,
  LANGUAGE_KEY,
  messages,
  monthChoices,
  readLanguagePreference,
  type LanguagePreference,
} from "./locale";
import "./style.css";

type Connection = {
  id: string;
  is_demo: boolean;
  latest_month: string;
  institution?: string | null;
};
type Total = {
  currency: string;
  bucket: string | null;
  total: string;
  entries: string | number;
};
type Expense = TransactionDetails & {
  id: string;
  item: string;
  date: string;
  currency: string;
  amount: string;
  merchant: string;
  category: string;
  subcategory?: string;
  category_id?: string;
  category_rule?:
    "" | "transaction" | "merchant" | "mcc" | "provider" | "manual";
  provider_category_id?: string;
  status?: "POSTED" | "PENDING";
};
const RECENT_ROWS = 10;
type Review = Omit<Expense, "category"> & {
  operation?: string;
  decision: "" | "include" | "exclude";
};
type Spending = {
  connections: Connection[];
  selected: Connection | null;
  month: string | null;
  totals: Total[];
  history?: HistoryRow[];
  investments?: InvestmentRow[];
  invested_history?: InvestedPoint[];
  invested_gaps?: InvestedGap[];
  invested_returns?: InvestmentReturnsData;
  chart_month?: string | null;
  invested?: InvestedRow[];
  commitments?: CommitmentRow[];
  installments?: InstallmentRow[];
  net_worth?: NetWorthRow[];
  investment_positions?: MonthlyPosition[];
  investment_connections?: Connection[];
  daily?: DailyRow[];
  expenses: Expense[];
  has_more_expenses?: boolean;
  reviews: Review[];
  receipts?: (Review & { category?: string })[];
  categories: CategoryNode[];
};

const years = Array.from(
  { length: 2148 - 1970 + 1 },
  (_, index) => 2148 - index,
);

const VIEWS = [
  "overview",
  "spending",
  "pending",
  "investments",
  "accounts",
  "categories",
] as const;
type View = (typeof VIEWS)[number];
// Views built from the spending API (filtered by connection and month).
const DATA_VIEWS: View[] = ["overview", "spending", "pending", "investments"];
const TITLES = {
  overview: "overviewView",
  spending: "title",
  pending: "pendingView",
  investments: "investments",
  accounts: "accounts",
  categories: "categories",
} as const;

const THEME_KEY = "finance-theme";
type Theme = "light" | "dark";

// No saved theme means the stylesheet follows the system setting.
function readTheme(): Theme | undefined {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // Without storage the theme still follows the system.
  }
  return undefined;
}

function currentView(): View {
  const view = window.location.hash.slice(1);
  return VIEWS.find((value) => value === view) ?? "overview";
}

function App() {
  const [view, setView] = useState(currentView);
  const [preference, setPreference] = useState(readLanguagePreference);
  const locale =
    preference === "device" ? deviceLocale(navigator.languages) : preference;
  const [item, setItem] = useState("all");
  const [month, setMonth] = useState("");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [data, setData] = useState<Spending>();
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<
    "loadError" | "saveError" | "reviewError"
  >();
  const [notice, setNotice] = useState<"saved" | "reviewSaved">();
  const [suggesting, setSuggesting] = useState(false);
  const [attempted, setAttempted] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<{
    entry: DialogExpense;
    editable: boolean;
  }>();
  const [filter, setFilter] = useState<Filter>();
  // Pending queue: the item in focus and the answer picked for it.
  const [focus, setFocus] = useState<string>();
  // The investment class whose details are open.
  const [investmentClass, setInvestmentClass] = useState<ClassChoice>();
  const [choice, setChoice] = useState<{
    id: string;
    value: "include" | "exclude";
  }>();
  // A filter picked together with another month, applied once that month loads.
  const nextFilter = useRef<Filter>(undefined);
  const [expanded, setExpanded] = useState(false);
  const [suggestionStatus, setSuggestionStatus] = useState<
    "suggestionsReady" | "noSuggestions" | "suggestionsUnavailable"
  >();
  const copy = messages[locale];
  const number = new Intl.NumberFormat(locale);
  const [activeYear, activeMonth] = (month || data?.month || "").split("-");

  const [theme, setTheme] = useState(readTheme);
  const [menuOpen, setMenuOpen] = useState(false);
  const [choosingConnection, setChoosingConnection] = useState(false);

  useEffect(() => {
    const switchView = () => {
      setView(currentView());
      setMenuOpen(false);
    };
    window.addEventListener("hashchange", switchView);
    return () => window.removeEventListener("hashchange", switchView);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = `${copy[TITLES[view]]} | ${copy.brand}`;
  }, [locale, copy, view]);

  useEffect(() => {
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  }, [theme]);

  function changeTheme(value: Theme) {
    setTheme(value);
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch {
      // The current session can still switch themes.
    }
  }
  // ponytail: read once per render; if the system flips while no theme is
  // saved, the page follows at once but the switch catches up on the next render.
  const shownTheme =
    theme ??
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  function changeLanguage(value: LanguagePreference) {
    setPreference(value);
    try {
      if (value === "device") localStorage.removeItem(LANGUAGE_KEY);
      else localStorage.setItem(LANGUAGE_KEY, value);
    } catch {
      // The current session can still switch languages.
    }
  }

  useEffect(() => {
    // Categories shows the month's spending beside each category.
    if (!DATA_VIEWS.includes(view) && view !== "categories") return;
    const request = new AbortController();
    const query = new URLSearchParams();
    if (item) query.set("item", item);
    if (month) query.set("month", month);
    if (search) query.set("search", search);
    if (page > 1) query.set("page", String(page));
    if (filter) {
      query.set("category", filter.category);
      if (filter.subcategory !== undefined)
        query.set("subcategory", filter.subcategory);
    }
    setLoading(true);
    setError(undefined);
    void fetch(`/api/spending?${query}`, { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const spending = (await response.json()) as Spending;
        if (!request.signal.aborted) setData(spending);
      })
      .catch(() => {
        if (!request.signal.aborted) setError("loadError");
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => request.abort();
  }, [item, month, search, page, revision, view, filter]);

  useEffect(() => {
    setFilter(nextFilter.current);
    setExpanded(nextFilter.current !== undefined);
    nextFilter.current = undefined;
    setAttempted([]);
    setSuggestions({});
    setSuggestionStatus(undefined);
  }, [item, month]);

  const eligible = (data?.expenses ?? []).filter(
    (row) =>
      row.status !== "PENDING" &&
      !row.category &&
      row.merchant &&
      !attempted.includes(row.id),
  );
  const candidates = eligible
    .filter((row) => row.item === eligible[0]?.item)
    .slice(0, 4);
  const hasProposals = data?.expenses.some(
    (row) => !row.category && suggestions[row.id],
  );

  async function requestSuggestions() {
    if (!data?.selected || !candidates.length) return;
    const transactions = candidates.map((row) => row.id);
    const source = candidates[0].item;
    setSuggesting(true);
    setSuggestionStatus(undefined);
    try {
      const response = await fetch("/api/spending/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: source, transactions }),
        signal: AbortSignal.timeout(65000),
      });
      if (!response.ok) throw new Error();
      const result = (await response.json()) as {
        suggestions: { id: string; category: string }[];
      };
      setSuggestions((current) => ({
        ...current,
        ...Object.fromEntries(
          result.suggestions.map(({ id, category }) => [id, category]),
        ),
      }));
      setAttempted((current) => [...current, ...transactions]);
      setSuggestionStatus(
        result.suggestions.length ? "suggestionsReady" : "noSuggestions",
      );
    } catch {
      setSuggestionStatus("suggestionsUnavailable");
    } finally {
      setSuggesting(false);
    }
  }

  async function save(
    path: "rules" | "reviews",
    entry: Pick<Expense, "id" | "item">,
    change:
      | { category: string | null; scope: RuleScope }
      | { decision: "include" | "exclude" | "reset" },
  ) {
    if (!data?.selected) return false;
    setSaving(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const response = await fetch(`/api/spending/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: entry.item,
          transaction: entry.id,
          ...change,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error();
      setNotice(path === "rules" ? "saved" : "reviewSaved");
      setRevision((value) => value + 1);
      setSelected(undefined);
      return true;
    } catch {
      setError(path === "rules" ? "saveError" : "reviewError");
      return false;
    } finally {
      setSaving(false);
    }
  }

  const history = data?.history ?? [];
  // Spending of the selected month by category and "category/subcategory".
  const spendingCurrency = history.some((row) => row.currency === "BRL")
    ? "BRL"
    : (history[0]?.currency ?? "BRL");
  const categorySpending = new Map<string, number>();
  for (const row of history) {
    if (row.month !== data?.month || row.currency !== spendingCurrency)
      continue;
    for (const key of [
      row.category,
      ...(row.subcategory ? [`${row.category}/${row.subcategory}`] : []),
    ])
      categorySpending.set(
        key,
        (categorySpending.get(key) ?? 0) + Number(row.total),
      );
  }
  const investments = data?.investments ?? [];
  const invested = data?.invested ?? [];
  const combined = data?.selected?.id === "all";
  const hasImportedConnections = data?.connections.some(
    (connection) => !connection.is_demo,
  );
  const connections = visibleConnections(data?.connections ?? []);
  const connectionLabels = new Map(
    data?.connections.map((connection) => [
      connection.id,
      connectionLabel(
        data.connections,
        connection,
        copy.connection,
        copy.syntheticDemo,
      ),
    ]),
  );
  // Real connections a manual expense can belong to.
  const manualConnections = (data?.connections ?? [])
    .filter((connection) => !connection.is_demo)
    .map((connection) => ({
      id: connection.id,
      label: connectionLabels.get(connection.id) ?? connection.id,
    }));
  const chosenConnection =
    item === "all" && !hasImportedConnections
      ? (data?.selected?.id ?? "")
      : item;
  const chosenConnectionRow = connections.find(
    (connection) => connection.id === chosenConnection,
  );
  const chosenConnectionLabel =
    chosenConnection === "all"
      ? copy.allShort
      : chosenConnectionRow?.is_demo
        ? copy.syntheticDemo
        : (connectionLabels.get(chosenConnection) ?? "");
  const categories = data?.categories ?? [];
  // Keep showing the last result while a new one loads, so the page does not jump.
  const ready = Boolean(data) && error !== "loadError";
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const dismissToast = useCallback(() => {
    setNotice(undefined);
    setError((current) => (current === "loadError" ? current : undefined));
  }, []);
  const showAll = expanded || Boolean(search) || Boolean(filter);
  const visibleExpenses = showAll
    ? (data?.expenses ?? [])
    : (data?.expenses ?? []).slice(0, RECENT_ROWS);
  const receipts = data?.receipts ?? [];
  const pendingReceipts = receipts.filter((row) => !row.decision);
  const decidedReceipts = receipts.filter((row) => row.decision);
  const pendingReviews = data?.reviews.filter((row) => !row.decision) ?? [];
  const decidedReviews = data?.reviews.filter((row) => row.decision) ?? [];
  const pendingCount = pendingReviews.length + pendingReceipts.length;
  const queue = [
    ...pendingReviews.map((entry) => ({ kind: "debit" as const, entry })),
    ...pendingReceipts.map((entry) => ({ kind: "receipt" as const, entry })),
  ].sort((a, b) => b.entry.date.localeCompare(a.entry.date));
  const current = queue.find((row) => row.entry.id === focus) ?? queue[0];
  const picked = choice?.id === current?.entry.id ? choice?.value : undefined;
  const entryTitle = (entry: Review) =>
    entry.description || entry.merchant || entry.operation || copy.unavailable;

  async function confirmCurrent() {
    if (!current || !picked) return;
    const { kind, entry } = current;
    if (!(await save("reviews", entry, { decision: picked }))) return;
    // Counted debits and refunds need a category: ask for it right away.
    if (picked === "include")
      setSelected({
        entry:
          kind === "receipt" ? { ...entry, amount: `-${entry.amount}` } : entry,
        editable: true,
      });
    const next = queue[queue.indexOf(current) + 1] ?? queue[0];
    setFocus(next && next !== current ? next.entry.id : undefined);
  }
  const today = new Date().toLocaleDateString("en-CA");
  const uncategorized =
    data?.totals
      .filter((row) => row.bucket === "")
      .reduce((sum, row) => sum + Number(row.entries), 0) ?? 0;

  function receiptTable(rows: (Review & { category?: string })[]) {
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">{copy.date}</th>
              <th scope="col">{copy.transactionDetails}</th>
              <th scope="col" className="numeric">
                {copy.amount}
              </th>
              <th scope="col">{copy.reviewAction}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <time dateTime={entry.date}>
                    {formatDate(entry.date, locale)}
                  </time>
                </td>
                <TransactionDetailCell
                  entry={entry}
                  locale={locale}
                  compact
                  onOpen={() =>
                    setSelected({
                      entry: { ...entry, amount: `-${entry.amount}` },
                      editable: entry.decision === "include",
                    })
                  }
                  connection={
                    combined ? connectionLabels.get(entry.item) : undefined
                  }
                />
                <td className="numeric">
                  {formatMoney(entry.amount, entry.currency, locale)}
                  {entry.decision === "include" && (
                    <div>
                      <small>
                        {entry.category
                          ? entry.subcategory
                            ? `${entry.category} › ${entry.subcategory}`
                            : entry.category
                          : copy.uncategorized}
                      </small>
                    </div>
                  )}
                </td>
                <td>
                  <div className="review-actions">
                    {entry.decision !== "include" && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={async () => {
                          // Counted refunds need a subcategory: ask for it right away.
                          if (
                            await save("reviews", entry, {
                              decision: "include",
                            })
                          )
                            setSelected({
                              entry: { ...entry, amount: `-${entry.amount}` },
                              editable: true,
                            });
                        }}
                      >
                        {copy.countAsRefund}
                      </button>
                    )}
                    {entry.decision !== "exclude" && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void save("reviews", entry, { decision: "exclude" })
                        }
                      >
                        {copy.notRefund}
                      </button>
                    )}
                    {entry.decision && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void save("reviews", entry, { decision: "reset" })
                        }
                      >
                        {copy.resetReview}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  function reviewTable(rows: Review[]) {
    return (
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">{copy.date}</th>
              <th scope="col">{copy.transactionDetails}</th>
              <th scope="col">{copy.amount}</th>
              <th scope="col">{copy.reviewStatus}</th>
              <th scope="col">{copy.reviewAction}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((entry) => (
              <tr key={entry.id}>
                <td>
                  <time dateTime={entry.date}>
                    {formatDate(entry.date, locale)}
                  </time>
                </td>
                <TransactionDetailCell
                  entry={entry}
                  locale={locale}
                  compact
                  onOpen={() => setSelected({ entry, editable: false })}
                  connection={
                    combined ? connectionLabels.get(entry.item) : undefined
                  }
                />
                <td>{formatMoney(entry.amount, entry.currency, locale)}</td>
                <td>
                  {entry.decision === "include"
                    ? copy.reviewIncluded
                    : entry.decision === "exclude"
                      ? copy.reviewExcluded
                      : copy.reviewPending}
                </td>
                <td>
                  <div
                    className="review-actions"
                    role="group"
                    aria-label={
                      entry.description ||
                      entry.merchant ||
                      entry.operation ||
                      copy.unavailable
                    }
                  >
                    {entry.decision !== "include" && (
                      <button
                        disabled={saving}
                        type="button"
                        onClick={async () => {
                          // Ask for the category right away; the row leaves the backlog.
                          if (
                            await save("reviews", entry, {
                              decision: "include",
                            })
                          )
                            setSelected({ entry, editable: true });
                        }}
                      >
                        {copy.includeExpense}
                      </button>
                    )}
                    {entry.decision !== "exclude" && (
                      <button
                        disabled={saving}
                        type="button"
                        onClick={() =>
                          void save("reviews", entry, {
                            decision: "exclude",
                          })
                        }
                      >
                        {copy.excludeExpense}
                      </button>
                    )}
                    {entry.decision && (
                      <button
                        disabled={saving}
                        type="button"
                        onClick={() =>
                          void save("reviews", entry, {
                            decision: "reset",
                          })
                        }
                      >
                        {copy.resetReview}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar" data-open={menuOpen || undefined}>
        <div className="sidebar-head">
          <span className="brand">{copy.brand}</span>
          <button
            type="button"
            className="menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="sidebar-body"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {copy.menu}
          </button>
        </div>
        <div className="sidebar-body" id="sidebar-body">
          <nav aria-label={copy.dashboardViews}>
            {VIEWS.map((value) => (
              <a
                key={value}
                href={`#${value}`}
                aria-current={view === value ? "page" : undefined}
              >
                {copy[TITLES[value]]}
                {value === "pending" && pendingCount > 0 && (
                  <span className="count">{number.format(pendingCount)}</span>
                )}
              </a>
            ))}
          </nav>
          <div className="sidebar-foot">
            <SyncControl locale={locale} onUpdated={reload} />
            <Choice
              label={copy.theme}
              value={shownTheme}
              onChange={changeTheme}
              options={[
                {
                  value: "light",
                  label: (
                    <>
                      <Icon name="sun" />
                      {copy.themeLight}
                    </>
                  ),
                },
                {
                  value: "dark",
                  label: (
                    <>
                      <Icon name="moon" />
                      {copy.themeDark}
                    </>
                  ),
                },
              ]}
            />
            <Choice<LanguagePreference>
              label={copy.language}
              value={locale}
              onChange={changeLanguage}
              options={[
                { value: "pt-BR", label: "Português", lang: "pt-BR" },
                { value: "en-US", label: "English", lang: "en" },
              ]}
            />
            <button
              type="button"
              className="sidebar-item"
              disabled={saving || suggesting || !data?.connections.length}
              onClick={() => setChoosingConnection(true)}
            >
              <Icon name="plug" />
              <span>{copy.connections}</span>
              <small>{chosenConnectionLabel}</small>
              <Icon name="chevron" />
            </button>
            <small className="private">{copy.workspace}</small>
          </div>
        </div>
      </aside>
      <div className="content">
        <Dialog
          open={choosingConnection}
          title={copy.connection}
          closeLabel={copy.close}
          onClose={() => setChoosingConnection(false)}
        >
          <label>
            {copy.connection}
            <select
              value={chosenConnection}
              onChange={(event) => {
                setItem(event.target.value);
                setLoading(true);
                setMonth(month || data?.month || "");
                setPage(1);
                setNotice(undefined);
                setChoosingConnection(false);
              }}
              disabled={saving || suggesting || !data?.connections.length}
            >
              {hasImportedConnections && (
                <option value="all">{copy.allConnections}</option>
              )}
              {!data?.connections.length && (
                <option value="">{copy.selectConnection}</option>
              )}
              {connections.map((connection) => (
                <option key={connection.id} value={connection.id}>
                  {connection.is_demo
                    ? copy.syntheticDemo
                    : connectionLabels.get(connection.id)}
                </option>
              ))}
            </select>
          </label>
        </Dialog>
        {view === "categories" && (
          <CategoriesView
            locale={locale}
            spending={categorySpending}
            month={data?.month ?? ""}
            currency={spendingCurrency}
          />
        )}
        <Toast
          message={
            notice
              ? copy[notice]
              : error && error !== "loadError"
                ? copy[error]
                : undefined
          }
          tone={notice ? "info" : "error"}
          closeLabel={copy.close}
          onDone={dismissToast}
        />
        <ExpenseDialog
          key={selected?.entry.id}
          entry={selected?.entry}
          editable={selected?.editable ?? false}
          categories={categories}
          locale={locale}
          connection={
            selected && combined
              ? connectionLabels.get(selected.entry.item)
              : undefined
          }
          saving={saving}
          suggestion={selected ? suggestions[selected.entry.id] : undefined}
          onSave={(category, scope) => {
            if (selected)
              void save("rules", selected.entry, { category, scope });
          }}
          onDismissSuggestion={() => {
            if (!selected) return;
            setSuggestions((current) => ({
              ...current,
              [selected.entry.id]: "",
            }));
          }}
          onClose={() => setSelected(undefined)}
        />
        {view === "accounts" && <AccountsView locale={locale} />}
        {DATA_VIEWS.includes(view) && loading && data && (
          <p className="frame refresh-status" role="status">
            {copy.refreshing}
          </p>
        )}
        <main
          className={loading && data ? "frame refreshing" : "frame"}
          hidden={!DATA_VIEWS.includes(view)}
          aria-busy={loading}
        >
          <div className="intro">
            <div>
              <h1 className="visually-hidden">{copy[TITLES[view]]}</h1>
              <div className="period" role="group" aria-label={copy.month}>
                <button
                  type="button"
                  className="step"
                  aria-label={copy.previousMonth}
                  disabled={
                    saving ||
                    suggesting ||
                    !data?.selected ||
                    !activeYear ||
                    !activeMonth
                  }
                  onClick={() => {
                    setPage(1);
                    setMonth(previousMonth(`${activeYear}-${activeMonth}`, 1));
                  }}
                >
                  <span aria-hidden="true">‹</span>
                </button>
                <label>
                  <span className="visually-hidden">{copy.month}</span>
                  <select
                    value={activeMonth || ""}
                    disabled={
                      saving ||
                      suggesting ||
                      loading ||
                      !data?.selected ||
                      !activeYear
                    }
                    onChange={(event) => {
                      setPage(1);
                      setMonth(`${activeYear}-${event.target.value}`);
                    }}
                  >
                    {!activeMonth && <option value="">—</option>}
                    {monthChoices(locale).map(({ value, label }) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span className="visually-hidden">{copy.year}</span>
                  <select
                    value={activeYear}
                    disabled={
                      saving ||
                      suggesting ||
                      loading ||
                      !data?.selected ||
                      !activeMonth
                    }
                    onChange={(event) => {
                      setPage(1);
                      setMonth(`${event.target.value}-${activeMonth}`);
                    }}
                  >
                    {!activeYear && <option value="">—</option>}
                    {years.map((year) => (
                      <option key={year}>{year}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="step"
                  aria-label={copy.nextMonth}
                  disabled={
                    saving ||
                    suggesting ||
                    !data?.selected ||
                    !activeYear ||
                    !activeMonth
                  }
                  onClick={() => {
                    setPage(1);
                    setMonth(previousMonth(`${activeYear}-${activeMonth}`, -1));
                  }}
                >
                  <span aria-hidden="true">›</span>
                </button>
              </div>
            </div>
          </div>
          {error === "loadError" && (
            <p role="alert">
              {copy[error]}{" "}
              <button type="button" onClick={() => setRevision((n) => n + 1)}>
                {copy.reload}
              </button>
            </p>
          )}
          {loading && !data && <p role="status">{copy.loading}</p>}
          {ready && !data?.selected && (
            <p className="empty">
              {data?.connections.length
                ? copy.selectForSpending
                : copy.noExpenses}
            </p>
          )}
          {ready &&
            data?.selected &&
            (view === "overview" || view === "spending") &&
            !history.some((row) => row.month === data.month) && (
              <p className="empty">{copy.noSpending}</p>
            )}
          {ready && data?.selected && view === "overview" && (
            <>
              <MonthOverview
                rows={history}
                month={data.month ?? ""}
                locale={locale}
              >
                <NetWorthTile
                  accounts={data.net_worth ?? []}
                  invested={invested}
                  upcoming={data.commitments ?? []}
                  locale={locale}
                />
                {data.invested_returns && (
                  <ReturnsTile data={data.invested_returns} locale={locale} />
                )}
              </MonthOverview>
              {pendingCount > 0 && (
                <section
                  className="panel pending-summary"
                  aria-labelledby="pending-summary"
                >
                  <div>
                    <h2 id="pending-summary">{copy.pendingTitle}</h2>
                    <ul>
                      {pendingReviews.length > 0 && (
                        <li>
                          {number.format(pendingReviews.length)}{" "}
                          {copy.pendingDebits}
                        </li>
                      )}
                      {pendingReceipts.length > 0 && (
                        <li>
                          {number.format(pendingReceipts.length)}{" "}
                          {copy.pendingReceipts}
                        </li>
                      )}
                    </ul>
                  </div>
                  <a className="button-link" href="#pending">
                    {copy.reviewNow}
                  </a>
                </section>
              )}
              <div className="chart-grid">
                <section className="panel" aria-labelledby="month-pace">
                  <h2 id="month-pace">{copy.paceTitle}</h2>
                  <MonthPace
                    rows={data.daily ?? []}
                    month={data.month ?? ""}
                    today={today}
                    locale={locale}
                  />
                </section>
                <section className="panel" aria-labelledby="cash-flow">
                  <h2 id="cash-flow">{copy.cashFlowTitle}</h2>
                  <Help label={copy.howItWorks}>{copy.cashFlowHelp}</Help>
                  <CashFlow
                    history={history}
                    investments={investments}
                    month={data.month ?? ""}
                    end={data.chart_month ?? data.month ?? ""}
                    locale={locale}
                    disabled={saving || suggesting}
                    onSelect={(value) => {
                      setPage(1);
                      setMonth(value);
                    }}
                  />
                </section>
              </div>
            </>
          )}
          {ready && data?.selected && view === "spending" && (
            <>
              <div className="spending-head">
                <SpendingTotal
                  rows={history}
                  month={data.month ?? ""}
                  locale={locale}
                />
                <section className="panel" aria-labelledby="monthly-comparison">
                  <h2 id="monthly-comparison" className="visually-hidden">
                    {copy.monthlyComparison}
                  </h2>
                  <MonthlyComparison
                    rows={history}
                    month={data.month ?? ""}
                    end={data.chart_month ?? data.month ?? ""}
                    locale={locale}
                    disabled={saving || suggesting}
                    onSelect={(value) => {
                      setPage(1);
                      setMonth(value);
                    }}
                  />
                </section>
              </div>
              <div className="split-layout spending-split">
                <section aria-labelledby="categories">
                  <h2 id="categories">{copy.categories}</h2>
                  <p className="hint">{copy.categoryFilterHint}</p>
                  {uncategorized > 0 && (
                    <p>
                      <button
                        type="button"
                        className="link-button"
                        disabled={saving || suggesting}
                        onClick={() => {
                          setFilter({ category: "" });
                          setPage(1);
                          setExpanded(true);
                          document
                            .getElementById("expenses")
                            ?.scrollIntoView({ behavior: "smooth" });
                        }}
                      >
                        {number.format(uncategorized)} {copy.awaitingCategory}
                      </button>
                    </p>
                  )}
                  <CategoryFilter
                    rows={history}
                    month={data.month ?? ""}
                    filter={filter}
                    locale={locale}
                    disabled={saving || suggesting}
                    onSelect={(next) => {
                      setFilter(next);
                      setPage(1);
                      if (next) setExpanded(true);
                    }}
                  />
                </section>
                <section className="expenses-pane" aria-labelledby="expenses">
                  <div className="panel-head">
                    <h2 id="expenses">
                      {filter
                        ? (filter.category || copy.uncategorized) +
                          (filter.subcategory !== undefined
                            ? ` › ${filter.subcategory || copy.noSubcategory}`
                            : "")
                        : copy.recentExpenses}
                    </h2>
                    {filter && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          setFilter(undefined);
                          setPage(1);
                        }}
                      >
                        {copy.clearFilter}
                      </button>
                    )}
                  </div>
                  {filter ? (
                    <FilterStats
                      rows={history}
                      month={data.month ?? ""}
                      filter={filter}
                      locale={locale}
                    />
                  ) : null}
                  <div className="expenses-tools">
                    <form
                      className="filters"
                      role="search"
                      onSubmit={(event) => {
                        event.preventDefault();
                        setPage(1);
                        setSearch(searchInput.trim());
                      }}
                    >
                      <input
                        type="search"
                        aria-label={copy.searchExpenses}
                        placeholder={copy.searchExpenses}
                        maxLength={120}
                        value={searchInput}
                        onChange={(event) => setSearchInput(event.target.value)}
                      />
                      <button type="submit">{copy.search}</button>
                    </form>
                    <ManualExpenses
                      launcher
                      locale={locale}
                      categories={categories}
                      connections={manualConnections}
                      onChange={() => setRevision((value) => value + 1)}
                    />
                  </div>
                  {(candidates.length > 0 || suggesting) && (
                    <button
                      type="button"
                      disabled={saving || suggesting}
                      onClick={() => void requestSuggestions()}
                    >
                      {suggesting ? copy.suggesting : copy.suggestCategories}
                    </button>
                  )}
                  {suggestionStatus &&
                    (suggestionStatus !== "suggestionsReady" ||
                      hasProposals) && (
                      <p role="status">{copy[suggestionStatus]}</p>
                    )}
                  <div className="table-wrap">
                    <table className="expense-table">
                      <thead>
                        <tr>
                          <th scope="col">{copy.date}</th>
                          <th scope="col">{copy.transactionDetails}</th>
                          <th scope="col">{copy.category}</th>
                          <th scope="col" className="numeric">
                            {copy.amount}
                          </th>
                          <th scope="col">
                            <span className="visually-hidden">
                              {copy.reviewAction}
                            </span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleExpenses.map((entry) => {
                          // Pending card purchases already count: they are editable too.
                          const open = () =>
                            setSelected({ entry, editable: true });
                          return (
                            <tr key={entry.id}>
                              <td>
                                <time dateTime={entry.date}>
                                  {formatDate(entry.date, locale)}
                                </time>
                              </td>
                              <TransactionDetailCell
                                entry={entry}
                                locale={locale}
                                compact
                                onOpen={open}
                                connection={
                                  combined
                                    ? connectionLabels.get(entry.item)
                                    : undefined
                                }
                              />
                              <td>
                                <button
                                  type="button"
                                  className={
                                    entry.category
                                      ? "category-chip"
                                      : "category-chip empty"
                                  }
                                  onClick={open}
                                  aria-label={copy.categoryFor(
                                    entry.merchant || copy.expense,
                                    formatDate(entry.date, locale),
                                  )}
                                >
                                  {entry.category
                                    ? entry.subcategory
                                      ? `${entry.category} › ${entry.subcategory}`
                                      : entry.category
                                    : copy.uncategorized}
                                </button>
                                {!entry.category && suggestions[entry.id] && (
                                  <div>
                                    <small>
                                      {copy.suggested} ·{" "}
                                      {categoryPath(
                                        categories,
                                        suggestions[entry.id],
                                      )}
                                    </small>
                                  </div>
                                )}
                              </td>
                              <td className="numeric">
                                {formatMoney(
                                  entry.amount,
                                  entry.currency,
                                  locale,
                                )}
                                {entry.status === "PENDING" && (
                                  <div>
                                    <small>{copy.pendingStatus}</small>
                                  </div>
                                )}
                              </td>
                              <td>
                                <Menu
                                  label={copy.moreActions}
                                  items={[
                                    {
                                      label: copy.expenseDetails,
                                      onSelect: open,
                                    },
                                    {
                                      label: copy.changeCategory,
                                      onSelect: open,
                                    },
                                    {
                                      label: copy.sameMerchant,
                                      disabled: !entry.merchant,
                                      onSelect: () => {
                                        setSearchInput(entry.merchant);
                                        setSearch(entry.merchant);
                                        setFilter(undefined);
                                        setPage(1);
                                      },
                                    },
                                    {
                                      label: copy.sameCategory,
                                      onSelect: () => {
                                        setFilter({
                                          category: entry.category,
                                          subcategory: entry.subcategory ?? "",
                                        });
                                        setPage(1);
                                      },
                                    },
                                  ]}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  {data.expenses.length === 0 && (
                    <p>{copy.noMatchingExpenses}</p>
                  )}
                  {!showAll && data.expenses.length > RECENT_ROWS && (
                    <button
                      type="button"
                      className="show-more"
                      onClick={() => setExpanded(true)}
                    >
                      {copy.showMore}
                    </button>
                  )}
                  {showAll && (page > 1 || data.has_more_expenses) && (
                    <div className="review-actions">
                      <button
                        type="button"
                        disabled={page === 1 || saving || suggesting}
                        onClick={() => setPage((value) => value - 1)}
                      >
                        {copy.previousPage}
                      </button>
                      <span>{number.format(page)}</span>
                      <button
                        type="button"
                        disabled={
                          !data.has_more_expenses ||
                          page >= 1000 ||
                          saving ||
                          suggesting
                        }
                        onClick={() => setPage((value) => value + 1)}
                      >
                        {copy.nextPage}
                      </button>
                    </div>
                  )}
                </section>
              </div>
              <section className="panel" aria-labelledby="category-chart">
                <h2 id="category-chart">{copy.categoryChart}</h2>
                <Help label={copy.howItWorks}>{copy.categoryChartHelp}</Help>
                <CategoryChart
                  rows={history}
                  month={data.month ?? ""}
                  end={data.chart_month ?? data.month ?? ""}
                  locale={locale}
                  disabled={saving || suggesting}
                  onSelect={(value) => {
                    setPage(1);
                    setMonth(value);
                  }}
                />
              </section>
              <section className="panel" aria-labelledby="upcoming">
                <h2 id="upcoming">{copy.upcomingTitle}</h2>
                <Help label={copy.howItWorks}>{copy.upcomingHelp}</Help>
                <Commitments
                  rows={data.commitments ?? []}
                  installments={data.installments ?? []}
                  locale={locale}
                  connection={
                    combined ? (item) => connectionLabels.get(item) : undefined
                  }
                />
              </section>
              <section className="panel" aria-labelledby="category-months">
                <h2 id="category-months">{copy.categoryMonths}</h2>
                <Help label={copy.howItWorks}>{copy.categoryMonthsHelp}</Help>
                <CategoryMonthsTable
                  rows={history}
                  month={data.month ?? ""}
                  end={data.chart_month ?? data.month ?? ""}
                  locale={locale}
                  disabled={saving || suggesting}
                  onSelect={(value, category, subcategory) => {
                    setPage(1);
                    if (value === data.month) {
                      setFilter({ category, subcategory });
                      setExpanded(true);
                    } else {
                      nextFilter.current = { category, subcategory };
                      setMonth(value);
                    }
                    document
                      .getElementById("expenses")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                />
              </section>
            </>
          )}
          {view === "pending" && (
            <>
              {ready && data?.selected && (
                <div className="split-layout pending-split">
                  <section aria-labelledby="queue">
                    <div className="panel-head">
                      <h2 id="queue">{copy.queueTitle}</h2>
                      <small>
                        {copy.queueItems.replace(
                          "{count}",
                          number.format(queue.length),
                        )}
                      </small>
                    </div>
                    {queue.length === 0 ? (
                      <p className="hint">{copy.queueEmpty}</p>
                    ) : (
                      <ul className="queue">
                        {queue.map((row) => (
                          <li key={row.entry.id}>
                            <button
                              type="button"
                              aria-current={row === current || undefined}
                              onClick={() => {
                                setFocus(row.entry.id);
                                revealOnPhone("queue-item");
                              }}
                            >
                              <span>
                                <strong>{entryTitle(row.entry)}</strong>
                                <small>
                                  {row.kind === "debit"
                                    ? copy.queueDebit
                                    : copy.queueReceipt}
                                  ,{" "}
                                  {new Intl.DateTimeFormat(locale, {
                                    day: "2-digit",
                                    month: "2-digit",
                                    timeZone: "UTC",
                                  }).format(
                                    new Date(`${row.entry.date}T00:00:00Z`),
                                  )}
                                </small>
                              </span>
                              <span className="numeric">
                                {formatMoney(
                                  row.entry.amount,
                                  row.entry.currency,
                                  locale,
                                )}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    {decidedReviews.length + decidedReceipts.length > 0 && (
                      <details className="more">
                        <summary>
                          {copy.decidedItems} (
                          {number.format(
                            decidedReviews.length + decidedReceipts.length,
                          )}
                          )
                        </summary>
                        {decidedReviews.length > 0 &&
                          reviewTable(decidedReviews)}
                        {decidedReceipts.length > 0 &&
                          receiptTable(decidedReceipts)}
                      </details>
                    )}
                    {data.reviews.length === 100 && (
                      <p className="hint">{copy.reviewLimit}</p>
                    )}
                  </section>
                  {current && (
                    <section
                      className="queue-detail"
                      aria-labelledby="queue-item"
                    >
                      <span className="eyebrow">
                        {current.kind === "debit"
                          ? copy.queueDebit
                          : copy.queueReceipt}
                        , {formatDate(current.entry.date, locale)}
                        {connectionLabels.get(current.entry.item) &&
                          ` · ${connectionLabels.get(current.entry.item)}`}
                      </span>
                      <h2 id="queue-item">{entryTitle(current.entry)}</h2>
                      <strong className="account-balance">
                        {formatMoney(
                          current.entry.amount,
                          current.entry.currency,
                          locale,
                        )}
                      </strong>
                      <button
                        type="button"
                        className="link"
                        onClick={() =>
                          setSelected({
                            entry:
                              current.kind === "receipt"
                                ? {
                                    ...current.entry,
                                    amount: `-${current.entry.amount}`,
                                  }
                                : current.entry,
                            editable: false,
                          })
                        }
                      >
                        {copy.expenseDetails}
                      </button>
                      <fieldset className="decision">
                        <legend>
                          {current.kind === "debit"
                            ? copy.debitQuestion
                            : copy.receiptQuestion}
                        </legend>
                        {(
                          [
                            [
                              "exclude",
                              current.kind === "debit"
                                ? copy.excludeExpenseChoice
                                : copy.notRefund,
                              current.kind === "debit"
                                ? copy.excludeExpenseHint
                                : copy.notRefundHint,
                            ],
                            [
                              "include",
                              current.kind === "debit"
                                ? copy.includeExpenseChoice
                                : copy.countAsRefund,
                              current.kind === "debit"
                                ? copy.includeExpenseHint
                                : copy.refundHint,
                            ],
                          ] as const
                        ).map(([value, label, hint]) => (
                          <label key={value}>
                            <input
                              type="radio"
                              name="decision"
                              value={value}
                              checked={picked === value}
                              onChange={() =>
                                setChoice({ id: current.entry.id, value })
                              }
                            />
                            <span>
                              <strong>{label}</strong>
                              <small>{hint}</small>
                            </span>
                          </label>
                        ))}
                      </fieldset>
                      <div className="actions">
                        <button
                          type="button"
                          className="primary"
                          disabled={!picked || saving}
                          onClick={() => void confirmCurrent()}
                        >
                          {copy.confirmNext}
                        </button>
                        <button
                          type="button"
                          disabled={queue.length < 2}
                          onClick={() =>
                            setFocus(
                              (queue[queue.indexOf(current) + 1] ?? queue[0])
                                .entry.id,
                            )
                          }
                        >
                          {copy.skip}
                        </button>
                      </div>
                      <Help label={copy.howItWorks}>
                        {current.kind === "debit"
                          ? copy.reviewHelp
                          : copy.receiptsHelp}
                      </Help>
                    </section>
                  )}
                </div>
              )}
              {ready && data?.selected && (
                <SavingsBoxSuggestions
                  locale={locale}
                  revision={revision}
                  categories={categories}
                  onChange={() => setRevision((value) => value + 1)}
                />
              )}
              {ready && data?.selected && (
                <ManualExpenses
                  locale={locale}
                  categories={categories}
                  connections={manualConnections}
                  onChange={() => setRevision((value) => value + 1)}
                />
              )}
            </>
          )}
          {ready && data?.selected && view === "investments" && (
            <>
              <div className="summary">
                <InvestedTotal
                  rows={invested}
                  history={data.invested_history ?? []}
                  month={data.month ?? ""}
                  locale={locale}
                />
                {data.invested_returns && (
                  <ReturnsTile
                    data={data.invested_returns}
                    locale={locale}
                    link={false}
                  />
                )}
                {data.invested_returns && (
                  <MonthReturnTile
                    data={data.invested_returns}
                    locale={locale}
                  />
                )}
              </div>
              <div className="chart-grid">
                {(data.invested_history ?? []).length > 0 && (
                  <section
                    className="panel"
                    aria-labelledby="invested-evolution"
                  >
                    <h2 id="invested-evolution">{copy.investedEvolution}</h2>
                    <InvestedArea
                      rows={data.invested_history ?? []}
                      locale={locale}
                    />
                  </section>
                )}
                {(data.invested_returns?.rows ?? []).length > 0 && (
                  <section
                    className="panel"
                    aria-labelledby="investment-returns"
                  >
                    <h2 id="investment-returns">{copy.investmentReturns}</h2>
                    <MonthlyReturns
                      data={data.invested_returns!}
                      locale={locale}
                    />
                  </section>
                )}
              </div>
              <div className="chart-grid">
                {(data.invested_history ?? []).length > 0 && (
                  <section
                    className="panel"
                    aria-labelledby="investment-classes"
                  >
                    <h2 id="investment-classes">{copy.investmentClasses}</h2>
                    <ClassMix
                      rows={data.invested_history ?? []}
                      month={data.month ?? ""}
                      locale={locale}
                      onSelect={setInvestmentClass}
                    />
                    <Dialog
                      open={investmentClass !== undefined}
                      title={investmentClass?.name ?? ""}
                      closeLabel={copy.close}
                      onClose={() => setInvestmentClass(undefined)}
                    >
                      {investmentClass && (
                        <ClassDetail
                          choice={investmentClass}
                          history={data.invested_history ?? []}
                          returns={data.invested_returns}
                          month={data.month ?? ""}
                          locale={locale}
                        />
                      )}
                    </Dialog>
                  </section>
                )}
                <AllocationPlanner locale={locale} />
              </div>
              {data.month && (
                <MonthlyInvestmentPositions
                  month={data.month}
                  positions={data.investment_positions ?? []}
                  connections={data.investment_connections ?? []}
                  locale={locale}
                />
              )}
              <details className="panel more">
                <summary>{copy.investmentDetails}</summary>
                {(data.invested_history ?? []).length > 0 && (
                  <section aria-labelledby="invested-evolution-detail">
                    <h2 id="invested-evolution-detail">
                      {copy.investedEvolution}
                    </h2>
                    <InvestedEvolution
                      rows={data.invested_history ?? []}
                      gaps={data.invested_gaps ?? []}
                      locale={locale}
                    />
                  </section>
                )}
                {(data.invested_returns?.rows ?? []).length > 0 && (
                  <section aria-labelledby="investment-returns-detail">
                    <h2 id="investment-returns-detail">
                      {copy.investmentReturns}
                    </h2>
                    <InvestmentReturns
                      data={data.invested_returns!}
                      locale={locale}
                    />
                  </section>
                )}
                {investments.length > 0 && (
                  <section aria-labelledby="investment-comparison">
                    <h2 id="investment-comparison">
                      {copy.investmentComparison}
                    </h2>
                    <InvestmentComparison
                      rows={investments}
                      month={data.month ?? ""}
                      end={data.chart_month ?? data.month ?? ""}
                      locale={locale}
                      disabled={saving || suggesting}
                      onSelect={(value) => {
                        setPage(1);
                        setMonth(value);
                      }}
                    />
                  </section>
                )}
              </details>
            </>
          )}
        </main>
        {view === "investments" && <InvestmentsView locale={locale} nested />}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
