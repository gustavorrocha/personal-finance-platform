# Changelog

Versions follow [Semantic Versioning](https://semver.org). Before 1.0, a minor
version (0.x.0) adds features and may change the database; a patch (0.x.y) only
fixes. After updating, restart with `scripts\run_local.ps1`: it applies any new
database migrations before starting the dashboard.

## 0.1.0 — 2026-12-11

The first version: a private dashboard for spending and investments that runs on
your own machine, fed by Open Finance data through Pluggy.

### Data

- Local infrastructure with isolated networks, services published on localhost
  only, SQL migrations and synthetic CI.
- Immutable Bronze storage of the provider's original responses, versioned Silver
  data in ClickHouse, and recovery by replaying Bronze into a fresh database.
- Full and incremental sync of existing Pluggy connections, plus a read-only
  coverage audit.
- Updates queued from the dashboard and run by a background updater.
- Backup and restore of edits and original data as one `.zip`.

### Spending

- Monthly spending across bank and card connections, with pending card purchases
  marked as such and transfers between your own accounts, card bill payments and
  investments left out.
- Editable two-level categories, assigned by transaction, merchant, card category
  code or provider category, kept across replays.
- Local category suggestions from a small model running on your machine; nothing
  is sent outside.
- A review queue for debits the rules cannot classify, such as a PIX to a person,
  and for money that left a savings box without a reported payment. Undoing a
  decision returns the item to the queue.
- Manual and recurring entries for spending no provider reports.
- Upcoming card spending: open bills and future installments, with cancelled
  purchases netted out.

### Investments

- Positions valued day by day: CDI, Selic and fixed-rate instruments by their
  rates; Treasury bonds, funds and listed assets at market prices.
- Time-weighted returns against the CDI for the portfolio, each class and each
  position, with a details panel per class.
- Investment classes you define, and a target allocation that splits an amount to
  invest among the classes below target, in proportion to what each lacks,
  without selling.

### Dashboard

- Tabs for Overview, Monthly spending, To review, Investments, Accounts and
  Categories, in English and Brazilian Portuguese.
- Overview: spending against the same day of the previous month, month pace
  against the previous month and the 6- and 12-month averages, net worth and the
  12-month return.
- Light and dark themes, a side menu, a month picker and charts that select a
  month on click.
- Accounts with balance history, and the option to leave an account out of net
  worth and spending.
