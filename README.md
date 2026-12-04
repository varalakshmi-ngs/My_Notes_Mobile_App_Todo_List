# Nuhvin To-Do List & Remember Network

**Approved v1 Scope** â€” Personal accounts (registration, sign-in, rotating refresh session restoration, logout, password recovery), personal tasks & dashboard summaries with optimistic concurrency control, reminders & recurrence with device-local notifications, and read-only Profile/Settings with per-user local notification preferences.

> **Out of v1 scope:** Remote push delivery (`PUSH_DELIVERY_MODE=disabled` in release), offline mutation sync, Remember Network sharing, profile writes, and web client.
>
> **Release status:** Development / demo verified locally. Production release readiness remains **NOT READY** pending hosted CI, live Redis/BullMQ, Docker/staging verification, release signing, and native release device verification. An Expo Go QR demo does not close production release gates.

---

## Repository Layout

| Directory | Purpose |
| --- | --- |
| [backend](backend/) | Node.js / Express / TypeScript REST API, Mongoose models, durable reminder worker (`bullmq` or `mongo_poll`), scripts, and OpenAPI contract ([backend/openapi/openapi.yaml](backend/openapi/openapi.yaml)) |
| [mobile](mobile/) | Original bare React Native (`0.88.1` / React `19.3.0`) Android/iOS application and release baseline (`com.nuhvin.todo`) |
| [mobile-expo](mobile-expo/) | Expo Go demo target (Expo SDK 58) importing `../mobile/src` screens, navigation, hooks, and API client with `expo-secure-store` and `expo-notifications` adapters |

---

## Prerequisites

- **Node.js:** `22.x` (see [.nvmrc](.nvmrc)) and `npm`
- **Database:** MongoDB Atlas cluster (`nuhvin_demo` database with least-privilege database user and host IP allowed in Atlas Network Access) or local MongoDB Community Server
- **Expo Go Demo Phone:** Android or iOS device on the same LAN Wi-Fi running **Expo Go (SDK 58)**
- **Native Android Fallback (optional):** JDK 21 and Android SDK / `adb`

---

## 1. Backend Setup (`backend/`)

### 1.1 Environment Configuration (`backend/.env`)

1. Copy [backend/.env.example](backend/.env.example) to ignored `backend/.env`:
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
2. Set your local / Atlas values inside `backend/.env` (never commit `backend/.env` or paste credentials into logs or mobile configs):
   - **MongoDB Atlas demo mode:**
     ```dotenv
     NODE_ENV=development
     PORT=5000
     MONGODB_URI=mongodb+srv://<database-user>:<url-encoded-password>@<atlas-cluster-host>/nuhvin_demo?<atlas-options>
     CORS_ORIGIN=http://localhost:8081,http://192.168.1.102:8081,http://localhost:3000
     JWT_ACCESS_SECRET=<random-secret-at-least-32-characters>
     PASSWORD_RECOVERY_MODE=capture
     REMINDER_QUEUE_MODE=mongo_poll
     PUSH_DELIVERY_MODE=disabled
     ENABLE_SWAGGER=true
     ```
     - Ensure your host machine IP is listed in **Atlas Network Access**.
     - URL-encode any reserved characters (`@`, `:`, `/`, `#`, `?`, `%`) in the database password.
   - **Disposable local MongoDB fallback:**
     ```dotenv
     MONGODB_URI=mongodb://127.0.0.1:27017/nuhvin_demo
     ```
   - Notice: `REMINDER_QUEUE_MODE=mongo_poll` lets both API and worker run without Redis during local or Atlas demos. Use `REMINDER_QUEUE_MODE=bullmq` + `REDIS_URL` for Redis-backed queue verification.

### 1.2 Install, Build, Sync Indexes & Run

```powershell
cd backend
npm ci
npm run build
node dist/scripts/syncIndexes.js --dry-run
npm run db:indexes
```

Run the **API server** and **reminder worker** in two separate terminals:

```powershell
# Terminal 1 â€” API Server
cd backend
npm start
```

```powershell
# Terminal 2 â€” Durable Reminder Worker
cd backend
npm run worker:start
```

Verify health endpoints and contract:

- Live check: `http://127.0.0.1:5000/health/live`
- Readiness check (confirms MongoDB connection): `http://127.0.0.1:5000/health/ready`
- Swagger UI (dev only when `ENABLE_SWAGGER=true`): `http://127.0.0.1:5000/docs`
- OpenAPI specification: [backend/openapi/openapi.yaml](backend/openapi/openapi.yaml)

### 1.3 Seed Synthetic Demo Data & Smoke Test

With the API and worker running:

```powershell
cd backend
$env:API_BASE_URL="http://127.0.0.1:5000"
node scripts/seed_demo.mjs
node scripts/smoke_e2e.mjs
```

Default synthetic presenter account seeded by [backend/scripts/seed_demo.mjs](backend/scripts/seed_demo.mjs):

- Email: `demo.presenter@nuhvin.example`
- Password: `DemoPass1234` (override via `DEMO_USER_EMAIL` / `DEMO_USER_PASSWORD` env vars if desired)

---

## 2. Mobile Demo via Expo Go QR (`mobile-expo/`)

`mobile-expo` wraps `../mobile/src` without duplicating screens, navigation, or API services. It injects `ExpoSecureSessionStorage` (`expo-secure-store`) and `ExpoNotificationAdapter` (`expo-notifications` + `AsyncStorage`).

### 2.1 Configure API Base URL

