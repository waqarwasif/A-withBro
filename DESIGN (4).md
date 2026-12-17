# A+withbro: Design Document (v1.0)

Companion file: PRD.md. Feature IDs (F1 to F8) refer to it.

## 1. Stack
| Area | Choice |
|---|---|
| Framework | React Native with Expo (development build), TypeScript strict |
| Navigation | Expo Router |
| Database | expo-sqlite |
| State | SQLite is the source of truth; Zustand for temporary UI state |
| Camera | expo-camera |
| Gallery import | expo-image-picker (multi-select, EXIF on) |
| Files and compression | expo-file-system (`File`, `Directory`, `Paths`), expo-image-manipulator (`ImageManipulator.manipulate`), expo-crypto |
| PDF and sharing | expo-print, expo-sharing |
| Backup | @react-native-google-signin/google-signin, Drive REST API v3 |
| Background work & network | expo-background-task, expo-task-manager, expo-network |
| Lists and images | @shopify/flash-list (v2, no `estimatedItemSize`), expo-image |

Use the latest stable Expo SDK and check its current documentation for each API before writing code. No backend server.

## 2. Architecture
Layers: screens, then feature services, then repositories and adapters, then SQLite, the file system and Drive. Screens never run SQL or call Drive directly.

```
src/
  app/            routes
  features/       courses, timetable, capture, library, import, export, backup
  domain/         types and pure rules (filing.ts)
  data/           db, migrations, repositories
  platform/       camera, files, drive, auth adapters
  ui/             tokens and shared components
```

Keep `domain/` free of React and Expo imports so it can be unit tested and reused for desktop.

## 3. Data model
IDs are UUID strings. Instants are UTC milliseconds. `lecture_date` is the local date (YYYY-MM-DD) fixed at capture, so travel or clock changes don't move lectures.

```sql
CREATE TABLE courses (
  id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE,
  code TEXT, teacher TEXT, color TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE slots (
  id TEXT PRIMARY KEY,
  course_id TEXT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0 = Sunday .. 6 = Saturday (Date.getDay())
  start_min INTEGER NOT NULL, end_min INTEGER NOT NULL,
  CHECK (end_min > start_min)
);
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  course_id TEXT REFERENCES courses(id),      -- NULL means Unsorted
  file_name TEXT NOT NULL,                    -- relative, never absolute
  content_hash TEXT NOT NULL,                 -- hash of the source file
  captured_at INTEGER, lecture_date TEXT,     -- NULL when unknown
  source TEXT NOT NULL CHECK (source IN ('camera','import')),
  width INTEGER, height INTEGER, bytes INTEGER,
  deleted_at INTEGER,
  drive_file_id TEXT,
  backup_state TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX idx_photos_course_date ON photos(course_id, lecture_date);
CREATE INDEX idx_photos_hash ON photos(content_hash);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
```

Enable foreign keys and use numbered migrations.

## 4. Core flows

### Filing rule (pure function)
`fileFor(localDateTime, slots) -> courseId | null`, implementing F4. Unit test: inside a slot, both margins, back-to-back classes, no match, midnight.

### Capture
1. Camera returns a temporary file.
2. Hash it (`expo-crypto`), resize the long edge to at most 2560 px using `ImageManipulator.manipulate()`, save as JPEG at about 0.8 quality. Test that back-row writing stays readable and adjust.
3. Move it to `Paths.document/photos/<id>.jpg` using `expo-file-system` (`File`, `Directory`, `Paths`).
4. Insert the row. If the insert fails, delete the file.

On startup, remove leftover temporary files, purge photos deleted more than 30 days ago, and report rows with missing files.

### Import
Pick, read EXIF `DateTimeOriginal`, run the filing rule, preview, confirm, then save as above. Skip matching hashes for active photos; if a match is in Recently deleted, offer to restore it. A missing or invalid time goes to Unsorted.

### PDF
Build HTML with one image per A4 page. Use downscaled base64 copies and process them one at a time. Test a 100-photo export on a low-memory phone. If it fails, split into parts.

### Backup
- Scope: `drive.file` only.
- Drive folder `A+withbro/`, with `photos/<id>.jpg` and `manifest.json` (schema version, courses, slots, photo records).
- Upload new photos with resumable uploads, then update the manifest. Retry with increasing delays.
- Before uploading, check by stored ID to avoid duplicates.
- Permanent deletion on the phone deletes the Drive copy.
- Restore: read the manifest, download missing files, insert rows. It must be safe to run again after an interruption.
- v1 supports one active phone per account. If the manifest was written by another device, ask the user to restore before uploading.

Google Cloud setup: enable the Drive API, configure the consent screen, and create OAuth clients matching the package name and signing certificate (debug and release).

## 5. Screens
Bottom bar: **Courses**, a large centre **camera** button, **Settings**.

| Screen | Contents |
|---|---|
| Onboarding | Add courses, add timetable, both skippable |
| Courses (home) | Today's classes as a timeline, then course list and Unsorted |
| Course | Lectures grouped by date, select, export |
| Viewer | Full-screen photo, move, rotate, share, delete |
| Camera | Course chip at top, shutter, last photo, done |
| Import preview | Photos grouped by destination, editable |
| Timetable | Week list, add and edit slots |
| Settings | Backup, storage used, theme, Recently deleted |

```
+--------------------------+
| A+withbro        Import  |
| Today                    |
| 09:00  Digital Logic   3 |
| 11:00  Sustainability  0 |
| Courses                  |
| | Digital Logic      42  |
| | Sustainability     18  |
| | Unsorted            5  |
| Courses   (O)   Settings |
+--------------------------+
```

## 6. Visual design
The idea: a calm, organised notebook where the board photos are the colourful part. It should feel polished and smooth, not like a template.

### Colour tokens
| Token | Light | Dark |
|---|---|---|
| background | #FAFAFD | #121018 |
| surface | #FFFFFF | #1C1926 |
| text | #1B1826 | #F2F0F8 |
| muted | #625E70 | #AAA5BA |
| primary | #604CC3 | #9C8CF0 |
| accent (camera button, dark icon) | #FF6600 | #FF7A1F |
| success (backed up) | #8FD14F | #8FD14F |

Never put small white text on the orange or green. Pair status colours with an icon or word.

### Type
Headings: Bricolage Grotesque. Body: Atkinson Hyperlegible. Load through expo-google-fonts. Sizes: 28, 20, 16, 13.

### Layout and motion
- 4 px spacing base; 20 px screen margin.
- Full-width rows with a course colour spine, not a grid of identical cards. No three-cards-in-a-row layouts.
- Radius: 8 px for thumbnails, 16 px for sheets, circle for the camera button.
- One signature motion: after capture, the photo shrinks into the course chip. Respect reduce-motion.
- Light haptic on capture.
- Touch targets at least 48 dp; support system font scaling and screen-reader labels.

### Interface text
- Empty course: "No lectures yet. Take a photo of the board to start."
- Unsorted: "These didn't match a class time. Move them to a course."
- Backup error: "Backup paused. Your Google Drive is full. Photos are still on this phone."

## 7. Testing
- Unit tests for the filing rule and repositories.
- Manual tests on at least three Android phones: capture offline, kill the app mid-save, import old photos, export 100 pages, restore after reinstall.

## 8. Instructions for the build agent
1. Follow the milestones in PRD.md section 10, one at a time.
2. After each, run type checks and tests, and report what works on a real device.
3. Don't add features listed as out of scope.
4. Ask before changing the stack or data model.
