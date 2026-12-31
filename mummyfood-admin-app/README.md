# MummyFood Order Desk — Production Admin Mobile App (Phase 2)

Private React Native (TypeScript) Android application connected to `mummyfood-admin-backend` (PostgreSQL + Upstash Redis Sync Worker + Existing MummyFood Hub Website).

All Phase 1 mock/demo orders, sample users, and fake alerts have been removed.

## Native Repeating Order Alert Architecture (Android)
- **`OrderAlertForegroundService.kt` (`FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK`):** Loops `res/raw/order_alert.wav` + device vibration at configurable intervals (`5s / 8s / 12s / 20s`) while any order remains unacknowledged.
- **Per-Order Alert Isolation (`OrderAlertState.kt`):** Tracks each pending `orderId` individually with unique notification IDs on channel `MUMMYFOOD_NEW_ORDERS`.
- **Strict Stop Rule:** Opening the app, viewing order details, or dismissing a tray notification does **not** stop the alarm. Only explicit **ACCEPT ORDER** or **REJECT ORDER** confirmed (`HTTP 200`) by the backend invokes `OrderAlertModule.acknowledgeOrder(orderId)`.
- **`OrderAlertFirebaseService.kt`:** Extends `ExpoFirebaseMessagingService` to wake up the foreground alert service directly on high-priority FCM `NEW_ORDER` data messages even when the app is terminated or locked.

## Firebase Android Packaging (`google-services.json`)
To enable FCM delivery when the app is completely closed:
1. Add your Firebase project's `google-services.json` (`com.mummyfoodhub.admindesk`) to `android/app/google-services.json`.
2. Add the Google Services Gradle plugin (`com.google.gms.google-services`) in `android/build.gradle` & `android/app/build.gradle` and run a release APK build.

## Phone Setup for Reliable Alerts
1. Install the signed APK on the owner's Android device.
2. Grant **Notifications** permission when prompted.
3. Open Android **Settings -> Apps -> MummyFood Order Desk -> Battery -> Unrestricted**.
4. Ensure **Do Not Disturb** is disabled or permits MummyFood Order Desk notifications.

*(Note: Android OEM battery savers, DND rules, or network loss can still delay OS delivery; no mobile app can bypass OS-level restrictions.)*
