# Platform redesign to the Home prototype + UI guide
Progress: 12/12 (100%)
Started: 2026-12-03 BRT   Updated: 2026-12-03 BRT

## Goal
Every mirror page follows Desktop/MetaHub_UI_Redesign_Guide.pdf and the Home prototype
(Desktop/MetaHub_redesign.html): neutral charcoal tokens, Inter, 6-8px radius, no gradients /
glows / neon / glass, sentence case, 1,400px content grid, subdued sidebar with accent only on the
active icon. Home rebuilt from the prototype with the mirror's real content. Functionality,
routes, search, assessment and carousel keep working. Live on Pages, screenshots desktop + phone.

## Steps
- [x] 1. assets/theme.css: dark + light tokens from the guide, Inter, effect kill-switch, sidebar
- [x] 2. assets/theme.js: runtime sweep (gradient backgrounds -> none, radius > 10px -> 8px, keep circles/images)
- [x] 3. Load theme.css/js last on every page and in the three page builders
- [x] 4. Home: read current index.html content (announcement, 4 event categories, recent classes)
- [x] 5. Home: rebuild main from the prototype layout with that content (w=2)
- [x] 6. courses.css components on tokens: no uppercase eyebrows, desaturated rank colours, no glows
- [x] 7. assessment.css + admin page on tokens
- [x] 8. Screenshot all pages 1536, fix regressions (w=2)
- [x] 9. Phone 390 pass on Home, Courses, MetaRank, Discover
- [x] 10. Commit + push, Pages verify

## Notes
Light mode exists in app.css (:root) besides .dark; both get neutral tokens.
