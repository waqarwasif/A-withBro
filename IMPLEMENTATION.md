# A+withbro Implementation Plan

Source of truth: [PRD.md](file:///d:/A+withBro/PRD.md) and [DESIGN.md](file:///d:/A+withBro/DESIGN.md).

---

## Milestone 1: Project setup, database, courses, timetable, and import capture-time test

### 1.1 Expo project & toolchain setup
- **Task:** Initialize an Expo TypeScript (strict) project with Expo Router, `expo-sqlite`, `zustand`, `expo-image-picker`, `expo-file-system`, `expo-haptics`, `@expo-google-fonts/bricolage-grotesque`, `@expo-google-fonts/atkinson-hyperlegible`, `expo-font`, and Jest (with real SQLite for DB tests). Configure `app.json` (Android package, theme, plugins) and `tsconfig.json` (`strict: true`, path aliases if desired).
- **Verify:** `npx tsc --noEmit` passes with 0 errors; `npx expo-doctor` passes; development build compiles and launches on an Android phone.

### 1.2 Architecture skeleton & UI design tokens
- **Task:** Create the folder structure from `DESIGN.md` Section 2 (`src/app/`, `src/features/`, `src/domain/`, `src/data/`, `src/platform/`, `src/ui/`). Implement light/dark color tokens, typography scale (28, 20, 16, 13 with Bricolage Grotesque & Atkinson Hyperlegible), spacing/radius constants, and base shared UI components (48 dp+ touch targets, accessible labels) in `src/ui/`.
- **Verify:** TypeScript compiles cleanly; a smoke screen renders light and dark themes with both loaded fonts on device.

### 1.3 SQLite database & numbered migrations
- **Task:** Implement `src/data/db.ts` and `src/data/migrations.ts` using `expo-sqlite` (`openDatabaseAsync` / `SQLiteProvider` `onInit`). Enable `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL`. Create numbered migration v1 with `courses`, `slots`, `photos`, indexes (`idx_photos_course_date`, `idx_photos_hash`), and `settings`. Track schema version via `PRAGMA user_version`.
- **Verify:** Jest test against real SQLite (not a mock) verifies migration v1 creates all tables/indexes idempotently and enforces `CHECK`, `UNIQUE COLLATE NOCASE`, and foreign key constraints; app boots on device without DB errors.

### 1.4 Domain types & pure filing rule (`src/domain/`)
- **Task:** Define domain types (`Course`, `Slot`, `Photo`, etc.) and implement `fileFor(localDateTime, slots)` in `src/domain/filing.ts` (zero React/Expo imports), plus slot overlap detection (`findOverlappingSlot`). Weekday convention: `0 = Sunday .. 6 = Saturday` (matching `Date.getDay()`).
- **Verify:** Jest unit tests cover: inside a slot, 10-min before/after margins, overlapping margin tie-breaking (actual slot wins > nearest boundary > earlier class), back-to-back classes, no match -> `null`, and midnight boundary. All tests pass.

### 1.5 Courses feature (repository, service, UI)
- **Task:** Implement `courses` repository (`src/data/repositories/coursesRepo.ts`) and feature service (`src/features/courses/`). Support creating (name required, unique ignoring case, optional code/teacher, color), renaming, archiving, and deleting courses (confirmation dialog defaulting to moving photos to Unsorted; if user chooses not to move to Unsorted, soft-delete active photos to Recently deleted with `course_id = NULL`, and also clear `course_id = NULL` on any already soft-deleted photos so no photo row points to the deleted course). Build the Courses list / Home shell and Onboarding (add courses, skippable).
- **Verify:** Jest tests against real SQLite cover case-insensitive uniqueness, archive toggle, and both delete modes (including soft-deleted photos having `course_id` cleared). Manual test on Android: add, rename, archive, and delete a course, and verify persistence across app restart.

### 1.6 Timetable feature (repository, service, UI)
- **Task:** Implement `slots` repository (`src/data/repositories/slotsRepo.ts`) and timetable service (`src/features/timetable/`). Reject overlapping slots with an error naming the clashing course. Build the Timetable week-list screen to add, edit, and delete slots, plus the skippable Onboarding timetable step.
- **Verify:** Unit tests cover overlap rejection and `end_min > start_min` validation. Manual test on Android: add valid slots, attempt an overlapping slot and confirm the clashing class name is shown, edit/delete slots, and verify persistence across restart.

### 1.7 Import capture-time test (device validation)
- **Task:** Build a minimal "Test Capture Time" screen/action using `expo-image-picker` (`allowsMultipleSelection: true`, `exif: true`, `allowsEditing: false`) that displays each picked photo's returned URI, `exif.DateTimeOriginal`, `exif.DateTime`, and parsed local date/time (or "Missing EXIF").
- **Verify:** Run on two different Android phone brands (if available) with: (a) a newly taken camera photo, (b) an older gallery photo, and (c) a screenshot/WhatsApp image. Record and report which photos retain `DateTimeOriginal` before planning Milestone 3.

---

## Milestone 2: Camera, auto-filing, browsing, and viewer

### 2.1 File storage & image processing adapter
- **Task:** Implement `src/platform/files.ts` using modern `expo-file-system` (`File`, `Directory`, `Paths.document`, `Paths.cache`) and `expo-image-manipulator` (`ImageManipulator.manipulate`). Support hashing source files, resizing long edge to <= 2560 px, saving JPEG at ~0.8 quality to `photos/<id>.jpg`, startup cleanup of temp files, and reporting DB rows with missing files.
- **Verify:** Unit/device test confirms output image dimensions <= 2560 px, back-row whiteboard text remains readable, and failed DB insert deletes the written file.

### 2.2 Photos repository & capture flow
- **Task:** Implement `photosRepo.ts` and `src/features/capture/` service. Build the Camera screen with `expo-camera`, persistent centre camera FAB reachable with one thumb, top course chip (auto-selected via `fileFor`, manually overridable before/after capture), multi-shot flow, light haptic, and shrink-into-chip animation (respecting reduce-motion).
- **Verify:** Manual test on Android: launch-to-camera < 2s, take multiple photos, switch course chip, kill app mid-save / restart and confirm no orphaned DB rows or lost saved photos.

### 2.3 Home timeline, Course view, & Browsing
- **Task:** Complete Home screen (Today's classes timeline + active courses + Unsorted), Course screen grouped by `lecture_date` (newest-first / oldest-first toggle) using FlashList v2 (`@shopify/flash-list`) and `expo-image`, and multi-select bulk move / soft-delete (`deleted_at`).
- **Verify:** Smooth scrolling test with 3,000 seeded photo rows; verify editing timetable does not move already-filed photos and manual moves are preserved.

### 2.4 Full-screen Photo Viewer & Recently deleted
- **Task:** Build Viewer screen with swipe between photos, pinch-to-zoom, rotate, move to course, share (`expo-sharing`), and soft-delete. Build Settings -> Recently deleted screen with restore, permanent delete, and 30-day auto-purge.
- **Verify:** Manual test on Android: swipe, zoom, rotate, move, share, soft-delete, restore, and permanent delete all work offline.

---

## Milestone 3: Gallery import and PDF export

### 3.1 Gallery import flow
- **Task:** Implement `src/features/import/` using `expo-image-picker` (and any fallback identified in Milestone 1.7). Read capture time, run `fileFor`, detect duplicate `content_hash`, show Import Preview grouped by destination (editable before saving, missing time -> Unsorted, never using import date), and copy/compress into app storage.
- **Verify:** Unit tests for EXIF date parsing and duplicate-hash skipping; manual test on Android confirming originals are untouched, duplicates are skipped, and photos without capture time go to Unsorted.

### 3.2 PDF export flow
- **Task:** Implement `src/features/export/` using `expo-print` and `expo-sharing`. Support exporting one lecture date, a date range, or selected photos; one photo per A4 page, oldest first, with course name and date; downscale images one at a time; show progress and allow cancellation; open system share sheet.
- **Verify:** Manual test on Android: export a single lecture, a date range, cancel mid-export, and run a 100-photo export stress test on a low-memory phone (splitting into parts if needed).

---

## Milestone 4: Drive backup and restore

### 4.1 Google Sign-In & Drive REST v3 adapter
- **Task:** Configure `@react-native-google-signin/google-signin` (`drive.file` scope only) and implement `src/platform/auth.ts` and `src/platform/drive.ts` (Drive REST API v3: `A+withbro/` folder, `photos/<id>.jpg` resumable uploads, `manifest.json` read/write, permanent delete sync).
- **Verify:** Sign in/out on Android device; verify app only sees/creates files in `A+withbro/` and signing out keeps local photos.

### 4.2 Background & foreground sync + Restore
- **Task:** Implement `src/features/backup/` with `expo-background-task` + `expo-task-manager`, `expo-network` (to enforce the Wi-Fi-only setting), and foreground-open sync, Wi-Fi-only default setting, exponential backoff retries, last-backup / pending-count / error status in Settings, single-active-device manifest check, and idempotent Restore flow.
- **Verify:** Test backup with Wi-Fi only vs mobile data, simulate Drive full / offline errors, trigger `triggerTaskWorkerForTestingAsync()`, reinstall app, and restore courses, timetable, and photos cleanly.

---

## Milestone 5: Polish, device testing, and student trial

### 5.1 Accessibility, storage & edge-case polish
- **Task:** Audit 48 dp+ touch targets, system font scaling, screen-reader labels, reduce-motion support, storage-used calculation in Settings, and empty-state copy from `DESIGN.md`.
- **Verify:** Accessibility pass with Android TalkBack and largest system font size; verify no layout clipping or unreadable contrast.

### 5.2 Multi-device QA & trial readiness
- **Task:** Run full manual QA checklist from `DESIGN.md` Section 7 across at least 3 Android phones (offline capture, mid-save kill, old photo import, 100-page PDF export, reinstall + Drive restore). Build release APK/AAB for NEDUET trial.
- **Verify:** All automated tests and `tsc --noEmit` pass; all manual test cases signed off on 3 devices; release build installs and passes smoke test.
