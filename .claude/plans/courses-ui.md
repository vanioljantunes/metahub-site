# MetaHub mirror + Courses UI
Progress: 19/23 (83%)
Started: 2026-11-23 BRT

## Goal
Exact static mirror of the live logged-in MetaHub at /metahub-site/app/, then the Courses (MetaRank) page redesigned per operator list, live on GitHub Pages.

## Steps
- [x] 1. Headless crawl of 19 live pages (DOM + screenshots)
- [x] 2. Live phone/tablet captures of showcase
- [x] 3. Course data JSON + Bunny durations (69/93)
- [x] 4. PII scan: metawriters/team excluded (student emails/phones)
- [x] 5. build_mirror.py -> app/*.html + assets/app.css + mirror.js
- [x] 6. Screenshot mirror vs live (home, courses, metarank)
- [x] 7. Commit + push mirror
- [x] 8. metarank.html redesign: collapsible ranks, flat domains, MR4 no D-badges, durations, new rank icon, back button
- [x] 9. Tablet layout + phone drawer + Ranks/Search toggle
- [x] 10. Motion (page transitions, expand, switcher)
- [x] 11. Screenshots 390 / 820 / 1180 / 1536
- [x] 12. Commit + push, verify Pages build, open link

## Round 2 (2026-11-23): admin mirror, lesson tags, search engine
- [ ] 13. Crawl admin pages, redact PII, add to mirror
- [ ] 14. Seed tags for 93 lessons (EN + PT) -> assets/lesson-tags.json
- [x] 15a. Search shows thumbnail grid, rank containers hidden (32cbd24)
- [x] 15b. No 2-column domain layout (32cbd24)
- [x] 15c. Carousel smooth slide + wrap fade; MetaRank videos nav item (83cec9b)
- [x] 15. search-engine.js: match % = score vs ideal, tag overrides from admin
- [x] 16. Engine test: accuracy set + latency (node, tests/search.test.cjs)
- [x] 17. Admin "Lesson tags" page (admin-lesson-tags.html), edits saved in browser + JSON export
- [x] 18. Wire engine into metarank search: ranked grid with % chip
- [ ] 19. Combined desktop/tablet/phone screenshot
- [ ] 20. Commit + push + Pages verify

Round 2 notes (2026-12-03): engine accuracy 30/30 top-1 on tests/search.test.cjs, query 0.014 ms,
build 7 ms. Match % = score vs a perfect hit (every word exact in the title); floor 15%.
Admin edits live in localStorage (mh-lesson-tags) until exported and committed as lessons.json.
Carousel kept animated under prefers-reduced-motion: operator's Windows reports reduce.
