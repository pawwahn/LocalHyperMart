# Push notifications (FCM)

Order and ops events fan out **SMS + PUSH** from order-service (and related services) to notification-service. PUSH uses templates in `notification-service` migrations; delivery is **stubbed by default** (`FCM_ENABLED=false`) so local/QA behavior is unchanged.

**Super-admin** has no mobile push wiring (web-only).

## Backend

1. **user-service** — `POST /api/v1/users/me/devices` (JWT). Body: `{ fcmToken, platform, appType }` where `appType` is `BUYER | VENDOR | DELIVERY | HUB`. Tokens stored in `device_tokens`; internal lookup `GET /api/v1/internal/users/{userId}/device-tokens?appType=...`.
2. **notification-service** — For `channel=PUSH`, `PushAppTypeResolver` picks the target app (see matrix below), loads tokens, sends FCM HTTP v1 when enabled.
3. **Native apps** — After login, `registerNativePush` (Capacitor) registers the token. Web builds are a no-op.

### Event → app type

| Event pattern / code | `appType` | Typical recipient |
|----------------------|-----------|-------------------|
| `VENDOR_SHOP_REJECTED`, `HUB_SUB_ORDER_READY` | `HUB` | Hub admin user(s) |
| `DRIVER_HIRE_REQUEST*`, `DRIVER_HIRE_ACCEPTED_OTHER*`, `AGENT_*`, `DELIVERY_*` | `DELIVERY` | Agent / hire-driver user |
| `VENDOR_*` (other) | `VENDOR` | Vendor owner user |
| Everything else (`ORDER_AT_HUB`, `ITEM_REMOVED_*`, buyer lifecycle, …) | `BUYER` | Buyer |

### Staff sends (order / delivery services)

| Event | When |
|-------|------|
| `VENDOR_ORDER_NEW` | Grocery order placed (COD / paid) — per vendor on the order |
| `VENDOR_ORDER_ALERT` | Hub taps “alert vendor” while shop is packing |
| `HUB_SUB_ORDER_READY` | Vendor marks bag ready for hub pickup |
| `AGENT_ASSIGNMENT` | Hub/vendor assigns pickup, last-mile, or shop delivery |
| `AGENT_DELIVERY_ALERT` | Vendor or hub taps “notify agent” (vendor-agent bag) |
| `DRIVER_HIRE_ACCEPTED_OTHER` | Another driver accepted the ride (missed invites) |

### Tap → in-app route (`pushDeepLink.ts`)

| App | Default route | Notes |
|-----|---------------|-------|
| Buyer | `/alerts` or `/orders/{orderId}` | When `orderId` in payload |
| Vendor | `/dashboard` | |
| Hub | `/hub` or `/hub/claims` | Reject / COD-reduce events |
| Delivery / hire | `/agent` or `/hire-driver` | `DRIVER_HIRE_*` or `HIRE_DRIVER` role |

Foreground pushes dispatch `hlm-push-received` on `window` so screens can refresh.

## Environment (notification-service)

| Variable | Default | Purpose |
|----------|---------|---------|
| `FCM_ENABLED` | `false` | Real FCM when `true` |
| `FCM_PROJECT_ID` | empty | Firebase project id |
| `FCM_CREDENTIALS_PATH` | empty | Service account JSON path |
| `HLM_USER_SERVICE_URI` | `http://localhost:8081` | Device token lookup |

With `FCM_ENABLED=false`, provider ref stays `dev-stub-*`.

## Capacitor apps

| Portal | Android project | Bridge | `appType` |
|--------|-----------------|--------|-----------|
| Buyer | `buyer-web/android` | `BuyerPushBridge` | `BUYER` |
| Vendor | `vendor-portal/android` | `VendorPushBridge` | `VENDOR` |
| Hub | `delivery-portal/android-hub` | `DeliveryPushBridge` (hub login) | `HUB` |
| Agent & hire driver | `delivery-portal/android-agent` | `DeliveryPushBridge` | `DELIVERY` |

Each APK needs:

- `@capacitor/push-notifications`
- `POST_NOTIFICATIONS` in `AndroidManifest.xml`
- `google-services.json` in the app module when FCM is enabled in Firebase

