# KoyaKart — Home services

## Document status

| Field | Value |
|--------|--------|
| **Version** | **1.3 LOCKED** |
| **Status** | **In development** (phased — see [`HOME_SERVICES_IMPLEMENTATION_PLAN.md`](./HOME_SERVICES_IMPLEMENTATION_PLAN.md)). PO started build 21 Dec 2026. |
| **Date** | 21 Dec 2026 |
| **Parent PRD** | [`01_PRD.md`](./01_PRD.md) |
| **Rules** | [`HOME_SERVICES_PRODUCT_RULES.md`](./HOME_SERVICES_PRODUCT_RULES.md) |
| **Pilot** | Narsaraopet and other enabled towns. Town mindset, not metro Urban Company copy. |

This module inherits accounts, payments, settlements, media, notifications, IDOR, town scope, and audit from existing KoyaKart patterns unless this document says otherwise.

---

## 1. Town mindset (why these rules exist)

Town customers already call a known mechanic, pay cash, and want a local person to confirm. They cancel when plans change. Elders may not finish UPI or OTP alone. A 10-minute metro promise feels fake. Trust sits with the **town hub**, a clear rupee amount, and a technician who comes back if the work fails.

Product stance:

- Hub is the town office: walk-in book, phone confirm, assign, quote help, COD close.
- COD stays available. UPI is offered, never the only path in a town.
- Price is shown in plain rupees before pay. No door bargain.
- Slots are **2-hour windows**, same day or later. No 10-minute InstaAssist promise.
- Hub **calls** technicians if the app ring is missed. Town workers do not live inside the phone.
- Cancel and reschedule are allowed before work starts. After start, pay for work done.
- Warranty means the same town technician comes back free.
- If nobody can come, **reschedule first**, refund if the buyer wants money back.

---

## 2. Scope (MVP)

In scope:

- Categories: InstaAssist, AC service & repair, Refrigerator, Washing machine, TV.
- Every feature: **app-level default toggle** + **town-level override** (Inherit / On / Off).
- Master / category / sub-job toggles and Enable all / Disable all at **both** levels.
- App-default prices and commissions, town overrides, snapshot on booking.
- Buyer app + hub walk-in booking.
- Technician native app: online, invite, OTP, quote, COD mark, photos.
- Visit-then-quote repairs; fixed price for InstaAssist, foam-jet, jet service, install.
- UPI and COD. Every rupee in Accounts.

Out of MVP:

- Salon, spa, painting, pest, electrician, plumber (later, same engine).
- Wallet, membership, scratch on service jobs.
- 10-minute arrival.
- Brand-authorized warranty repairs.
- Auto parts marketplace.

---

## 3. Actors

| Actor | Town role |
|--------|-----------|
| **Buyer** | Books, pays, approves quote, shares OTP, rates. May walk into the hub. |
| **Hub admin** | Town desk. Walk-in book, call buyer/technician, assign, re-alert, quote-by-phone, COD close, no-show, claims. |
| **Technician** | Local skilled worker. KYC at hub. Online/offline. Does the visit. Holds COD cash until close-day. |
| **Super-admin** | Town toggles, app defaults, town price/commission overrides, force-cancel, refunds, audit. |

Hub admin may toggle services only for **their** town. Super-admin may toggle any town.

Technician is a new role on the **same user account**, not a grocery vendor entity. One technician skill profile belongs to one town in MVP.

**Multi-role (platform rule):** any person may hold multiple roles on the same phone / `userId` (buyer + technician, hub + technician, vendor + technician, agent + hire driver, etc.). Do not create a second login for a second role. Session picks the active work role. Auth checks `roles[]`.

---

## 4. Catalog, toggles, prices

Follow [`HOME_SERVICES_PRODUCT_RULES.md`](./HOME_SERVICES_PRODUCT_RULES.md) §1–§2.

Town additions:

- If a job is on but the town has **zero approved technicians** with that skill, hide the job. Buyer sees other jobs only.
- Guest may browse. Login required to book.
- Address must belong to the selected town. Town change clears the service draft.
- Required questions before slot:
  - AC: split / window; count.
  - Fridge: single / double / side-by-side; brand optional.
  - WM: top-load / front-load; brand optional.
  - TV: size band; LED/LCD/OLED. CRT not offered.
  - InstaAssist: duration; task chips; female helper yes/no; adult-at-home confirm.
  - All repair jobs: “Is this under brand warranty?” If yes, offer **check-up only** and tell the buyer to use the brand centre for free warranty work.
- **One skill visit per booking** in MVP. AC count may be > 1 on the same visit. Fridge + WM = two bookings.
- Buyer sees the **resolved town price** (or visit fee) before pay. Platform fee and COD fee appear only at checkout.

Pilot platform fee default: **₹0**, town-configurable. Town customers reject a surprise convenience fee.

