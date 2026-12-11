import { useEffect, useState, type FormEvent } from "react";
import { InvestmentClasses } from "./investment-classes";
import { formatMoney, messages, type Locale } from "./locale";
import { revealOnPhone } from "./ui";

export type CategoryNode = {
  id: string;
  parent_id: string | null;
  name: string;
};

/** Top-level categories in name order, each with its subcategories. */
export function categoryTree(nodes: CategoryNode[]) {
  return nodes
    .filter((node) => !node.parent_id)
    .map((top) => ({
      ...top,
      children: nodes.filter((node) => node.parent_id === top.id),
    }));
}

/** A top-level category keeps one colour everywhere: its place in name order, so a
 * month with a different ranking does not repaint it. Past the eighth, grey. */
export function categorySwatch(nodes: CategoryNode[], name: string) {
  const index = nodes
    .filter((node) => !node.parent_id)
    .map((node) => node.name)
    .indexOf(name);
  return index >= 0 && index < 8 ? `series-${index + 1}` : "other";
}

/** "Category / Subcategory", or the category name alone. */
export function categoryPath(nodes: CategoryNode[], id: string): string {
  const node = nodes.find((entry) => entry.id === id);
  const parent = nodes.find((entry) => entry.id === node?.parent_id);
  return node ? (parent ? `${parent.name} / ${node.name}` : node.name) : "";
}

