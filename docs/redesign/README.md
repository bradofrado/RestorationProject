# Redesign handoff: ink and red

This folder is the spec for redesigning the public pages of Witnesses of the Restoration. It holds documentation and reference files only. The redesign has since been built in `src/`.

| Path                      | What it is                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `README.md`               | The spec. Start here.                                                                |
| `mockups/*.html`          | Working mockups with real site content. Open them in a browser; they need no build.  |
| `screenshots/*.png`       | Each mockup at 1440px and 390px wide.                                                |
| `data/source-titles.json` | A readable title and archive name for source URLs on the timeline and in the essays. |

Where they disagree, this file wins over the mockups. Take sizes, spacing, and colors that are not listed here from the mockups' inline styles. Do not port `mockups/mock.js` or the inline styles themselves: build the pages with the app's own React components and Tailwind.

## 1. Goal and scope

Make the site look professional and put the sources first, without changing what the content says.

**In scope**

| Route              | Work                                                                 | Mockup          |
| ------------------ | -------------------------------------------------------------------- | --------------- |
| `/`                | New home page                                                        | `home.html`     |
| `/timeline`        | Replace the horizontal timeline and the condensed view with one view | `timeline.html` |
| `/essays`          | Restyle the existing list                                            | `essays.html`   |
| `/essays/[pageId]` | New reading layout, line-and-dots timeline, footnotes                | `essay.html`    |
| `/sources`         | New page                                                             | `sources.html`  |
| Shared             | Header, footer, fonts, color tokens                                  | all             |

**Out of scope:** redesigning `/edit`, `/profile`, `/login`, `/signup`, `/map` and `/bom-names-heatmap`. They must keep working and will pick up the new fonts and primary color. No database migration is needed.

## 2. Decisions already made

The site owner chose these. Do not reopen them.

- The palette is ink (navy) and red. There are no per-topic colors on public pages.
- The home headline is "The Restoration told by the actual sources".
- Timelines inside essays use a vertical line with dots, and the date sits **above** the text (`essay.html`).
- Essay sources are numbered footnotes at the bottom. They are never in the margin.
- There is no explanatory note above the timeline chart.

These are the designer's defaults. They are easy to change if the owner objects:

- "Sign in" is a button at the end of the header menu, not in the footer as in the mockups (the owner asked for this). It becomes "Profile" when someone is signed in.
- The band at the top of an essay shows the page's `description`.
- The horizontal, zoomable timeline is removed, not kept as an option.

## 3. Design tokens

| Token        | Value     | Used for                                                    |
| ------------ | --------- | ----------------------------------------------------------- |
| `ink`        | `#1b2a41` | Text, dark bands, footer, selected filters                  |
| `red`        | `#b3283a` | Links, dates, dots, footnote numbers, active menu underline |
| `red-dark`   | `#7d1a28` | Link hover                                                  |
| `red-light`  | `#ff9aa4` | Selected bar and year on dark bands                         |
| `grey`       | `#56606e` | Secondary text on white and `tint`                          |
| `rule`       | `#d3d8df` | Dividing lines                                              |
| `rail`       | `#aab4c2` | The vertical timeline line                                  |
| `tint`       | `#edf0f4` | Light bands, quote cards, opened source                     |
| `track`      | `#dfe4eb` | Empty part of the archive bars                              |
| `bar`        | `#7187ad` | Chart bars on ink                                           |
| `band-text`  | `#d5dce8` | Body text on ink                                            |
| `band-muted` | `#c5cede` | Small text and chart ticks on ink                           |
| `band-line`  | `#8493ab` | Chart baseline on ink                                       |

Add them to `tailwind.config.js`. The repo also has a `tailwind.config.cjs` with older contents. Tailwind loads the `.js` file first, so the `.cjs` file has no effect on the build. Delete it to avoid edits landing in the wrong place.

Set `primary.DEFAULT` to `ink`, `primary.light` to `bar`, and `primary.dark` to a darker ink such as `#111c2d`, so buttons in the editor match. `PrimaryColor` in `src/utils/types/colors.ts` and the category colors stored in the database are still used by the editor and the map. Leave those in place.

**Type.** Load both with `next/font/google` in the root layout and expose them as CSS variables.

