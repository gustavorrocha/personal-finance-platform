-- Archived categories, so the dashboard can list and restore them. A subcategory hidden
-- only because its category is archived is not listed: restoring the category brings it back.
CREATE VIEW IF NOT EXISTS analytics.archived_spending_categories
DEFINER = CURRENT_USER SQL SECURITY DEFINER AS
SELECT category_id, parent_id, name
FROM
(
    SELECT category_id,
           argMax(parent_id, (changed_at, event_id)) AS parent_id,
           argMax(name, (changed_at, event_id)) AS name,
           argMax(archived, (changed_at, event_id)) AS archived
    FROM core.spending_categories
    GROUP BY category_id
)
WHERE archived;
