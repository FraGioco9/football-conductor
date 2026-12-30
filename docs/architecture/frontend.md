# Frontend

## Design system

Shared tokens live in `assets/landing.css`; `assets/app.css` holds the app components.

| Token group | Values |
|---|---|
| Text `--fc-text-*` | 14, 15 and 18 px |
| Spacing `--fc-space-3`, `--fc-space-4` | 12 and 16 px |
| Corners `--fc-radius-control`, `--fc-radius-panel` | 10 and 14 px |
| Control heights | 32, 44 and 48 px |

- Reuse existing dropdowns, tooltips, skeletons, buttons and tabs. The competition and club pages are the reference style.
- Colours for awards, results and match events carry meaning: do not reuse them as decoration.
- Changing a colour or a size needs the owner's design approval.
- Dark and light themes must both work.

## Tables while scrolling

While a table scrolls, its rows ignore the mouse: no underline, row highlight or tooltip, and an open hover tooltip closes. Links can be clicked again 0.15 seconds after the scroll ends; the hover effects return only when the mouse itself moves. `assets/sidebar-evolution.js` sets the state and `assets/app.css` hides underlines and tooltips in every table. A new row highlight must end its `:hover` selector with `:where(html:not([data-table-hover-paused]) *)`. Keyboard focus and touch are unchanged.

## Mobile

The mobile layout starts at 620 px. Touch targets are at least 44 px (the Fixtures arrows are 40 px at 360 px and below). Wide tables scroll inside their own container, never the whole page.

## Speed

- The first paint must not move: skeletons and generated HTML reserve the final space.
- Lists update in place, so crests do not flicker and keyboard focus is kept.
- `tools/fe-03-browser-profile.mjs` is an optional profiler.

## Accessibility and languages

- Every page has a skip link; Escape closes a menu and returns focus to its button.
- All visible text exists in EN, DE, ES, FR and IT through `data-app-i18n`.
- Browser emulation does not prove Safari or VoiceOver support: that needs a real device.

## Visual tests

Reference and candidate pages are compared on the same commit. Reference images are never updated automatically to make a test pass.

## Navigation without reloads

`assets/persistent-navigation.mjs` keeps the sidebar while moving between public pages. Only the page families listed there take part; account and admin pages always load normally.

- Each page controller starts when its page opens and cleans up when it closes.
- Scripts found in a fetched page are never executed.
- On any problem it falls back to a normal page load.

## Global search

The shared top bar opens a keyboard-accessible dialog (also reachable via `Ctrl+K` / `⌘K` or `/` outside editable inputs). Empty searches show up to five per-account recent destinations (when signed in) followed by a compact quick-access grid of available app pages. Typing searches translated pages and sections, club identities, players and competitions. Only public destinations and available navigation links are indexed. Admin and private club actions stay outside search.

Search ignores case and accents. Exact names rank above prefixes, followed by substrings. Each group shows up to six matches with visual group dividers and leading media: club crests, approved player portraits cropped to the face (with neutral silhouette fallback), theme-aware competition logos and sidebar page icons. Clubs display city, D1/D2 tier and country flag; divisions display their country name and flag; players display primary position, age, current club (hidden on narrow mobile) and nationality flag. Arrow keys move focus, Enter follows a result and Escape returns focus to the trigger.

On first open, the dialog reads the division catalogue, the shared club identity file and anonymous `GET /api/player-names` (`id`, `display_name`, `position`, `nationality`, `age`, `club_key` and `portrait_approved` in `players`, subject to the same publication and world consistency checks as the directory). Signed-in accounts also sync up to five recent selections across devices via `GET /api/account/recent-searches`, `POST /api/account/recent-searches/record` and `POST /api/account/recent-searches/remove`. Successful catalogue reads are reused in memory for the document. Failed sources are retried on reopening, while other results remain available.

## Player filters

`GET /api/players` accepts: `name` (up to 80 characters), `nationality`, `position`, `club` (canonical club keys such as `IT-1`), `clubCountry` (`BR`, `DE`, `ENG`, `ES`, `FR`, `IT`, `NL`, `PT`), `contractStatus` (`under_contract` or `free_agent`), `expiresMin`/`expiresMax` (contract expiry season, 1–999), `salaryMin`/`salaryMax` (seasonal salary in public `$CC`), `ageMin`/`ageMax` (0–120), `heightMin`/`heightMax` (100–250 cm), `valueMin`/`valueMax` (market value in public `$CC`), `foot` (`left`, `right`, `both`), and `attributes` such as `passing_70_x,vision_x_90` (1–99). `nationalityScope=any` and `positionScope=any` also search secondary nationalities and positions. Invalid values return 422.

Clicking a column sorts descending, then ascending, then resets. The list loads more rows with `offset`.