---

## 5. Slots and capacity

- Slot length **2 hours**. Town sets open hours (default 8:00–19:00 IST).
- Same-day book allowed until town cutoff (default 2 hours before slot start).
- InstaAssist uses the same 2-hour window in MVP. Copy: “Helper comes in this window.”
- Checkout **holds** the slot for 10 minutes. Pay fail or timeout releases it.
- Capacity = online approved technicians of that skill, minus overlapping jobs, minus **30 minute** travel buffer.

---

## 6. Booking channels

### 6.1 Buyer app

Standard: town → job → questions → slot → address → pay UPI or COD → confirmation.

### 6.2 Hub walk-in / phone (MVP, required)

Town people will come to the hub or call.

1. Hub finds or creates buyer by mobile.
2. Buyer OTP on that mobile (same login OTP).
3. Hub fills job, slot, address, UPI or COD.
4. Booking is real only after OTP. Hub cannot skip OTP.

Hub sees the same price snapshot as the app.

---

## 7. Pay

| Method | When allowed | Alert technicians |
|--------|----------------|-------------------|
| **UPI** | Always if town services on | After gateway SUCCESS |
| **COD** | Town `servicesCodEnabled` default **true** | After booking confirmed |

Unpaid UPI stays `AWAITING_PAYMENT`. No technician ring. After **15 minutes** unpaid, auto-cancel and release slot. If money captures late, refund in full.

Repair **balance** after quote: buyer may pay **UPI in app** or **COD at door** (town COD on). Work on the repair starts only after Approve **and** a pay path is chosen.

Wallet / membership / scratch: **off** for services in MVP.

Price change while unpaid: refresh checkout to the new town price. After pay, snapshot holds.

---

## 8. Status machine

```
DRAFT → AWAITING_PAYMENT → SEARCHING → ASSIGNED → EN_ROUTE
  → STARTED → QUOTE_PENDING → BALANCE_DUE → IN_PROGRESS
  → COMPLETED
```

Fixed-price jobs skip `QUOTE_PENDING` and `BALANCE_DUE` (`STARTED` → `IN_PROGRESS` → `COMPLETED`).

Side states: `CANCELLED`, `NO_SHOW_BUYER`, `NO_SHOW_TECH`, `ON_HOLD` (part not ready), `REVISIT` (warranty).

Every status change writes an order event (who, when IST, old → new) and a buyer alert.

---

## 9. Assignment and alerts

Ring only after UPI success or COD confirm.

Invite pool: same town, job on, approved, skill match, **online**, no overlap.

**Same-day / InstaAssist**

1. App ring 2 minutes, first accept wins. Two simultaneous accepts: one winner, other “job taken”.
2. If nobody accepts, hub queue immediately. Hub **calls** known technicians. Town workers miss silent phones.
3. Hub may assign a specific online technician.

**Next-day or later**

1. App ring **30 minutes**.
2. Then hub assigns or calls. Target: technician named **by 20:00 IST the evening before**.

Buyer sees “Finding a technician” then technician name + photo after assign. Full address and buyer phone show to the technician **only after accept**. Phone masked before that.

Nobody assigned by **slot start**: hub offers a new slot first. If the buyer wants money back, full UPI refund. COD: cancel, no cash collected.

Technician accept then goes offline, disables, or cancels: reason required. Job back to `SEARCHING`. Buyer notified. Late cancel after `EN_ROUTE` hits rating.

FCM may be stubbed. Inbox row still stored. SMS when DLT exists. Hub unassigned queue is mandatory even if push works.

---

## 10. Visit

1. Technician taps En route. Buyer alerted.
2. Start **OTP** from buyer (or adult at home). Hub may override OTP by phone with reason + audit. No start = no payout.
3. Start photo of appliance / work area (1–3).
4. Adult must be present. If nobody home: wait **15 minutes**, call buyer, call hub, door photo → `NO_SHOW_BUYER`.
5. Technician late: buyer and hub alerted at slot end. Hub reassigns or new slot. Repeat technician no-show: hub can force offline.

**NO_SHOW_BUYER money:** visit fee kept (UPI already paid; COD visit fee still due / marked). Repair not started.

**NO_SHOW_TECH money:** full UPI refund. COD cancel. Buyer offered next slot.

InstaAssist: buyer may request a **female helper**. If none online, show next slot or hub call. Do not silently send a male helper.

Prefer the **same technician** the buyer rated 4 or 5 last time, if online.

---

## 11. Quote (repair jobs)

After inspect, technician builds quote only from the **town rate card** (labour + parts). Customer-supplied part = ₹0 parts line.

Buyer **Approve** or **Decline** in app.

Town path: buyer may tell the hub “approve / decline” by phone or walk-in. Hub records the decision with buyer OTP or call note + audit. This is for elders. The rupee lines stay the rate card. Private extra cash stays blocked.

