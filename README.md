# A+withbro

An offline-first Android app for university students that automatically files lecture board photos by **course** and **lecture date** using your weekly timetable, with optional backup to your own Google Drive.

---

## Features

- **Courses & Timetable:** Add courses with custom spine colours, codes, and teachers. Enter weekly class slots once with automatic overlap detection.
- **One-Thumb Camera & Auto-Filing:** Capture multiple board photos in a row without leaving the camera. Photos are automatically filed to the matching class (including a ±10-minute margin before and after), or to **Unsorted** outside class hours.
- **Date-Wise Browsing & Viewer:** Browse each course grouped by lecture date (newest or oldest first), multi-select to move or soft-delete, and inspect photos in a full-screen viewer with pinch-to-zoom, swipe, rotate, share, and optional manual date assignment for unknown-date photos.
- **Gallery Import:** Pick photos via the Android system Photo Picker (no broad gallery permission required), preview auto-filed destinations, skip duplicates by content hash, and offer to restore matches found in **Recently deleted**.
- **PDF Export:** Export one lecture date, a date range, or selected photos as A4 PDFs (one photo per page, oldest first, with course name and date), processed one image at a time with progress, cancellation, and automatic 25-photo part splitting.
- **Google Drive Backup & Restore (Optional):** Uses the restricted `drive.file` scope only (`A+withbro/` folder). Supports Wi-Fi-only uploads by default, resumable uploads with exponential backoff, background + foreground sync, permanent-delete sync, and idempotent restore after reinstall.
- **Offline-First & Accessible:** Works completely offline except for Drive backup/restore, supports Light/Dark/System themes, >= 48 dp touch targets, system font scaling, screen-reader labels, and reduce-motion.

---

## Tech Stack

| Area | Choice |
|---|---|
| Framework | React Native with Expo SDK 58 (TypeScript strict) |
| Navigation | Expo Router (`src/app/`) |
| Database | `expo-sqlite` (WAL mode, foreign keys, numbered migrations) |
| Lists & Images | `@shopify/flash-list` v2, `expo-image` |
| Camera & Media | `expo-camera`, `expo-image-picker`, `expo-image-manipulator`, `expo-file-system`, `expo-crypto` |
| PDF & Sharing | `expo-print`, `expo-sharing` |
| Backup & Sync | `@react-native-google-signin/google-signin`, Google Drive REST API v3, `expo-background-task`, `expo-task-manager`, `expo-network` |
| Testing | Jest + `ts-jest` + real in-memory SQLite (`node:sqlite`) |

---

## Project Structure

```text
src/
  app/          Expo Router screens and layouts
  features/     courses, timetable, capture, library, import, export, backup
  domain/       pure TypeScript types and business rules (zero React/Expo imports)
  data/         SQLite migrations, executor, and repositories
  platform/     camera/file system, Google auth, and Drive REST v3 adapters
  ui/           theme tokens, responsive layout helpers, and shared components
```

---

## Getting Started

### 1. Install dependencies
```bash
npm install
```

### 2. Environment variables (for Google Drive Backup)
Copy `.env.example` to `.env.local` (never commit `.env.local`):
```bash
cp .env.example .env.local
```
Set your Google OAuth **Web Client ID** in `.env.local`:
```env
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
```
For Google Drive backup on Android:
1. Enable the **Google Drive API** in Google Cloud Console.
2. Configure the **OAuth consent screen** (`External`), add the `https://www.googleapis.com/auth/drive.file` scope, and add your test Gmail accounts under **Audience → Test users**.
3. Create an **Android** OAuth client (`com.apluswithbro.app` + SHA-1 from `npx eas-cli@latest credentials -p android`) and a **Web application** OAuth client.

### 3. Run checks & tests
```bash
npm run typecheck   # npx tsc --noEmit
npm run lint        # npx expo lint
npm test            # Jest unit + real-SQLite repository tests
npx expo-doctor     # Verify Expo SDK package compatibility
```

### 4. Run on Android
- **Development build:**
  ```bash
  npx eas-cli@latest build --profile development --platform android
  npx expo start --dev-client
  ```
- **Standalone preview APK (smaller, minified, `arm64-v8a` & `armeabi-v7a`):**
  ```bash
  npx eas-cli@latest build --profile preview --platform android
  ```

---

## Documentation

- [PRD.md](PRD.md) — Product requirements and acceptance criteria
- [DESIGN.md](DESIGN.md) — Architecture, data model, and visual design tokens
- [IMPLEMENTATION.md](IMPLEMENTATION.md) — Milestone breakdown and verification plan
- [TESTING.md](TESTING.md) — Device QA checklist for Android phones
