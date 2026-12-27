# ChatGPT tools

Made from `supabase/functions/bathspace-os/tools.ts`, which holds the full input rules.

- Every call needs the founder's OAuth sign-in and is limited to 240 a minute.
- A write returns `ok`, the record with its permanent id, new balances where they matter, `warnings` and the verification state. If it fails, `ok` is false with a reason and nothing is saved: each call is one database transaction.
- `request_id` makes a repeat harmless: the first result is returned again.
- Possible duplicates come back as `saved: false` with the matches. Send `confirm_not_duplicate` only after the founder says it is separate.
- `expected_updated_at` refuses to overwrite a newer change.
- `founder_approved` is for things that become public or break a policy.

| Tool | Type | Needs | What it does |
| --- | --- | --- | --- |
| `get_dashboard` | read | – | Cash movement, planned versus actually transferred allocations, money owed, pipeline, active projects, open tests, follow-ups and next actions. |
| `search_records` | read | `record_type` | Find existing records. |
| `get_project` | read | `project_id` | Everything recorded for one project: customer, bathrooms, diary, measurements, tests, photos, videos, documents, money and website status. |
| `get_finance_report` | read | – | Cash in and out from the ledger, by category and project. |
| `get_file` | read | `id` | Get a private link, valid for 10 minutes, to a stored document (DOC-…) or photo (PH-…). |
| `save_customer` | write | – | Create or update a customer or lead. |
| `record_interaction` | write | `kind`, `summary` | Log an inquiry, site visit, call, message, meeting, follow-up or warranty claim. |
| `record_measurement` | write | – | Save one site measurement exactly as given, with its unit. |
| `save_project` | write | – | Create or update a private project record. |
| `record_daily_update` | write | – | Add or correct one dated diary entry. |
| `save_inspection` | write | – | Record a test. |
| `save_warranty` | write | – | Record warranty cover. |
| `save_task` | write | – | Create or update a task or follow-up. |
| `save_quotation` | write | – | For hand-priced quotations such as glass or cupboards. |
| `decide_quotation` | write | `id`, `status` | Record that a draft was sent, or that the client approved or rejected a sent quotation. |
| `record_transaction` | write | `kind`, `amount` | Record money that has actually moved. |
| `correct_transaction` | write | `id`, `reason` | Void a wrong entry, keeping the original for audit, and optionally record the right one. |
| `record_allocation_transfer` | write | `allocation_id` | Record that planned allocation money was really moved between accounts. |
| `save_obligation` | write | – | Record money owed by us, to us, or an agreed commitment. |
| `save_purchase` | write | – | Track a material from required to ordered to delivered. |
| `save_person` | write | – | Create or update a person and optionally assign them to a project. |
| `get_cash_position` | read | – | Balance of each account. |
| `get_statement` | read | `statement` | Profit and loss, balance sheet, cash flow, account ledger, payables, receivables, project, person or supplier statement, or the register. |
| `get_calendar` | read | – | Tasks, visits, follow-ups, stages, payments, bills and warranty visits between two dates. |
| `get_person_account` | read | – | Days worked, wages owed, advances, contracts and payments for one person. |
| `get_marketing_report` | read | – | Website enquiries, paid visits, customers and revenue by source, with costs only where ad spend was entered. |
| `convert_enquiry` | write | `enquiry_id` | Turn a website enquiry into a customer without retyping it. |
| `save_site_visit` | write | – | Book or update a site visit. |
| `record_site_visit_payment` | write | `site_visit_id` | Record that the visit fee was really received. |
| `save_bathroom` | write | – | Create or measure one bathroom of a customer or project. |
| `calculate_quotation` | read | – | Work out cost, minimum price, margin and price from the cost list without saving. |
| `create_quotation` | write | – | Price and save a draft from the cost list. |
| `confirm_project` | write | `quotation_id` | The client accepted a sent quotation: makes the project, payment stages and work stages, and locks the quotation. |
| `save_milestones` | write | `project_id` | Set the payment stages of a contract. |
| `save_variation` | write | – | Extra or reduced work on a confirmed contract. |
| `set_up_stages` | write | `project_id` | Add the standard work stages for every bathroom of a project. |
| `update_stage` | write | `project_id`, `stage`, `status` | Change a stage for some or all bathrooms. |
| `hand_over_project` | write | `project_id`, `handover_date` | Close a project on its real handover date and start its warranties. |
| `save_warranty_claim` | write | – | Record a warranty problem, its visit and how it was closed. |
| `review_transaction` | write | `id` | Say which account an entry really used, add its document or mark it checked. |
| `record_account_balance` | write | `account`, `balance` | Save the balance the founder counted or saw at the bank. |
| `change_allocation` | write | `transaction_id`, `reason`, `founder_approved` | A different split for one receipt, before any of it moved. |
| `import_transactions` | write | `source`, `rows` | Bring in entries from 20 December 2026 onward that were kept elsewhere, such as an older chat. |
| `record_attendance` | write | – | Record who really worked on a day. |
| `save_supplier` | write | – | Create or update a supplier. |
| `save_supplier_quote` | write | – | Record a price a supplier offered; returns other offers for the same item. |
| `save_stock_item` | write | – | Create or update an item in the material list or tool register. |
| `record_stock_move` | write | `item_id`, `quantity`, `reason` | Record material received, used, returned, lost, or a count. |
| `save_marketing_spend` | write | `channel`, `month`, `amount` | Enter what was spent on one channel in one month, from the ad platform. |
| `prepare_case_study` | write | `project_id` | Draft the public story of a project from its customer-safe diary summaries. |
| `approve_case_study` | write | `project_id` | Put the approved story on the project’s website page. |
| `save_policy` | write | `key`, `value`, `reason` | Change a setting from a date. |
| `save_cost_rate` | write | `key`, `rate`, `reason` | Change or add a rate in the cost list from a date. |
| `upload_photos` | write | `files` | Store photos attached to this conversation privately against a project, and prepare web versions. |
| `upload_document` | write | `file`, `kind`, `title` | Store an attached document privately. |
| `link_drive_document` | write | `drive_url`, `kind`, `title` | Register a Google Drive file as a project document. |
| `create_upload_link` | write | – | Make a private link, valid for 60 minutes, where the founder can add photos or documents straight from a phone. |
| `update_photo` | write | `id` | Change caption, date, stage, bathroom, order, cover choice or linked record. |
| `save_video` | write | – | Add a YouTube video or Short to a project, or change one. |
| `update_website_project` | write | `project_id` | Create or edit the public page of a project. |
| `publish_to_website` | write | `item`, `id`, `founder_approved` | Publish one approved project page, daily update, inspection, photo or video. |
| `unpublish_from_website` | write | `item`, `id` | Take a project, daily update, inspection, photo or video off the website. |
| `verify_publication` | read | `project_id` | Open the live project page and confirm that every published entry, test, photo and video is really there. |