1. Copy [mobile-expo/.env.example](mobile-expo/.env.example) to `mobile-expo/.env` (optional â€” if omitted, `mobile-expo/src/config/expoEnv.ts` auto-detects the Metro host IP on port `5000`):
   ```dotenv
   EXPO_PUBLIC_API_BASE_URL=http://<YOUR_LAN_IPV4>:5000
   ```
   > **Important:** Pass the origin only (no `/api/v1` suffix) â€” `resolveMobileEnvConfig` normalizes origin URLs and all endpoint calls already prepend `/api/v1/...`.

### 2.2 Windows Firewall & LAN Setup

Ensure the laptop and demo phone are on the same Wi-Fi network (Private network profile) and allow inbound LAN traffic on TCP `5000` (API) and `8081` (Metro):

```powershell
# Run in an elevated PowerShell prompt on the demo laptop
New-NetFirewallRule -DisplayName "Nuhvin Demo API (TCP 5000)" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Allow -Profile Private
New-NetFirewallRule -DisplayName "Nuhvin Expo Metro (TCP 8081)" -Direction Inbound -Protocol TCP -LocalPort 8081 -Action Allow -Profile Private
```

### 2.3 Launch Expo Go & Scan QR

```powershell
cd mobile-expo
npm ci
$env:EXPO_PUBLIC_API_BASE_URL="http://<YOUR_LAN_IPV4>:5000"
npm run start
```

- Scan the terminal QR code with **Expo Go (SDK 58)** on Android or the iOS Camera app (opening in Expo Go).
- If corporate/guest Wi-Fi blocks peer-to-peer LAN packets, use `npm run start:tunnel` for Metro and expose the backend API over an HTTPS tunnel URL in `EXPO_PUBLIC_API_BASE_URL`.

### 2.4 Expo Go Demo Notes vs. Native App

- **Local notifications:** `expo-notifications` delivers scheduled device-local reminders while running in Expo Go; OS background/reboot notification persistence and bare native `NotificationService` channels belong to the native `mobile/` build.
- **Session storage:** Uses `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) instead of `react-native-keychain`.

---


### 2.5 Expo Web Local Preview (`mobile-expo/`)

```powershell
cd mobile-expo
npm ci
$env:EXPO_PUBLIC_API_BASE_URL="http://localhost:5000"
npx expo start --web --port 8081
```

Open `http://localhost:8081` in your browser. Ensure `CORS_ORIGIN` in `backend/.env` includes `http://localhost:8081`.

---

## 3. Verification & Test Commands

```powershell
# Backend
cd backend
npm ci
npm run format:check
npm run lint
npm run typecheck
npm run openapi:validate
npm run build
npm test

# Mobile (shared React Native & unit/component tests)
cd mobile
npm ci
npm run format:check
npm run lint
npm run typecheck
npm test -- --watchAll=false

# Expo Web bundle check
cd mobile-expo
npm ci
npx tsc --noEmit
npx expo export --platform web --output-dir .expo-verify-web-dist
```
---

## 4. Native Mobile Baseline Fallback (`mobile/`)

If running on an Android emulator or USB-connected Android device instead of Expo Go:

```powershell
adb reverse tcp:5000 tcp:5000
adb reverse tcp:8081 tcp:8081

cd mobile
npm ci
npm start
```

In a second terminal:

```powershell
cd mobile
npm run android
```

---

## 5. Demo Walkthrough & Rehearsal Checklist

### Short Presenter Script (5â€“7 Minutes)

1. **Startup Check:** Confirm `GET /health/ready` returns `200` (`database: up`), worker process is polling, and phone scans Expo Go QR cleanly.
2. **Sign In & Session Restoration:** Sign in as `demo.presenter@nuhvin.example` (`DemoPass1234`), or register a fresh account. Kill/relaunch Expo Go app to show automatic refresh-session restoration without logging in again.
3. **Dashboard & Tasks:** Inspect Dashboard KPI cards (`Total`, `Pending`, `In Progress`, `Completed`, `Overdue`). Create a task, edit its priority/status, mark a task complete, and refresh summary counters.
4. **Reminders & Local Notifications:** Open Reminders, create a recurring (`DAILY`) or near-term reminder, grant OS notification permissions when prompted, and observe the local notification scheduled/triggered cleanly.
5. **Profile/Settings & Per-User Preferences:** Open Profile/Settings to view read-only account metadata and toggle per-user notification preferences (scoped per authenticated user in `@nuhvin/notification_prefs_v2`).
6. **Password Recovery & Logout:** Optionally trigger forgot-password request (`PASSWORD_RECOVERY_MODE=capture`), then sign out to verify token clearing and clean return to Sign In.

### Pre-Demo Rehearsal Checklist

- [ ] `backend/.env` exists locally (git-ignored) with valid `MONGODB_URI` (`nuhvin_demo`) and >=32-char `JWT_ACCESS_SECRET`
- [ ] `node dist/scripts/syncIndexes.js --dry-run` and `npm run db:indexes` succeeded
- [ ] `npm start` and `npm run worker:start` are running in separate terminals
- [ ] `http://127.0.0.1:5000/health/ready` returns HTTP `200`
- [ ] `node scripts/seed_demo.mjs` and `node scripts/smoke_e2e.mjs` succeeded
- [ ] Laptop LAN IP confirmed (`ipconfig`) and firewall rules open for TCP `5000` & `8081`
- [ ] Phone connected to same Wi-Fi, Expo Go SDK 58 installed, QR scan loads Dashboard without red-screen errors

