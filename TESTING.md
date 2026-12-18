# A+withbro Device Testing Checklist (3 Android Phones)

Run this checklist on **three different Android phone models/brands** (including one low-RAM or older device) before the student trial.

| Device # | Brand & Model | Android Version | RAM / Storage | Build Type |
|---|---|---|---|---|
| Phone 1 | | | | `preview` APK |
| Phone 2 | | | | `preview` APK |
| Phone 3 | | | | `preview` APK |

---

## 1. Cold Launch & Offline Capture
- [ ] Enable Airplane mode (fully offline).
- [ ] Launch A+withbro and tap the centre **Camera** button; verify camera is ready in under 2 seconds.
- [ ] Verify the top course chip auto-selects the current class (including ±10 min margin) or **Unsorted** outside class hours.
- [ ] Take 5 photos in a row without leaving the camera; verify light haptic fires and each photo is saved before the thumbnail updates.
- [ ] Change the course chip *after* taking a photo and verify the last photo moves to the new course.
- [ ] Open the course and zoom in on back-row board handwriting to confirm readability at 2560 px / 0.8 JPEG.

## 2. Crash & Mid-Operation Recovery
- [ ] **Kill app mid-save:** Take a photo and immediately swipe the app away from Recents. Reopen A+withbro and verify there are no missing-file errors or broken thumbnails.
- [ ] **Kill app mid-import:** Start importing 10+ photos, kill the app mid-way, reopen, and verify already-imported photos are intact and re-importing skips them cleanly.
- [ ] **Kill app mid-backup:** Start **Back up now**, kill the app after a few uploads, reopen, and run **Back up now** again; verify no duplicate photos appear in Google Drive `A+withbro/photos/`.
- [ ] **Low storage:** On a phone with < 5 MB free (or simulated full storage), verify saving a photo shows a clear storage-full message without crashing or corrupting the database.

## 3. Gallery Import & EXIF Handling
- [ ] Tap **Import** and pick: (a) a camera photo from class time, (b) an older gallery photo, (c) a screenshot/WhatsApp image (no EXIF `DateTimeOriginal`).
- [ ] Verify (c) defaults to **Unsorted** with no date (never the import date).
- [ ] Edit one destination in Import Preview, confirm, and verify originals in the phone's gallery remain untouched.
- [ ] Re-import the same active photo → verify it is detected and skipped.
- [ ] Soft-delete a photo, then re-import it → verify Preview offers **Will restore** from Recently deleted.
- [ ] Enable **Set date for unknown-date photos** in **Settings**, open an unknown-date photo in the Viewer, tap **Set date**, and verify it saves.

## 4. Browsing, Timetable & 100-Page PDF Export
- [ ] Edit a timetable slot and verify already-filed photos stay in their original course.
- [ ] Archive a course, book another course in its slot, then try to unarchive → verify the overlap warning appears.
- [ ] Delete a course and test **Move photos to Unsorted** (default).
- [ ] **100-photo PDF export:** In a course with 100 photos (especially on the lowest-RAM phone), export all photos to PDF. Verify progress updates, **Cancel export** works mid-run, and a full export splits into 25-photo parts, oldest first, with course name & date on each A4 page, and opens the share sheet.

## 5. Google Drive Backup & Reinstall Restore
- [ ] Verify backup is **Off** until enabled and signed in.
- [ ] With **Wi-Fi only** on, verify mobile data pauses backup with `"Backup paused. Waiting for Wi-Fi."`
- [ ] Soft-delete a photo → verify it stays in Drive; permanently delete it in **Recently deleted** and sync → verify it is deleted from Drive.
- [ ] **Reinstall & Restore:** Uninstall the app (or clear storage), install the `preview` APK fresh, sign in on **Settings → Google Drive Backup**, tap **Restore from Google Drive**, and verify all courses, timetable slots, and photos return cleanly.

## 6. Accessibility, Themes & Storage
- [ ] Switch between **Light**, **Dark**, and **System** themes; verify contrast on all screens.
- [ ] Set Android **Display size / Font size** to Largest; verify no text is clipped or overlapping.
- [ ] Enable **TalkBack** and **Remove animations (Reduce motion)**; verify all buttons have clear labels, >= 48 dp touch targets, and animations are disabled/minimized.
- [ ] Check **Storage used** in **Settings** matches the library size.