| Role            | Font                      | Size and line height                                                              |
| --------------- | ------------------------- | --------------------------------------------------------------------------------- |
| Page title      | Libre Caslon Text 400     | `clamp(38px, 5vw, 60px)` / 1.1 (home: up to 64px, timeline: 34px)                 |
| Section heading | Libre Caslon Text 400     | 36px on home, 28px in essays (level 1: 36px to 42px, level 3: 22px, others: 20px) |
| Year heading    | Libre Caslon Text 400     | 48px / 1.1                                                                        |
| Essay paragraph | Public Sans 400           | 18px / 1.7                                                                        |
| Event text      | Libre Caslon Text 400     | 19px / 1.6 on the timeline. In essays, Public Sans 18px / 1.6                     |
| Interface text  | Public Sans 400, 500, 600 | 15px to 18px                                                                      |

Use `font-variant-numeric: tabular-nums` for counts. Corners are square, and there are no shadows.

**Layout.** Content is at most 1240px wide and centered, with side padding of `clamp(20px, 5vw, 72px)`. Bands run the full width of the window. `src/utils/components/page/layout.tsx` currently wraps every page in `container mx-auto px-4`, so move that wrapper into the pages that still need it (`/edit`, `/map`). Buttons and filters are at least 44px high.

## 4. Shared pieces

**Header.** Site name on the left (links to `/`), then Timeline, Essays, Sources and the Sign in or Profile button. White with a `rule` bottom border, except on the home page, where it sits on the ink band with white text. The current section has a 2px red underline and `aria-current="page"`. On phones the menu wraps below the site name. There is no hamburger menu.

`src/app/page.tsx` is outside the `(layout)` group, so the home page gets no header today. Give it the dark version.

**Loading.** Show the shapes in `src/utils/components/base/skeleton.tsx` where the content will be, not the word "Loading".

**Footer.** Ink band with the site name and "A timeline and essays built from primary accounts, for individual study."

**Root layout.** Add `lang="en"` to `<html>`, and give each page its own `<title>`.

**Dates.** All public dates use one formatter:

- `EXACT`: `October 18, 1825`
- `EXACT` with a later `endDate`: `July 1 to 8, 1819`, or `June 28 to July 2, 1819` across months
- `ESTIMATE_MONTH`: `About November 1825`
- `ESTIMATE_YEAR`: `About 1822`

**Format and group dates in UTC.** Dates on the live site are stored at `06:59:56Z`, which was midnight in Utah. `dayjs(date).format()` uses the visitor's time zone, so a visitor in California sees the previous day, and the server and browser can disagree. Use the dayjs `utc` plugin and `getUTCFullYear()`. `DateFormat` in `src/utils/utils.ts` also prints a stray comma (`Oct, 18, 1825`). `src/test/edit.spec.tsx` and the editor use `DateFormat` too, so update it in place.

**Source names.** Links are stored as `{ link, note? }` with no title. Add one helper, for example `getSource(annotation)`, that returns `{ title, archive, note, link }`:

1. Copy `data/source-titles.json` into `src/` and look up the exact `link`.
2. If there is no title, use `note` when it is 90 characters or shorter, and then do not show the note a second time.
3. Otherwise use "Untitled item".
4. If the URL is not in the file, take the archive from the host name, using the host-to-archive pairs already in the file. Fall back to the bare host name.

Some titles in the file were made from the note, so also hide a note that says the same thing as the title. The titles were generated from URLs and notes. They have not been checked against each archive's own catalog, so treat them as editable content.

An optional follow-up is a `title` field on `annotationSchema` with an input in the editor. Links are stored as JSON text, so this needs no migration.

**Topics.** A `TimelineCategory` is called a topic on public pages. Show `D&C/Revelations` as "Revelations". An event can belong to several topics and then appears once under each category from `getCategories`, so **remove duplicates by item id** before counting. On December 24, 2026 the live site had 220 category entries for 214 events.

## 5. Pages

### Home (`/`)

1. **Ink band.** Header, headline, "{n} events from {first year} to {last year}, each one linked to the account it comes from.", and an "Open the timeline" button.
2. **Bar chart.** One bar per year from the first event to 1845, scaled to the largest year. Each bar is a `<button>` with a label such as "1827, 5 events" and `aria-pressed`. Pressing one updates the year, the count and one featured event below the chart. Reserve enough height that the page moves as little as possible.
   - Start on 1827 and feature "Joseph obtains the plates with Emma from the hill." (item id 91 on the live site).
   - For other years, feature the event with the most links, the earliest first on a tie. Skip events that start with "D&C" or have 330 characters or more, unless nothing else is left.
