# Home services — locked product rules

**Status:** Locked (21 Dec 2026). Applies to InstaAssist, AC, refrigerator, washing machine, TV, and every later home-service category and sub-job.

Full live-job behaviour: [`HOME_SERVICES_PRD_v1.0_LOCKED.md`](./HOME_SERVICES_PRD_v1.0_LOCKED.md).

These rules sit on top of the existing town, settlement, and finance-ledger model. Do not ship a home-service booking path that skips them.

**Multi-role:** any person may hold multiple roles on the same phone / user (buyer, vendor, hub, agent, technician, …). Technician is an added role on that account — never a second login. See `.cursor/rules/multi-role-users.mdc`.

---

## 1. Every feature: app default toggle + town toggle

Every home-service feature has:

1. **App-level default** (super-admin platform settings) — used by any town that has not overridden it.
2. **Town-level override** — Inherit / On / Off for that town only.

Resolved value = town override if set, else app default. Snapshot the resolved flags on the booking. Later flips apply to new bookings only. Audit old → new at both levels.

This covers master, category, sub-job, and every live-job feature (COD, cancel, walk-in, female helper, OTP hub override, warranty revisit, and the rest in the PRD §17). Numeric knobs (price, commission, fees, minutes) use the same app-default + town-override rule.

### Catalog switches

Every town has a **Home services** master switch, plus a switch for **each category** and **each sub-job**. The same switches exist as **app defaults**.

| Control | Effect when off |
|---|---|
| Master: Home services in this town | Hide the whole Services journey. Block new bookings. In-flight jobs continue. |
| Enable all / Disable all | Turns every category and sub-job in that town on or off in one action. |
| Category (InstaAssist, AC, Refrigerator, Washing machine, TV, …) | Hide that category and all of its sub-jobs. |
| Sub-job (e.g. AC foam-jet, fridge check-up, TV install) | Hide only that bookable job. |

Rules:

- Super-admin edits app defaults and any town. Hub admin toggles only their town.
- Town UI shows Inherit vs override. Inherit displays the current app default.
- A buyer in town A never sees a service that is off in town A, even if it is on in town B.
- Turning a job off does **not** cancel jobs already booked. Those jobs still complete, pay, and settle.
- If a job is on but the town has zero approved technicians with that skill, hide the job.
- Toggle changes are audited: town, job, old → new, who, when (IST).

Same pattern as existing town switches (`laundryEnabled`, `beautyEnabled`, `diagnosticsEnabled`, `foodDeliveryEnabled`, `driverHireEnabled`), extended to category and sub-job.

---

## 2. Prices and commissions: app default, town override

Every town can have **different prices and different commissions**.

| Layer | What it stores |
|---|---|
| **App default** | Catalog price, visit fee, parts rate-card lines, labour commission %, parts commission %, COD flag, warranty days. Used when a town has no override. |
| **Town override** | Any of the same fields for that town only. Empty override means inherit the app default. |

Resolution at booking time:

1. If the town has an override for that field, use it.
2. Else use the app default.
3. **Snapshot** the resolved price, visit fee, commission, and source (`APP_DEFAULT` or `TOWN_OVERRIDE`) onto the booking.

Later catalog or town edits apply to **new bookings only**. In-flight and completed jobs keep the snapshot.

Commission is town-configurable the same way as grocery. The earlier 15% labour figure is an **app default suggestion**, not a global constant.

Pilot platform fee default **₹0**. COD default **on**.

---

## 3. Every rupee audited and findable in Accounts

Home services are **not financially live** until every collected, held, paid, refunded, and commissioned rupee appears in:

- Super-admin **Accounts** / open accounts
- Super-admin **Settlements**
- Super-admin **Finance ledger**
- Technician **Payouts**
- Buyer invoice / receipt

Required money events (each a ledger row with town, booking id, party, amount, method, timestamp):

| Event | Who holds cash after |
|---|---|
| Visit fee or fixed price, UPI | KoyaKart |
| Visit fee, COD | Technician until hub/KoyaKart collect |
| Approved repair balance, UPI | KoyaKart |
| Approved repair balance, COD | Technician until collect |
| Parts reimbursement | Paid to technician (or marked customer-supplied, ₹0) |
| Labour commission | KoyaKart revenue |
| Parts commission (if town sets > 0) | KoyaKart revenue |
| Platform / COD fee (if town sets) | KoyaKart revenue |
| Technician labour payout | Technician |
| Refund / warranty redo | Buyer or technician, with reason |
| COD remittance technician → hub → KoyaKart | Follows grocery close-day |

Invariants:

- Buyer paid = sum of receipt lines (visit + labour + parts + fees − discounts).
- Technician net + KoyaKart commission + parts reimbursement + refunds = money collected, after COD still-in-hand is explained.
- Full UPI → Pay technician. COD cash with technician → Send bill. Mixed jobs split by SUCCESS gateway sum, not labels.
- Commission earned at COMPLETED, not at first rupee.
- Register the vertical in settlement candidates and technician payouts **before** buyers can pay.
- No off-app cash for extras. Hub may record quote Approve/Decline for elders; lines stay on the rate card.
- Price, commission, and toggle history must show old → new values.

---

## 4. Technician alerts when a job comes in

A technician is alerted only after the booking is **paid (UPI)** or **COD-confirmed**. Unpaid drafts never ring.

Who gets the alert:

- Same **town** as the booking
- Job category and sub-job **on** for that town
- Technician **approved**, skill matches the job, and **online**
- Not already on an overlapping slot

How they are alerted:

| Channel | Behaviour |
|---|---|
| In-app invite | Full-screen job card: category, slot, area, net pay. **Accept** or **Decline**. Address stays hidden until accept. |
| Ringing loop | Same loud loop as vendor “Order received” / hire-driver invite. Stops on accept, decline, or timeout. |
| FCM push | Native technician app. Tap opens the invite. Inbox row is stored even if FCM is stubbed. |
| SMS | Backup to the technician phone. Needs a DLT template before production SMS. |
| Hub desk | Town fallback. Hub **calls** technicians. Same-day miss after 2 minutes. Later slot miss after 30 minutes. Next-day jobs named by 20:00 IST the evening before. |

First technician to **Accept** wins. Others get “job taken”. Decline or timeout offers the next online technician, then hub.

Buyer is notified when a technician accepts. Hub can re-alert a silent technician.

Technician must log in on the native app, allow notifications, and stay online. Browser-only login is not enough for a field alert.

---

## 5. Town live-job rules (summary)

Locked in the PRD. Short list:

- Hub walk-in / phone booking with buyer OTP.
- 2-hour slots. No 10-minute promise.
- Town toggle `servicesFreeCancelBeforeTravel` (default on): buyer free cancel/reschedule until technician starts travel. Off = hub only. After work starts, buyer cannot self-cancel; hub closes; buyer pays visit + work already done + parts already fitted.
- Start and end OTP. Hub override audited for elders.
- Nobody home: wait 15 minutes, then buyer no-show, visit fee kept.
- Female helper request on InstaAssist. Adult at home.
- Unassigned at slot: offer new slot first, refund if buyer asks.
- Warranty redo ₹0, same technician preferred.
- Wallet off in MVP.

---

## 6. Related existing rules

- Financial accountability: `.cursor/rules/financial-accountability.mdc`
- Multi-town: `.cursor/rules/multi-town.mdc`
- Admin audit history: `.cursor/rules/admin-audit-history.mdc`
- Platform fee at checkout: `.cursor/rules/platform-fee-at-checkout.mdc`
- Bills: `.cursor/rules/bills-and-invoices.mdc`
