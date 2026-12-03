# Apply the 19 Codex + Grok review points
Progress: 16/16 (100%)
Started: 2026-12-03 BRT   Updated: 2026-12-03 BRT

## Goal
Every point in Desktop/MetaHub_UI_Review.pdf applied on the replica, live on Pages, checked at 1536 and 390.
Dates come from the platform schedule at view time, not the 23 Nov snapshot. No meeting links in public files.

## Steps
- [x] 0. Security: strip Zoom links from calendar.html / tutoring.html (69fea45)
- [x] 1. calendar.json from calendar_events + sprints (safe columns only, biweekly expanded) + no-links test
- [x] 2. Phone drawer on every page (courses.css/js shared), labeled menu, no clipped submenus  [#1]
- [x] 3. Home: dates live from calendar.json; past events -> empty state; dated announcements expire  [#2]
- [x] 4. Calendar page rebuilt: current month, America/Sao_Paulo default, full names, prev/next, agenda first on phone  [#3, #11] (w=3)
- [x] 5. Tutoring + ICU: next session from schedule, join hidden when none, current month, past days muted, join on top on phone  [#4, #12, #14] (w=2)
- [x] 6. Home thumbnails: title in the frame when the lesson has no image  [#5]
- [x] 7. Courses + Academy: 16:9 charcoal cards instead of posters, one-tap, all visible on phone  [#6, #7] (w=2)
- [x] 8. MetaRank: title "MetaRank videos", shortcuts 2-col on phone, single accent  [#8, #9, #10]
- [x] 9. First Steps: service links above the video on phone  [#13]
- [x] 10. "Lesson language" label on the search and Monthly switches  [#15]
- [x] 11. MetaWriters: neutral video poster, no glow  [#16, #17]
- [x] 12. Home announcement: single panel, no duplicate tilted card  [#18]
- [x] 13. Account chip "Metahu Team" -> "MetaHub Team"  [#19]
- [x] 14. Screenshots 1536 + 390 of every touched page, error audit (w=2)
- [x] 15. Commit + push + Pages verify

## Notes
calendar_events columns used: title, event_date, event_time, event_type, recurrence, category (name),
showcase lang, extra_link_url/label only when not a meeting link. zoom_link never exported.

Also (operator, mid-task): announcement panel redesigned to the institutional spec (optional image via tools/announcement-images.json), light mode checked on 10 pages at 1536 and 390.
