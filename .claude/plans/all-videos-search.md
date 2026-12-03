# All-videos search on the Courses page
Progress: 14/15 (93%)
Started: 2026-12-03 BRT   Updated: 2026-12-03 BRT

## Goal
courses.html gets a search bar like the MetaRank one that ranks every video on the platform
(all showcases), with an EN/PT switch. Every video carries tags in its own language: EN videos
English only; PT videos Portuguese plus the English terms people use (effect size). Done = live
on Pages, search returns thumbnails with match %, the admin Lesson tags page edits all of them.

## Steps
- [x] 1. Headless capture of a fresh REST session header from the saved MetaHub profile (read-only)
- [x] 2. List showcases, modules, submodules, lessons via REST -> .tmp/catalog-raw.json
- [x] 3. Build app/assets/videos.json: id, title, showcase, module, submodule, lang, link, thumb
- [x] 4. PII check: no student names/emails in titles or links
- [x] 5. Strip PT tags from EN MetaRank lessons in lessons.json; reuse tags for their PT twins in PT (w=2)
- [x] 6. Tag every other video in its own language (batches by showcase) (w=3)
- [x] 7. Engine test: EN and PT query sets, latency on full catalog
- [x] 8. courses.html: search bar + EN/PT switch, thumbnail grid with %, carousel hidden while searching (w=2)
- [x] 9. Admin Lesson tags page reads videos.json, grouped by showcase, language filter
- [x] 10. Screenshots 1536 / 900 / 390
- [x] 11. Commit + push, Pages verify
- [ ] 12. Open live page for the operator

## Notes
Data via Supabase REST (api.metaanalysisacademy.com, profile metahub) with the session headers
the platform itself sends; GET only. Helper precedent: claudeOS/scripts/metahub-mr4-db.mjs.

2026-12-03: catalog = 9 showcases, 495 playable videos (252 EN, 243 PT). 110 PT tags stripped from
EN MetaRank lessons. Tagging delegated: EN 179 -> .tmp/tags-en.json, PT 243 -> .tmp/tags-pt.json.