async function send(
  method: "POST" | "PUT" | "DELETE",
  path: string,
  body?: object,
) {
  const response = await fetch(`/api/spending/categories${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(String(response.status));
}

/** Spending of one month by category name, and by "category/subcategory". */
export type CategorySpending = Map<string, number>;

export function CategoriesView({
  locale,
  spending,
  month,
  currency,
}: {
  locale: Locale;
  spending: CategorySpending;
  /** The month the amounts belong to, for the column heading. */
  month: string;
  currency: string;
}) {
  const copy = messages[locale];
  const [nodes, setNodes] = useState<CategoryNode[]>();
  const [archived, setArchived] = useState<CategoryNode[]>([]);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [status, setStatus] = useState<
    | "categoriesError"
    | "categorySaveError"
    | "categorySaved"
    | "restoreParentFirst"
  >();

  useEffect(() => {
    const request = new AbortController();
    void fetch("/api/spending/categories", { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = (await response.json()) as {
          categories: CategoryNode[];
        };
        setNodes(result.categories);
      })
      .catch(() => {
        if (!request.signal.aborted) setStatus("categoriesError");
      });
    void fetch("/api/spending/categories/archived", { signal: request.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        const result = (await response.json()) as {
          categories: CategoryNode[];
        };
        setArchived(result.categories);
      })
      .catch(() => undefined);
    return () => request.abort();
  }, [revision]);

  async function change(action: () => Promise<void>) {
    setBusy(true);
    setStatus(undefined);
    try {
      await action();
      setStatus("categorySaved");
      setRevision((value) => value + 1);
    } catch (error) {
      setStatus(
        (error as Error).message === "409"
          ? "restoreParentFirst"
          : "categorySaveError",
      );
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>, id?: string) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "").trim();
    const parent = String(form.get("parent") ?? "") || null;
    if (!name) return;
    const target = event.currentTarget;
    void change(async () => {
      await (id
        ? send("PUT", `/${id}`, { name, parent })
        : send("POST", "", { name, parent }));
      if (!id) target.reset();
    });
  }

  function archive(node: CategoryNode) {
    if (
      !window.confirm(copy.archiveCategoryConfirm.replace("{name}", node.name))
    )
      return;
    void change(() => send("DELETE", `/${node.id}`));
  }

  function restore(node: CategoryNode) {
    void change(() => send("POST", `/${node.id}/restore`));
  }

  const tree = categoryTree(nodes ?? []);
  // "new": the form for a new top-level category; otherwise a category id.
  const current =
    selected === "new"
      ? undefined
      : ((nodes ?? []).find((node) => node.id === selected) ?? tree[0]);
  const parent = (nodes ?? []).find((node) => node.id === current?.parent_id);
  const children = current
    ? (nodes ?? []).filter((node) => node.parent_id === current.id)
    : [];
  const amount = (node: CategoryNode) => {
    const top = (nodes ?? []).find((entry) => entry.id === node.parent_id);
    const value = spending.get(top ? `${top.name}/${node.name}` : node.name);
    return value ? formatMoney(String(value), currency, locale) : "–";
  };
  const monthName = month
    ? new Intl.DateTimeFormat(locale, {
        month: "long",
        timeZone: "UTC",
      }).format(new Date(`${month}-01T00:00:00Z`))
    : "";

  function line(node: CategoryNode, isChild: boolean) {
    const active = node.id === current?.id;
    return (
      <tr
        key={node.id}
        className={isChild ? "category-child" : "category-top"}
        aria-selected={active}
      >
        <th scope="row">
          <button
            type="button"
            className="category-pick"
            aria-current={active || undefined}
            onClick={() => {
              setSelected(node.id);
              revealOnPhone("category-editor");
            }}
          >
            {!isChild && (
              <i
                className={`swatch ${categorySwatch(nodes ?? [], node.name)}`}
                aria-hidden="true"
              />
            )}
            {node.name}
          </button>
        </th>
        <td className="numeric">{amount(node)}</td>
      </tr>
    );
  }

  return (
    <main className="frame categories-view" aria-busy={!nodes}>
      <div className="intro categories-intro">
        <h1>{copy.categories}</h1>
        <button
          type="button"
          className="primary"
          onClick={() => setSelected("new")}
        >
          {copy.newCategory}
        </button>
      </div>
      {status && <p role="status">{copy[status]}</p>}
      <div className="category-layout">
        <div>
          <div className="table-wrap">
            <table className="category-tree">
              <thead>
                <tr>
                  <th scope="col">{copy.category}</th>
                  <th scope="col" className="numeric">
                    {monthName}
                  </th>
                </tr>
              </thead>
              <tbody>
                {tree.map((top) => [
                  line(top, false),
                  ...top.children.map((child) => line(child, true)),
                ])}
              </tbody>
            </table>
          </div>
          {archived.length > 0 && (
            <details className="more archived-categories">
              <summary>
                {copy.archivedCategories.replace(
                  "{count}",
                  String(archived.length),
                )}
              </summary>
              <ul>
                {archived.map((node) => (
                  <li key={node.id}>
                    {categoryPath([...(nodes ?? []), ...archived], node.id)}
                    <button
                      type="button"
                      className="link"
                      disabled={busy}
                      onClick={() => restore(node)}
                    >
                      {copy.restoreCategory}
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <aside className="category-editor" aria-labelledby="category-editor">
          {current ? (
            <>
              <span className="eyebrow">{copy.editCategoryTitle}</span>
              <h2 id="category-editor">{current.name}</h2>
              <form
                key={`${current.id}-${current.name}-${current.parent_id}`}
                onSubmit={(event) => save(event, current.id)}
              >
                <label>
                  {copy.categoryName}
                  <input
                    name="name"
                    defaultValue={current.name}
                    maxLength={60}
                    required
                    disabled={busy}
                  />
                </label>
                {parent ? (
                  <label>
                    {copy.parentCategory}
                    <select
                      name="parent"
                      defaultValue={current.parent_id ?? ""}
                      disabled={busy}
                    >
                      <option value="">{copy.topLevelCategory}</option>
                      {tree.map((top) => (
                        <option key={top.id} value={top.id}>
                          {top.name}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <input type="hidden" name="parent" value="" />
                )}
                <div className="actions">
                  <button type="submit" className="primary" disabled={busy}>
                    {copy.saveCategory}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => archive(current)}
                  >
                    {copy.archiveCategory}
                  </button>
                </div>
              </form>
              {!parent && (
                <section aria-labelledby="category-children">
                  <h3 id="category-children">{copy.subcategories}</h3>
                  <ul className="category-children">
                    {children.map((child) => (
                      <li key={child.id}>
                        {child.name}
                        <button
                          type="button"
                          className="link"
                          onClick={() => setSelected(child.id)}
                        >
                          {copy.editCategory}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <form
                    className="category-add"
                    onSubmit={(event) => save(event)}
                  >
                    <label>
                      {copy.newSubcategory}
                      <input
                        name="name"
                        maxLength={60}
                        required
                        disabled={busy}
                      />
                    </label>
                    <input type="hidden" name="parent" value={current.id} />
                    <button type="submit" disabled={busy}>
                      {copy.addCategory}
                    </button>
                  </form>
                </section>
              )}
            </>
          ) : (
            nodes && (
              <>
                <h2 id="category-editor">{copy.newCategory}</h2>
                <form
                  className="category-add"
                  onSubmit={(event) => save(event)}
                >
                  <label>
                    {copy.categoryName}
                    <input
                      name="name"
                      maxLength={60}
                      required
                      disabled={busy}
                    />
                  </label>
                  <input type="hidden" name="parent" value="" />
                  <button type="submit" className="primary" disabled={busy}>
                    {copy.addCategory}
                  </button>
                </form>
              </>
            )
          )}
        </aside>
      </div>
      <InvestmentClasses locale={locale} />
    </main>
  );
}