- Decline: keep visit fee only. Job `COMPLETED`. Invoice shows visit fee.
- Approve: visit fee adjusts into the final bill. Then `BALANCE_DUE` until UPI success or COD remaining is marked collected.

Quote approved but UPI fails: stay `BALANCE_DUE`. Do not start repair.

Part not available: `ON_HOLD`, photo + note. New slot for second visit. Visit fee already covers first inspect. Second visit labour only if rate card says so.

One-off line not on the card: hub or super-admin adds it with reason + audit. Technician cannot type a free amount.

---

## 12. Close, invoice, warranty

- End OTP (hub override audited).
- End photos 1–3. Old part handed back if buyer asks.
- Invoice PDF: visit, labour, parts, fees, COD/UPI, warranty end date.
- Labour warranty default **30 days**, app default, town override.
- Buyer rates technician. Technician rates buyer. Hub handles complaints.

**Warranty redo:** buyer taps “Same problem”. New `REVISIT` job, ₹0 visit, same technician if possible. Abuse (repeat false claims): hub notes, super-admin may refuse.

**Damage:** buyer or hub opens claim within **48 hours** with photos. Hub inspects. MVP settlement is manual, audited, and posted to Accounts. No silent cash.

---

## 13. Cancel and reschedule

### 13.1 Toggle: free cancel / reschedule before travel

**App default** `servicesFreeCancelBeforeTravel` plus **town override** (Inherit / On / Off). Suggested app default **on**. Super-admin edits app default and any town. Hub admin edits only their town. Audited old → new.

**On:** buyer may cancel or reschedule in the app, free, until the technician taps **En route** (starts travel). No visit fee. Full UPI refund. COD: nothing collected.

**Off:** buyer app hides Cancel / Reschedule. Buyer calls or walks into the hub. Hub may still cancel or reschedule with reason + audit, using the same money rules as §13.2.

This toggle does **not** open cancel after work has started.

### 13.2 Money by stage (always)

| When | Buyer (toggle on) | Hub | Money |
|------|-------------------|-----|--------|
| Before technician assigned | Cancel or reschedule free | Same | Full UPI refund. COD: nothing collected. |
| Assigned, technician not yet en route | Cancel or reschedule free | Same | Full UPI refund. |
| Technician en route, work not started | Reschedule free once. Cancel allowed | Same | Visit fee kept. Rest refunded. COD: visit fee due. |
| Work started | No self-serve cancel | Hub/ops only | See §13.3 |
| After completed | No cancel | Warranty / claim path | Per §12 |

When the toggle is **off**, the first two buyer cells become “hub only”. Money stays the same.

COD cancel before any cash collected: no refund path.

Super-admin force-cancel: reason + audit + refund rule above.

### 13.3 After work starts — what “hub only; pay for work done” means

**Work started** = start OTP succeeded (or hub OTP override). The technician is already inside the home and has begun the job.

Example: fridge check-up. Technician has opened the fridge, found a fault, and is quoting. Buyer now says “stop, I don’t want this.”

- Buyer **cannot** tap Cancel in the app. Stopping a live visit is messy (technician is on site, parts may be open). Hub takes the call.
- Hub closes the job with a reason.
- Buyer **pays for what already happened**, not a full refund as if nobody came:
  - visit / check-up fee, plus
  - labour already done, plus
  - parts already fitted.
- Unused quoted work is **not** charged.
- UPI: refund only the unused part. COD: collect only the amount due for work done.

Fixed-price job example: InstaAssist 60 min, helper has already worked 25 min. Hub stops the job. Buyer pays the visit/hour share for time used, per the town rate card. Hub records minutes + audit.

---

## 14. Money and Accounts

Follow product rules §3. Town cash paths:

| Path | Classification |
|------|----------------|
| Full UPI (fixed or visit+balance) | KoyaKart holds cash → **Pay technician** (labour − commission + parts) |
| COD visit and/or COD balance | Technician holds cash → **Send bill** (commission + any platform/COD fee) |
| Mixed: UPI visit + COD balance | Split lines. Gateway sum decides UPI slice. Do not infer from labels. |

Commission earned at **COMPLETED** (or visit-only complete after decline). Not at first rupee.

Payout **weekly** after close. Warranty revisit is ₹0. False-claim or COD shortage deducts from next payout.

COD close-day: technician → hub, hub PIN, same discrepancy rules as grocery. Shortage blocks next payout until cleared.

Refund after partial work: collected − visit (if kept) − approved labour − parts − fees that policy keeps. Super-admin override audited.

Technician payouts UI is required, even though the worker is not a shop vendor. Register settlement candidates before any buyer pay.

---

## 15. Technician onboarding (town)

Hub does KYC **in person**:

