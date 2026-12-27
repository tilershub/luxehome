# Business rules

The current values are in Admin → Business settings. Each change has a start date and a reason; saved quotations, contracts and entries keep the values they were made with.

## Prices
- Cost = the cost list × measured areas. 10% wastage on tiles and tile fixing only. Waterproofing is 50% of tiling area until measured. Tiling height 2,700 mm unless given.
- Commission 3% of the net price. Lowest margin 11%, so lowest net price = cost ÷ 0.86, and before a 10% discount = cost ÷ (0.86 × 0.90). No VAT.
- A quotation below the lowest margin can be saved but not sent without the founder's reason.
- A sent quotation is never changed: a change makes a revision. An accepted one is locked.
- Clients never see costs, commission or margin.

## Contracts
- Bathrooms: 50 / 20 / 10 / 10 / 10. Glass, vanity and cupboards: 70% first. Another schedule needs the founder's approval.
- Accepting a quotation creates the project, payment stages, work stages and first tasks. It never records a payment.

## Money
- The register starts on 20 December 2026. Older balances are kept apart as opening debts.
- Client payments: planned 80 / 10 / 10. Site visit fees: 100% operational. A plan becomes a transfer only when someone records the move.
- Transfers between own accounts, loans and advances are not income or cost. Paying a recorded debt does not count the cost twice.
- An account without a counted balance is "Not known", never zero.
- Income counts when the client pays. Costs count when paid or bought on credit.

## Site
- `planned → in progress → awaiting inspection → completed / passed / failed`, separately for each bathroom. Passed or failed needs a result and who checked.
- Wages come only from recorded work days.
- Handover is refused while tests are open. Warranties then start: plumbing 10, waterproofing 10, service 2 years.

## Website
- Diary entries prepare a draft story. Nothing is public until the founder approves it.
- 3D renders are always labelled as designs. Client names, exact addresses and all money stay private.

## Online payment
No gateway is connected. `public.bos_confirm_payment` is ready for one: a server that has checked the gateway's signature calls it once per payment reference. Until then a visit is unpaid until someone records the receipt.

## Editor: site updates and photos

Agreed by the founder on 27 December 2026. The editor role has one business permission, `site_updates`:

- choose an active project, add a site update, add photos, and see the updates they added
- everything stays private until the founder approves it
- no saved update can be changed, and no bathroom can be created by typing a new name
- notes by others, tasks, tests, sizes, stages, materials, people, contracts and money stay closed

The calendar shows each person only the dates their role covers; bills and client payments need `finance`.
