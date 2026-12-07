# Reachify Android app

Expo + React Native. Talks to the website's `/api/mobile/*` routes over HTTPS.

## Run on your phone
1. Install **Expo Go** from the Play Store.
2. `cd mobile && npm install && npx expo start`
3. Scan the QR code. To use a local website, set `EXPO_PUBLIC_API_URL` (must be https for release builds).

## Build an APK
```
npm install -g eas-cli
eas login
eas build -p android --profile preview
```

## Screens
Today, Tasks (natural-language add, edit, delete), Habits, Goals, Settings.

## Security
- Sign-in token lives in Android secure storage (`expo-secure-store`).
- Sign-in uses the same lockout as the website.
- Backups are off. Cleartext HTTP is not allowed.