3. **Essays.** Published essays with title and description, clamped to three lines. The whole row is a link.
4. **Browse by topic.** Each topic with its event count, most first, linking to `/timeline?topic={id}`.
5. **Where the accounts come from.** Number of source links per archive: the five largest, then "Other archives". Link to `/sources`.

Compute every number on the server from the database. The numbers in the mockups are a snapshot.

### Timeline (`/timeline`)

- **Chart.** The same bars, 120px tall, plus one last bar for every event after 1845, labeled with the first such year and a plus sign ("1852+"). Tick labels every five years; leave out 1845 so it does not collide with the last label. The bars reflect the chosen topic.
- **Topics.** A single-choice list with counts. "All topics" is first. It sits on the left on wide screens and above the events in two columns on phones.
- **Events.** Every year with events, in one scrolling container. This replaces the Earlier and Later buttons in the mockup. Each year's heading sticks to the top while its events scroll by, and the chart highlights that year. Picking a bar scrolls to its year. Each event shows its date, topics, text, and every source with its note.
- **State in the URL.** `?year=1827&topic=12`, with `year=later` for the last bar. The repo's `useQueryState` hook does this. The default is 1827 and all topics. When `topic` is present without `year`, open the first year that has an event for it. Scrolling updates `year` without adding to the browser history.
- **Link to an event.** `?event=91` opens the timeline at that event and highlights it. Clicking the date of an event copies this link, and a toast at the bottom says "Copied link". Picking a year or topic, or scrolling to another year, removes `event` from the URL.
- **Loading.** The topics, the year counts and the 10 events where the page opens are sent first (`src/server/dao/timelineDAO.ts`). The other events are streamed. `getOpening` decides where the page opens, on the server and in the browser. Events before that place arrive hidden and are scrolled past in one go, so that nothing moves.
- **Without JavaScript.** The page has to show the topics, the chart and the first events. So nothing around them can be in a `<Suspense>`, which includes the root layout and a `loading.tsx`.
- **Years without events.** They have no section, and their bars cannot be picked. Choosing a topic keeps the year, or opens the next year that has events for that topic.
- **Link to the essay.** Today a timeline item links to its topic's essay. Keep that: when the chosen topic has a published page, show "Read the essay: {title}" above the events. This is not in the mockup.
- Ignore the old `condensed`, `filteredCategories` and `selectedIndex` parameters so existing links still open.

### Essays (`/essays`)

An ink band with the title, then the same rows as on the home page with the full description.

### Essay (`/essays/[pageId]`)

- **Band.** `page.title` and `page.description`. Every published essay starts with a level 1 header that names the essay again, so do not render that block. If the paragraph after it is the same as the description, leave that out too, as in the Book of Mormon essay.
- **In this essay.** Links to the level 1 and 2 headers in the body, plus Footnotes. Left column on wide screens, above the text on phones. Give headers stable, unique ids. Leave the list out when there are fewer than two entries.
- **Body.** One column, at most 780px wide, with 12px between blocks. Only headers use the serif font. A level 1 header left in the body is an `h2` that looks larger than a level 2 (the Book of Abraham essay has one).
- **Timeline block.** `CondensedTimeline` becomes an `<ol>` with a 2px line in a 20px left column, and 13px dots centered on the date line. A filled red dot is an exact date. An open red dot is an estimate, and the word "About" says so in text. The line starts at the first dot and ends at the last one. Ignore the block's `dotColor`.
- **Quotes.** `Quote` blocks and grouped `List` blocks become `tint` cards: the quote, then who said it. In a grouped list the subcategory is the heading above its cards. Cards sit side by side when each has at least 280px.
- **Footnotes.** Each citation becomes a small red number that links to `#note-{n}`. The note shows the title as a link, the archive, and the stored note. Reuse one number when the same link and note is cited again.
  - Only the Book of Abraham essay has a `Footnotes` block today. Add the section at the end of every other essay that has citations, and never show it twice.
  - `AnnotationLinkProvider` assigns numbers while components render, and `FootnotesBlock` reads them from a ref in the same pass. That depends on render order. Prefer collecting citations from the page's blocks in order before rendering, then passing the numbers down.
  - Move keyboard focus to the note when its number is followed, and add a link back to the text.
