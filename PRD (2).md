# A+withbro: Product Requirements Document (v1.0)

Owner: Waqar. Date: 16 December 2026. Companion file: DESIGN.md.

## 1. Summary
A+withbro is a mobile app that files lecture board photos by course and date, using the student's timetable. Version 1 targets Android, works offline and offers optional backup to the student's own Google Drive.

## 2. Problem
Students photograph the board when they can't keep up with note-taking. The photos pile up in the gallery, mixed across courses, and are hard to find at exam time.

## 3. Users
University students who photograph lecture boards. First trial group: students at NEDUET.

## 4. Goals and success measures
These targets are starting points to check in the trial.

| Goal | Target |
|---|---|
| Photos filed correctly without manual moves | 90% or more of in-class photos |
| Time to find a known lecture | Under 10 seconds |
| Time from app launch to camera ready | Under 2 seconds on a mid-range phone |
| Continued use | At least half of trial users active after 4 weeks |

## 5. Scope
**In v1:** courses, timetable, camera capture, auto-filing, date-wise browsing, photo viewer, gallery import, PDF export, Google Drive backup and restore, light and dark themes.

**Not in v1:** text search or OCR, desktop app, iOS release, class sharing, AI summaries or quizzes, board cleanup, app accounts, our own server.

## 6. User stories and acceptance criteria

### F1. Courses
As a student, I can add my courses so each has its own folder.
- A course has a name (required, unique ignoring case), an optional code, an optional teacher and a colour.
- I can rename, archive and delete a course.
- Archived courses stay excluded from Today, auto-filing and overlap checks. If restoring (unarchiving) a course would create an overlapping slot, the app warns me.
- Deleting a course asks for confirmation and offers to move its photos to Unsorted. That is the default choice; otherwise active photos move to Recently deleted (`course_id` cleared) and no photo row may still point to the deleted course.

### F2. Timetable
As a student, I can enter my weekly class times once.
- A slot has a course, weekday, start time and end time.
- A course can have several slots.
- Overlapping slots are rejected, with the clashing class named.

### F3. Capture
As a student, I can photograph the board quickly.
- The app has a camera button reachable with one thumb from every main screen.
- The camera shows which course the photo will be filed under.
- I can change the course before or after capture.
- I can take several photos in a row without leaving the camera.
- A photo is saved to app storage before the success state appears.

### F4. Auto-filing
- A photo is assigned to the slot matching its weekday and local time, including 10 minutes before the start and 10 minutes after the end.
- If two slots match because of the margin, the slot whose actual time range contains the photo wins. Otherwise the nearest boundary wins. A tie goes to the earlier class.
- If no slot matches, the photo goes to Unsorted.
- Editing the timetable never moves photos that are already filed.
- A manual move is never overwritten by the app.

### F5. Browsing
- Home lists today's classes and all active courses.
- A course screen groups photos by lecture date, newest first, with an option for oldest first.
- The viewer supports swipe, pinch zoom, rotate, move, share and delete.
- I can select several photos to move or delete.
- Deleted photos stay in Recently deleted for 30 days, and photos deleted more than 30 days ago are purged when the app starts.

### F6. Gallery import
- I pick photos with the system photo picker, so the app never needs access to my whole gallery.
- The app reads the capture time, then shows a preview of where each photo will go. I confirm before anything is saved.
- Photos with no reliable capture time go to Unsorted. The import date is never used as the lecture date.
- Originals are copied, not moved or deleted.
- Importing the same file again is detected and skipped. If an imported photo matches one in Recently deleted, offer to restore it.

### F7. PDF export
- I can export one lecture date, a date range or selected photos from a course.
- One photo per page, oldest first, with course name and date on each page.
- Large exports show progress and can be cancelled.
- The finished PDF opens the system share sheet.

### F8. Drive backup and restore
- Backup is off until I turn it on and sign in with Google.
- The app can access only the files it created.
- Photos and course data upload in the background when the system allows, and whenever the app is opened.
- Uploads are Wi-Fi only by default, with a setting to allow mobile data.
- The app shows the last backup time, the number waiting and any error.
- After reinstalling, I can sign in and restore courses, timetable and photos.
- Signing out keeps local photos.

## 7. Non-functional requirements
- Android first; code should not block a later iOS build.
- All features except backup and restore work offline.
- Smooth scrolling with 3,000 photos.
- No ads and no third-party analytics in v1.
- Photos stay on the phone unless the student enables backup or shares them.
- No photo may be lost if the app is closed during capture, import or upload.

## 8. Permissions
Camera when first capturing. Network for backup. No broad gallery or location permission.

## 9. Risks
| Risk | Response |
|---|---|
| Picked gallery photos may arrive without a capture time | Test on real phones in the first milestone |
| Classes get rescheduled | Course chip in camera and easy bulk move |
| Low phone storage | Compress photos and show storage used in Settings |
| Drive is full or access is removed | Keep local copies, show a clear error, retry later |
| Android battery limits delay background uploads | Also run backup when the app opens |

## 10. Milestones
1. Project setup, database, courses, timetable, and an import capture-time test.
2. Camera, auto-filing, browsing and viewer.
3. Gallery import and PDF export.
4. Drive backup and restore.
5. Polish, device testing and student trial.
