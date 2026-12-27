# Architecture

```
ChatGPT ── /api/mcp ── Edge Function bathspace-os ── public.bos_call ──┐
Admin app (/admin) ───────────────────────────────── public.lx_business ┴─ business_os.t_<tool> ── tables + ledger
                                                                              │ approved items only
Visitors ── Astro on Cloudflare Workers ── public.lx_* tables ◄───────────────┘
```

- `business_os` is private. No table in it can be read from a browser: row level security is on with no policies, and no rights are granted.
- `public.lx_*` holds only what the website shows, plus `lx_site_inspections` (website enquiries).
- `private.lx_admin_emails` lists who may sign in and their role; `business_os.role_permissions` says which departments a role opens.
- The service key exists only inside the Edge Function runtime.

## Tables

| Area | Tables | Joined by |
| --- | --- | --- |
| Customers | `customers`, `interactions`, `site_visits` | `customer_id`, `website_enquiry_id` |
| Quotations | `quotations`, `cost_rates` | `customer_id`, `project_id`, `option_group`, `revision_of` |
| Projects | `projects`, `bathrooms`, `project_stages`, `project_daily_updates`, `inspections`, `media`, `case_studies` | `project_id`, `bathroom_id` |
| Contract | `milestones`, `variations`, `warranties`, `warranty_claims` | `project_id`, `quotation_id` |
| Money | `transactions`, `obligations`, `allocations`, `accounts`, `journal_entries`, `journal_lines`, `balance_checks` | `transaction_id`, `obligation_id`, `account_code` |
| People and materials | `people`, `attendance`, `assignments`, `suppliers`, `supplier_quotes`, `purchases`, `stock_items`, `stock_moves` | `person_id`, `project_id`, `item_id` |
| Everything else | `work_items`, `documents`, `policies`, `policy_versions`, `marketing_spend`, `audit_log`, `idempotency_keys` | various |

Ids such as `C-001`, `P-012`, `BTH-003`, `TX-0061` never change. A bathroom's id and number do not depend on its floor.

## Ledger

Triggers post `transactions`, `obligations` and attendance to a double-entry journal. Entries are never edited: a correction adds a reversal. The database refuses any entry whose two sides differ. People enter only "money in", "money out" and "between our accounts".

## Adding a brand or an AI agent

- Brand: add it under Business settings. Records are not split by brand yet; that needs a `brand` column on `projects` and `quotations`.
- Agent: give it its own entry point that calls `bos_call` with its own actor name, so its work is separate in the audit log and rate limit. Do not give it the service key.

## Not in use

`luxehome_projects`, `lx_products`, `lx_shop_orders`, `lx_shop_order_items`, `lx_meta_ad*`, `lx_site_tasks` are empty or replaced. They were kept because nothing is gained by deleting them; confirm with the founder first. `functions/api/payhere-*` is from the earlier hosting setup and is not deployed.
