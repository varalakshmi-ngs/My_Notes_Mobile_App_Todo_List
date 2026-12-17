# Nuhvin To-Do Mobile App (React Native Community CLI)

Standalone native React Native (Android & iOS) mobile application using React Native Community CLI and Hermes. Expo has been completely removed.

## Native Architecture & Key Dependencies

- **React Native**: `0.88.1` with Hermes and React Native Community CLI (`@react-native-community/cli`).
- **Secure Storage**: `react-native-keychain` (Android Keystore / iOS Keychain) for refresh session context, installation UUID, and per-account SQLCipher database keys.
- **Encrypted Offline Storage**: `@op-engineering/op-sqlite` configured with `"op-sqlite": { "sqlcipher": true }` for per-account encrypted SQLite databases (`tasks`, `reminders`, `notification_inbox`, `sync_outbox`, `sync_metadata`, `notification_schedule`, `schema_migrations`).
- **Secure UUIDs**: `react-native-get-random-values` (imported at top of `index.js`) + `uuid` (`src/shared/security/idGenerator.ts`).
- **Network Monitoring & Sync**: `@react-native-community/netinfo` + `src/services/sync/syncEngine.ts` with dependency-ordered outbox, exponential backoff + jitter, idempotency keys, and incremental pull cursors.
- **Device Identity**: `react-native-device-info` (`src/services/security/deviceIdentityService.ts`) for stable installation UUID and non-invasive device metadata.
- **Notifications**: Native `NuhvinNotificationBridge` (Android AlarmManager/channels & iOS UNUserNotificationCenter) + `@react-native-firebase/app` & `@react-native-firebase/messaging` for FCM/APNs remote push and tap navigation.

## Setup

### 1. Install Dependencies

```sh
cd mobile
npm install
```

### 2. Environment Configuration

Configure your API origin and environment in `src/shared/constants/env.ts` or build-time environment variables (never hardcode production secrets).

### 3. Android

```sh
npm start
npm run android
```

### 4. iOS

```sh
cd ios
bundle install
bundle exec pod install
cd ..
npm run ios
```

## Security & Offline Features

- **Account Isolation**: Each authenticated account uses a separate SQLCipher-encrypted SQLite database with an opaque filename and a dedicated 256-bit key stored in Keychain/Keystore.
- **Offline Session Restoration**: Previously authenticated users can unlock their own encrypted local data offline within the bounded 14-day offline authorization window; revoked/expired sessions immediately lock local access on reconnect.
- **Device Management**: Accounts support up to 3 active device sessions, with login history, approximate IP-based location, and remote device sign-out in Profile → Signed-in devices.
- **Native Permissions**: Notification permissions are requested contextually (`POST_NOTIFICATIONS` on Android 13+); task and reminder management remain usable even if notification permission is denied.
