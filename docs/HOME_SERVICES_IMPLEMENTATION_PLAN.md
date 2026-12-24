# Home services — implementation plan (living)

**PRD:** [`HOME_SERVICES_PRD_v1.0_LOCKED.md`](./HOME_SERVICES_PRD_v1.0_LOCKED.md) v1.3  
**Rules:** [`HOME_SERVICES_PRODUCT_RULES.md`](./HOME_SERVICES_PRODUCT_RULES.md)  
**Status:** In development — phased. Local E2E when all phases below are Done.

**Progress (21 Dec 2026):**
- Plan unlocked; PRD marked in development.
- Phase 1 Done: catalog seed, `SERVICE_TECHNICIAN`, platform/town flags, shop-settings, super-admin town toggle.
- Phase 2 Done: `HomeServiceOrderService` place/pay (HS day seq), buyer APIs `/api/v1/orders/home-services`, payment callbacks, `SettlementCandidateService` technician payee wiring + tests green.
- Phase 3 Done: invite ring via `ServiceTechnicianClient`, accept/decline, hub-assign, tech invite/job lists.
- Phase 4 Done: en-route, start, quote submit/approve/decline, complete, cancel; COD mark on complete/visit-only.
- Phase 5 Done: settlement + VendorSalesReport technician payee; Accounts candidates.
- Phase 6: super-admin `/home-services`, buyer `/services` + order page, shop banner; technician/hub desks still API-first (use `/tech/invites` + hub-assign).
- Phase 7: smoke checklist in `HOME_SERVICES_LOCAL_SMOKE.md`.

## Phases

| Phase | Goal | Done when |
|-------|------|-----------|
| **1 Foundation** | App defaults + town overrides, `SERVICE_TECHNICIAN` role, catalog seed (5 categories + sub-jobs) | Super-admin can flip master/COD/cancel; shop-settings exposes flags; role exists in DB |
| **2 Booking + pay** | `home_service_orders` aggregate, place UPI/COD, payment callbacks, day seq `HS` | Buyer (API) can place paid booking; unpaid auto-cancel path |
| **3 Assign** | Invite pool, accept/decline, hub assign, FCM/SMS events | Searching → assigned; hub can force-assign |
| **4 Visit** | En route, OTP start/end, quote approve/decline, COD mark, complete, cancel matrix | Happy path + visit-only decline |
| **5 Money** | Settlement candidates, VendorSalesReport, Accounts Pay/Send bill, ledger rows, technician weekly payout | Real COD + UPI jobs appear in Accounts; payout statement |
| **6 UI** | Buyer `/services`, technician desk (delivery portal), hub desk, super-admin page | Clickable local smoke without curl-only |
| **7 Local verify** | Seed town + technician, scripted smoke checklist | UPI stub + COD close documented and runnable |

## Design decisions (locked for build)

- Order prefix: **`HS`** (like `DX`, `L`, `G`).
- Role name: **`SERVICE_TECHNICIAN`** (JWT / `roles[]`; multi-role OK).
- Closest templates: Beauty (slot + fees) + Diagnostics (`assigned_*`) + hire-driver (invite ring).
- Technician is **not** a vendor shop. Payouts go to the technician user; settlement still registers in `SettlementCandidateService` with payee = technician.
- App defaults: new `platform_home_services_settings` (mirror driver-hire platform table). Town `operational` JSON holds overrides (`null` = inherit).
- Wallet/scratch off for services in MVP.
- Subscriptions: no technician joining subscription in MVP (PRD). Platform membership not applied to HS checkout. Driver-hire-style sub **out of MVP** — do not block on it.
- Finance: wire settlement **before** enabling buyer pay in UI (financial-accountability rule).

## Phase 1 checklist

1. town-service Flyway V24 + platform settings entity/API
2. Town operational merge: `homeServicesEnabled`, COD, fees, free-cancel, category map
3. Shop-settings + TownConfigService patch/PUT
4. Super-admin Town Settings + Home Services admin stub
5. user-service V30 `SERVICE_TECHNICIAN` role
6. `web/shared/home-services` catalog seed (categories/sub-jobs/default prices)

## Phase 5 money checklist (do not skip)

1. `SettlementCandidateService` — all four methods
2. `VendorSalesReportService` (technician payout list)
3. `OrderService` payment callback routing
4. `OpenAccountsService` / order-number helper if needed
5. Unit test on settlement mapper
6. Prove Pay (UPI) and Send bill (COD) on one real local order each

## Local test target (Phase 7)

Pilot town Narsaraopet. Enable HS + AC foam-jet + fridge check-up. One `SERVICE_TECHNICIAN` with AC+fridge skills. Buyer books COD check-up and UPI foam-jet. Hub assigns if needed. Complete both. Confirm Accounts + ledger + technician payout lines.