- Aadhaar, photo, phone, town address
- Skill ticks (AC / fridge / WM / TV / InstaAssist)
- Bank account + IFSC for payout
- Tool photo optional in MVP

Super-admin approves. Until approved, no invites.

Technician app: Online / Offline. Offline gets no new rings. In-flight job continues.

Disable: no new jobs. Open job goes to hub reassign.

---

## 16. Alerts

Buyer inbox + bell on every status in §8 (platform buyer-alert rule).

Technician: invite ring, job taken, cancelled, quote result, payout.

Hub: unassigned, SLA miss, no-show, COD pending, claim.

Quiet hours and SMS caps: town config from main PRD.

Buyer and hub UI: Telugu + English on status and price lines in the pilot town. Technician invite shows net pay in ₹.

---

## 17. App defaults and town overrides (all audited)

**Rule:** every row below exists twice — **app default** and **town override**. Town may Inherit. Resolved value is snapshotted on the booking.

### 17.1 Toggles

| Feature | Suggested app default |
|---------|------------------------|
| Home services master | off until a town is ready |
| Each category | off until staffed |
| Each sub-job | off until staffed |
| Enable all / Disable all | action, both levels |
| COD | on |
| UPI | on |
| Hub walk-in / phone booking | on |
| Free cancel / reschedule before travel | on |
| Buyer reschedule after en route (once) | on |
| Buyer cancel after en route (visit fee kept) | on |
| Hub OTP override | on |
| Hub quote approve/decline for elders | on |
| Female helper request (InstaAssist) | on |
| Adult-at-home required | on |
| Prefer same technician after 4–5 rating | on |
| Warranty revisit | on |
| Damage claim | on |
| Buyer rating | on |
| Technician rating of buyer | on |
| Technician SMS alert | off until DLT |
| Technician push alert | on |
| Hide job when town has zero skilled technicians | on |

Wallet / scratch / membership stay **off** at app default in MVP; still have town override for later.

### 17.2 Values

App default + town override: price, visit fee, parts card, labour commission %, parts commission %, warranty days, COD surcharge, platform fee, slot hours, same-day cutoff, travel buffer, accept windows, no-show wait minutes, unpaid UPI timeout, slot hold minutes.

---

## 18. Edge cases (locked behaviour)

| Case | Behaviour |
|------|-----------|
| Job on, no technician skill in town | Hide job |
| Slot fills during pay | Hold 10 min; else “slot gone, pick another” |
| UPI late capture after auto-cancel | Full refund |
| Two accepts | First write wins |
| All decline | Hub calls |
| Buyer changes town mid-draft | Draft cleared |
| Brand warranty = yes | Check-up only |
| Elder cannot OTP | Hub override with audit |
| Elder cannot approve quote in app | Hub records with OTP/call note |
| COD collect ≠ due | Discrepancy; no close |
| Toggle off mid-job | In-flight continues |
| Price edit mid-job | Snapshot holds |
| Technician disabled mid-job | Hub reassign |
| Second visit for part | ON_HOLD then new slot |
| Damage claim after 48h | Hub may still take, marked late |
| IDOR other town job | 403/404 |
| Maintenance mode | No new bookings |

---

## 19. Acceptance (when development starts)

1. App default off + Narsaraopet override on shows the job only in Narsaraopet. App default on + one town override off hides it only in that town. Inherit follows a later app-default flip for new bookings.
2. Town price override shows on buyer checkout; booking snapshot survives a later price edit.
3. Walk-in hub booking with buyer OTP.
4. UPI and COD happy paths into Accounts (Pay vs Send bill).
5. Same-day: ring, accept, OTP start, quote decline (visit only) and quote approve + COD balance.
6. Nobody accepts → hub call/assign.
7. Cancel matrix §13.
8. NO_SHOW_BUYER and NO_SHOW_TECH.
9. Warranty revisit ₹0.
10. Ledger receipt total = Accounts for the same booking number.
11. Technician cannot see address before accept or another town’s job.

---

## 20. Change control

| Version | Date | Notes |
|---------|------|--------|
| 1.0 LOCKED | 2026-12-21 | Town-mindset lock of live-job holes. Development deferred until PO says start. |
| 1.1 LOCKED | 2026-12-21 | Free cancel/reschedule before travel is town toggle `servicesFreeCancelBeforeTravel` (default on). §13.3 explains stop-after-start. |
| 1.2 LOCKED | 2026-12-21 | Every feature has an app-level default and a town override (Inherit / On / Off). §17 lists toggles and values. |
| 1.3 LOCKED | 2026-12-21 | Any person may hold multiple roles on one account; technician is an added role, not a second login. |
| 1.3 DEV | 2026-12-21 | Development started per implementation plan. Product rules remain locked; scope changes still need a version row. |

Amendments to product behaviour need a new version row. Implementation follows the living plan.