- **Saved inline styles.** Blocks save a `color` and `margin`, and `setStyleFromSettings` writes the color inline. Nearly every block has `#000`, and the titles have old accent colors. Ignore the saved color on public pages, or the new palette will not show. Keep the margin.
- `Image`, `Carousel`, `List` and `Custom` blocks must still work. The Book of Abraham essay is the best test page: it has carousels, images, three header levels and many notes.
- Blocks are shared with `/edit`. Check that editing, reordering and inline citations still work there.

### Sources (`/sources`)

- Build the list from the links on timeline events. Group links by title and archive, so different pages of one document make one row. An untitled link gets its own row, named "Untitled item cited for {date}".
- Each row shows the title, archive, and number of **events** that cite it. An event that cites the same document twice counts once. Sort by that number, highest first, and then by title.
- A row is a `<button aria-expanded>` that opens the list of citing events, each with its date, text, and a link to every cited page. One row is open at a time.
- Filter by archive (the five with the most documents, then "Other archives") and search by title or archive. Announce the result count with `aria-live="polite"`.
- Show 12 rows, then a "Show all {n}" button.
- If nothing matches: "No sources match. Try a shorter word or another archive."
- The home page counts links and this page counts documents, so the two sets of numbers differ on purpose.

## 6. Suggested order

1. Tokens, fonts, header, footer and full-width layout.
2. Shared helpers with unit tests: UTC dates, unique events, events by year, `getSource`, sources grouped by document.
3. Timeline page, and removal of the horizontal timeline. `src/utils/components/map/map.tsx` imports `TimelineCategoryFilter` from `Timeline.tsx`, so move that component before deleting the file. `ScrollDrag` is used only by the horizontal timeline. Search before removing CSS from `globals.css`.
4. Essay page and blocks.
5. Sources, home and essays pages.
6. Tests, accessibility, and a check of the pages that are out of scope.

## 7. State of the repo before this work

Checked at commit `c23c27e` with a clean `npm ci`:

- `npm run lint` passes with warnings.
- `npm run typecheck` reports 3 errors. Two are in `src/test/edit.spec.tsx` (the `Custom` block is missing from two maps). The third, about `north-eastern-us.jpg`, comes from Next's generated types not being there yet.
- `npm test` fails: **all 11 tests fail**. The timeline test renders without `QueryStateProvider`, and the edit tests look for text that is not there. These failures are not caused by the redesign.
- `.github/workflows/development.yml` uses Node 16, but Next 15.5 needs Node 18.18 or later.
- Content lives in Postgres and there is no seed data, so you need a `DATABASE_URL` with real content to compare pages with the mockups.

`src/test/timeline.spec.tsx` tests the horizontal timeline. Replace it with tests for the new view.

## 8. Done when

- [ ] All five pages match the mockups at 1440px and 390px, with no sideways scrolling at 320px.
- [ ] The headline, footnotes and line-and-dots timeline match section 2.
- [ ] Every count comes from the database, and an event in two topics is counted once under "All topics".
- [ ] Dates read the same with the browser set to Los Angeles, Denver and London.
- [ ] Every source link on the old timeline and essays is still reachable.
- [ ] Every control works by keyboard with a visible focus ring, and text contrast is at least 4.5:1.
- [ ] Old `/timeline?condensed=true` links open the new timeline.
- [ ] All four published essays render fully, with one Footnotes section where they have citations.
- [ ] Someone with the edit role can still sign in, edit an essay and edit a timeline event.
- [ ] Lint and typecheck pass, and there are passing tests for the helpers, the timeline, the footnotes and the sources page.

## 9. Content fixes for the site owner

The mockups correct these, but the database still has them. Fix them in the editor. Do not correct them in code.

- "Orgnanization" in the title of the priesthood essay
- "Jospeh", "Onatario", "Alivin", "disected", "Indepdence", "conclicts", "voluteers", "Fourty", and "is approach by" in timeline events
- "Joseph Smith prophecies that" should be "prophesies that"
- 15 timeline links have no title. Search `source-titles.json` for `"title": null`; the first 15 are the timeline links, and the rest are essay links that mostly have a short note to use instead.