Shared helper: `web/shared/native/registerNativePush.ts`.

## Driver hire verification

See **[DRIVER_HIRE_FCM_VERIFY.md](./DRIVER_HIRE_FCM_VERIFY.md)** — device token SQL, stub log lines, and a real FCM test booking.

## SMS (SMSGatewayHub + DLT)

By default SMS is still **stubbed** (`HLM_SMS_ENABLED=false`). Only event codes with a **DLT content template id** in config are sent via [SMSGatewayHub](https://www.smsgatewayhub.com/) when enabled.

**User-service OTP** (buyer login/register, hire-driver and technician self-registration on delivery portal, password reset) is separate: set `SMS_GATEWAY_ENABLED=true` and `SMS_GATEWAY_HUB_API_KEY` on **user-service**. Hire-driver register uses DLT template **KYKDRG** (`SMS_DLT_TEMPLATE_HIRE_DRIVER_REGISTER`, default `1777179705773793592`). Technician / InstaAssist self-register uses **KYKSVC** (`SMS_DLT_TEMPLATE_SERVICE_TECHNICIAN_REGISTER`, default `1777179846225973119`); override `SMS_MESSAGE_TEMPLATE_SERVICE_TECHNICIAN_REGISTER` if portal text differs. Local dev without SMS: set `PASSWORD_RESET_OTP_FIXED_CODE=111111` and user-service logs the OTP when the gateway is disabled.

**Driver hire trip start** (`DRIVER_HIRE_TRIP_OTP`) uses the approved text:

`Share OTP {digits} with Koyakart driver to START your trip - Team Koyakart`

| Variable | Purpose |
|----------|---------|
| `HLM_SMS_ENABLED` | `true` to call SMSGatewayHub for configured events (independent of `SMS_GATEWAY_ENABLED` for login) |
| `SMS_GATEWAY_HUB_API_KEY` | Shared with user-service login SMS |
| `SMS_SENDER_ID` | Shared DLT header |
| `SMS_DLT_ENTITY_ID` | Shared DLT entity id |
| `SMS_ROUTE` | Shared route id from panel |
| `SMS_CHANNEL` | Default `2` (transactional) |
| `SMS_DLT_TEMPLATE_DRIVER_HIRE_TRIP_OTP` | DLT **content template id** for trip OTP (when approved) |

Restart **notification-service** after Flyway **V15** (template body update). On success, `notification_logs.provider_ref` is `sgh-job-*` or `sgh-msg-*` (not `dev-stub-*`). Failed sends log `status=FAILED` with `skip_reason`.

**Trip OTP SMS (super admin)** — **Driver hire → platform fees** → **Send trip start/end OTP via SMS**. Default **off** (no trip OTP SMS). **Push + buyer booking UI always run** when the driver requests OTP. When the flag is **on** and `HLM_SMS_ENABLED=true` with DLT ids, SMS is sent for `DRIVER_HIRE_TRIP_OTP` / `DRIVER_HIRE_TRIP_COMPLETE_OTP`; when off, notification-service logs `SKIPPED` / `DRIVER_HIRE_TRIP_OTP_SMS_DISABLED` for the SMS channel only.

**DLT template still pending?** Leave `HLM_SMS_ENABLED=false` and leave `SMS_DLT_TEMPLATE_DRIVER_HIRE_TRIP_OTP` empty — SMS stays stubbed until SMSGatewayHub gives you the content template id. Until then:

1. **Buyer booking page** (`/driver-hire/orders/{id}`) shows the latest trip OTP after the driver taps Send trip OTP.
2. **Buyer → Alerts** lists the same OTP in the notification body.
3. **Optional QA** — set `HLM_DRIVER_HIRE_FIXED_OTP=123456` on **order-service** and restart so every trip uses that code (remove before production).
4. **PUSH** when `FCM_ENABLED=true` (migration V16).

Add more events later by mapping `hyperlocalmart.sms.smsgatewayhub.dlt-template-ids.{EVENT_CODE}` in `application.yml`.

## Follow-ups

- Ensure backend sends PUSH to the correct **userId** for vendor/hub/agent events (not only buyers).
- Wire vendor/hub UI to `hlm-push-received` where poll-based alerts exist today.