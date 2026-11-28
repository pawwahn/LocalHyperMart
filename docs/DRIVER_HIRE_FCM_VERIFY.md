# Driver hire — FCM verification checklist

Use this after enabling hire-a-driver in a pilot town. One paid booking should produce **SMS + PUSH** to each invited driver (`DRIVER_HIRE_REQUEST`).

## Prerequisites

| Item | Check |
|------|--------|
| Town | `driverHireEnabled` + booking fee configured (super-admin town settings) |
| Driver | Approved, subscription **ACTIVE**, **online** on the booking date, not on blocked dates |
| Buyer | Logged in; town selected; driver picked in hire flow |
| Agent APK | Built with `@capacitor/push-notifications`, `google-services.json` in `web/delivery-portal/android-agent` |
| Driver login | Native app, notifications **allowed**, signed in as **HIRE_DRIVER** |
| notification-service | `FCM_ENABLED`, `FCM_PROJECT_ID`, `FCM_CREDENTIALS_PATH` set for real sends (optional for stub test) |

## Step 1 — Device token registered

After driver logs in on the APK:

```sql
-- user-service DB
SELECT user_id, app_type, platform, left(fcm_token, 12) AS token_prefix, last_used_at
FROM device_tokens
WHERE app_type = 'DELIVERY'
ORDER BY last_used_at DESC
LIMIT 10;
```

You must see the driver’s `user_id` with `app_type = DELIVERY`. If missing:

- Re-login on the **native** app (not browser only).
- Confirm `POST /api/v1/users/me/devices` returns 201 (gateway + JWT).

Internal check (service mesh):

```http
GET /api/v1/internal/users/{driverUserId}/device-tokens?appType=DELIVERY
```

## Step 2 — Stub mode (local / FCM off)

Keep `FCM_ENABLED=false`. Run one hire booking through payment success (dev webhook stub is fine).

**notification-service logs** (grep):

```text
driver_hire_push stub (FCM_ENABLED=false) event=DRIVER_HIRE_REQUEST userId=... orderId=... providerRef=dev-stub-...
```

**notification DB:**

```sql
SELECT event_code, channel, status, provider_ref, recipient_user_id, order_id, created_at
FROM notification_log
WHERE event_code = 'DRIVER_HIRE_REQUEST'
  AND channel = 'PUSH'
ORDER BY created_at DESC
LIMIT 5;
```

Expect `status = SENT` and `provider_ref` like `dev-stub-*` per invited driver.

If you see `driver_hire_push skipped: no DELIVERY device tokens` — fix Step 1 before enabling FCM.

## Step 3 — Real FCM (pilot device)

1. Set env on notification-service:

   ```bash
   FCM_ENABLED=true
   FCM_PROJECT_ID=your-firebase-project
   FCM_CREDENTIALS_PATH=/path/to/service-account.json
   ```

2. Restart notification-service.

3. Kill the driver app (swipe away), keep driver **online**.

4. Buyer places hire booking and completes payment.

5. **Logs:**

   ```text
   driver_hire_push sending event=DRIVER_HIRE_REQUEST appType=DELIVERY userId=... orderId=... deviceCount=1
   driver_hire_push sent event=DRIVER_HIRE_REQUEST userId=... orderId=... providerRef=...
   ```

6. **Device:** system notification → tap → app opens **/hire-driver**; invite visible on home.

## Step 4 — SMS fallback (same event)

Same booking should also log SMS rows:

```sql
SELECT channel, status, left(body, 80) AS body_preview
FROM notification_log
WHERE event_code = 'DRIVER_HIRE_REQUEST'
  AND recipient_user_id = '{driverUserId}'
ORDER BY created_at DESC;
```

## Failure quick map

| Symptom | Likely cause |
|---------|----------------|
| No PUSH log rows | Payment didn’t reach `markOnlinePaid` / invites not created |
| `NO_ACTIVE_TEMPLATE` | Flyway V11 not applied on notification-service |
| `fcm-no-devices` + warn skip | Token not registered or wrong `appType` (must be **DELIVERY**) |
| Stub ok, FCM fails | Credentials path, project id, or invalid/expired FCM token |
| Push to buyer app instead | Old `PushAppTypeResolver` — `DRIVER_HIRE_REQUEST` must resolve to **DELIVERY** |
| No notification when app open | Normal; poll/sound still runs. FCM is for background/killed app |

## One-liner log watch (PowerShell)

```powershell
# While reproducing a test booking:
Get-Content .\logs\notification-service.log -Wait | Select-String 'driver_hire_push'
```

Adjust path to your log file or Docker `kubectl logs -f` target.

## Related

- [PUSH_NOTIFICATIONS.md](./PUSH_NOTIFICATIONS.md) — FCM env and architecture
- Order flow: `DriverHireOrderService` → `NotificationClient.notifyDriverHireRequest` after payment + invites