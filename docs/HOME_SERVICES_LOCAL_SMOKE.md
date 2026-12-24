# Home services — local smoke checklist

Run after Phases 1–6 are up (town + user + order + payment + buyer-web + super-admin).

## Prep

1. Start stack (or your usual local compose / run scripts).
2. Super-admin → **Home services**: master on, COD + UPI on, commission 15%.
3. Towns → pilot town (e.g. Narsaraopet) → enable **Home services**.
4. Super-admin / hub: create `SERVICE_TECHNICIAN` for that town with skills `AC` + `REFRIGERATOR`, approve, set online.
5. Buyer account with a saved address in the town.

## API / UI path

1. Buyer opens **Services** (or `/services`) — catalog loads.
2. Book **Fridge check-up** with **COD** → status `SEARCHING`, order number `HS…`.
3. Book **AC foam-jet** with **UPI** (stub gateway) → pay → status `SEARCHING`.
4. Technician accepts invite (or hub force-assigns) → `ASSIGNED`.
5. En route → start → for visit-then-quote: submit quote → buyer approve → complete.
6. Fixed job: start → complete; COD → payment `COD_COLLECTED`.

## Money

1. Super-admin **Accounts** / settlements for the **technician user id** as payee.
2. Confirm COD job → Send bill path (technician held cash).
3. Confirm UPI job → Pay remittance (labour net + parts).
4. Vendor sales / payout report for technician user id shows both rows.

## Notes

- Subscriptions: not applied to HS checkout in MVP.
- Wallet / scratch: off for services MVP.
