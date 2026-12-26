# Essay editor and storage: build spec

For the coding agent working in `bradofrado/RestorationProject`. Checked against `main` at `ca0a7b2` on 2026-12-26.

## 1. What to build

Replace the block-by-block essay editor with one continuous BlockNote editor, and store each essay as one JSON document in a **new table**.

- Typing, selecting and pasting work across the whole essay, with no Save button on each block.
- The draft saves itself. Readers see changes only after **Publish**.
- Pasted markdown turns into blocks.
- Timelines, topic lists, quotes, carousels, custom blocks and footnotes all still work.

**Rules that must hold**

1. The migration only adds a table. Do not alter, rename, drop or write to `ComponentSettings` or `EditableData`, and add no columns to `Page`.
2. Undoing the change must mean deploying older code. It must never need a database step.
3. Published essays must show the same words, footnotes and timelines as before.
4. Public essay pages must not download BlockNote.

**Out of scope:** the timeline editor, the map, real-time collaboration, comments, and dropping the old tables.

## 2. Database

```prisma
model EssayDocument {
  pageId        String    @id
  page          Page      @relation(fields: [pageId], references: [id], onDelete: Cascade)
  draft         Json
  published     Json?
  schemaVersion Int       @default(1)
  revision      Int       @default(0)
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt
  publishedAt   DateTime?
}
```

Add `document EssayDocument?` to `Page`. Prisma needs that line, but it creates no column. The generated SQL should contain only `CREATE TABLE "EssayDocument"` and its foreign key. Stop if it contains anything else.

- `Page` still owns `title`, `description`, `url`, `isPublished` and `isDeleted`.
- `draft` and `published` hold the BlockNote block array (`editor.document`).
- `revision` goes up by one on every draft save. It stops two open tabs from overwriting each other.
- `schemaVersion` is for future changes to the block format.

## 3. Document format

Set up one BlockNote schema with only these types. Leave out the other defaults (tables, video, audio, files, code, checklists, toggles, dividers, and the default image and quote).

| Type                                           | Content | Props                                   | Replaces                            |
| ---------------------------------------------- | ------- | --------------------------------------- | ----------------------------------- |
| `heading` (default)                            | text    | `level` 1 to 6                          | Header                              |
| `paragraph` (default)                          | text    |                                         | Paragraph                           |
| `bulletListItem`, `numberedListItem` (default) | text    |                                         | List with typed items               |
| `sourceQuote`                                  | text    | `reference`, `links` (JSON), `isVerse`  | Quote                               |
| `timeline`                                     | none    | `categoryId`, `itemIds` (JSON)          | Timeline                            |
| `topicList`                                    | none    | `categoryId`, `itemIds` (JSON), `group` | List from a topic                   |
| `essayImage`                                   | none    | `url`, `alt`, `height`                  | Image                               |
| `carousel`                                     | none    | `images` (JSON), `height`               | Carousel                            |
| `custom`                                       | none    | `name`                                  | Custom                              |
| `footnote` (inline)                            | none    | `link`, `note`                          | `[{"link":…,"note":…}]` inside text |

- **BlockNote props can only be strings, numbers or booleans.** Arrays are stored as JSON strings. Parse them with zod in one shared helper.
- **`itemIds` has two empty states.** `""` means every event in the topic, including ones added later. `"[]"` means no events. Do not merge them.
- **`essayImage` is custom** because BlockNote's default image has no alt text or height.
- **Footnote numbers are never stored.** Work them out from reading order, as `getFootnotes` does now.
- **There is no Footnotes block.** `getEssay` already adds the section when an essay has citations.
- **`color`, `margin` and `dotColor` are dropped.** The public site already ignores the colors. In the published essays, `margin` is above zero on only three blocks: one header (4), one paragraph (2) and the Footnotes block (20). Spacing now comes from the site's styles.

## 4. Editor

Use `@blocknote/core`, `@blocknote/react` and `@blocknote/ariakit`, all pinned to `0.59.0`. Do not use `@blocknote/shadcn`, which needs Tailwind 4 (this repo is on 3).

**Setup**

- Load the editor with `next/dynamic` and `ssr: false`, from a client component used only under `/edit`.
- `tsconfig.json` uses `"moduleResolution": "node"`, which cannot find `@blocknote/core/extensions`. Change it to `"bundler"`. That causes two new type errors from imports of private files: `@testing-library/user-event/dist/types/setup/setup` in `edit.spec.tsx`, and `@headlessui/react/dist/internal/floating` in `dropdown.tsx`. Replace both with public types.
- BlockNote ships only as ES modules, which Jest does not transform by default. Extend `transformIgnorePatterns`, or keep the document logic in files that do not import BlockNote and test those.

**Custom blocks.** Each block shows the existing public component plus its controls, and saves with `editor.updateBlock(block, { props })` where it used to call `onEdit`.

| Block                    | Reuse                                                                          |
| ------------------------ | ------------------------------------------------------------------------------ |
| `timeline`, `topicList`  | Topic dropdown and `SelectTimelineItemsModal`                                  |
| `sourceQuote`            | Reference, links (`AnnotationList`) and verse fields from `editable-quote.tsx` |
| `essayImage`, `carousel` | `ImageUploadModal`, and the height and alt fields                              |
| `custom`                 | Dropdown from `editable-custom.tsx`                                            |

Add each one to the slash menu, and remove menu items for types that are not in the schema.

**Footnotes.** Build these first, because they carry the most risk.

- Show a small number in the sentence. Clicking it opens a popup with Link, Note and Delete, based on `editable-annotation.tsx`.
- Insert one from the slash menu and from a button on the text toolbar.
- Only accept `http` and `https` links, in the editor and on the server.
- Update the numbers live when footnotes are added, moved or deleted.
- Cut, copy, paste, undo and redo must keep the link and note.

**Pasting markdown.** BlockNote reads pasted plain text as markdown by default. Two gaps need work:

- Markdown footnotes (`[^1]` with `[^1]: https://… note`) come through as plain text. Add a `pasteHandler` that turns them into `footnote` items. Leave any it cannot match as text.
- Markdown quotes become the default `quote` type, which this schema leaves out. Convert them to `sourceQuote`.

Markdown export is not part of this work. BlockNote's own export turns footnotes into plain characters and drops timeline settings, so it would need custom code.

**Saving**

- Save the draft about one second after typing stops, with only one save running at a time. Show "Saving", "Saved" or "Couldn't save" with a retry.
- Send the `revision` that the editor loaded. If it is out of date, save nothing and tell the person that the essay changed in another tab, with a button to reload.
- Warn before leaving the page while a change is unsaved.
- **Publish** first finishes any pending save, then copies the draft to `published`. **Unpublish** only sets `isPublished` to false.
- Show when the draft differs from what is published.
- Title, description and URL keep their own Save button. They live on `Page`, so a change to them is public immediately. Say so next to the button.

## 5. Server

New procedures in the page router, all `editableProcedure`:

| Procedure                                        | Does                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `getEssayDraft(pageId)`                          | Returns page details, draft, revision and whether it differs from `published`              |
| `saveEssayDraft({ pageId, revision, document })` | Updates only where `revision` matches, otherwise returns `CONFLICT`                        |
| `publishEssay({ pageId, revision })`             | In one transaction, copies draft to `published`, then sets `publishedAt` and `isPublished` |
| `createEssay`                                    | Creates the `Page` and its `EssayDocument` in one transaction                              |

- Validate every document with a zod schema that matches section 3, and set a size limit. Do not trust the editor's output.
- Do not log whole documents. The current procedures log their full input, which autosave would multiply.
- After publishing, unpublishing, or changing page details, call `revalidatePath` for `/`, `/essays`, the essay and, if the URL changed, its old address.

**Fix these existing gaps before storing drafts:**

- `page.getPages` is public and includes unpublished essays. `page.getPage` and `/essays/[pageId]` also show an unpublished essay to anyone with its URL. Limit public reads to published essays, and give editors a signed-in preview of the draft.
- `POST /api/upload` has no sign-in check, so anyone can upload a file. Require the edit role.

## 6. Public essay page

`getEssay` should read the document and return the same three things as now: blocks, contents and footnotes.

- Write one small component that renders text, bold, italic, links and `footnote` items. It replaces `PublishedText` for new documents. Footnotes that sit side by side still share one superscript.
- Keep `TimelineBlock`, `ListBlock`, `CarouselBlock`, `CustomBlock` and `QuoteCard`. Pass them props through a thin adapter.
- Keep today's behavior: skipping an opening that repeats the title and description, header ids, "In this essay", quote cards sharing a row, and verse splitting.
- Group neighboring list items into one `<ul>` or `<ol>`.
- Ignore empty paragraphs at the end. The editor can leave one there.
- Never render stored text as HTML.

If a page has no `EssayDocument`, fall back to the old blocks and log a warning. This covers an essay created between the copy and the switch.

## 7. Migration

A script, `scripts/copy-essays.ts`, reads the old tables and writes only to `EssayDocument`. The converter is in `src/utils/essay-document/convert-blocks.ts`.

1. For each page that is not deleted, take its blocks where `isDeleted` is false, sorted by `order`, then `id`.
2. Convert them. Stop on an unknown block type instead of skipping it.
3. Write `draft`. Write `published` too if the page is published.
4. Default to a dry run that prints counts. Write only with `--write`.
5. Skip any row with `revision` above 0, so a second run never overwrites work done in the new editor.

**Details the converter handles**

- Text is stored with HTML entities (`&amp;`) and `<b>` tags. Both are converted.
- Citations are either JSON or a bare URL in brackets. Other brackets are real text and must stay, such as `O[liver] Cowdery` and `[Joseph's]`.
- In links, only `&amp;` is undone. Full entity decoding would turn `&section=` into `§ion=`.

**Check before switching.** Write `scripts/verify-essays.ts`, which renders every essay both ways and compares the visible text, header ids, footnotes in order (number, title, link, note), and the event ids in each timeline and list. It should report no differences. A link that changes from `&amp;` to `&` is expected. Also look at all four published essays by eye.

## 8. Releases and rollback

| Release | Contains                                                                     | What readers see        | To undo                  |
| ------- | ---------------------------------------------------------------------------- | ----------------------- | ------------------------ |
| 1       | New table, converter, copy and verify scripts, the access fixes in section 5 | Nothing new             | Deploy the previous code |
| 2       | New editor at `/edit/essays-next`, linked only from the edit pages           | Nothing new             | Deploy the previous code |
| 3       | Public pages and `/edit/essays` both switch to the new table                 | Same essays, new source | Deploy release 2         |
| 4       | Old editor code removed, after the new one has proven itself                 | Nothing new             | Deploy release 3         |

- In release 2 the new editor saves drafts but cannot publish. The old editor still controls what is live. Treat drafts made here as tests: before release 3, run the copy with a `--reset` option that overwrites them. After release 3, never use `--reset`.
- Right before release 3, stop editing, run the copy, then run the verify script.
- Keep release 3 small, with nothing unrelated in it, because it is the one you may need to undo.
- **Known limit:** after release 3, the old tables stop changing. If you go back to release 2, essays show their text from the day of the switch, and an essay created since then is empty. Nothing is lost, because newer work stays in `EssayDocument` and returns when you deploy release 3 again. Avoid editing essays while rolled back, because changes made in the old editor do not reach the new table.
- If you undo with `git revert` and it deletes the migration folder, the deployment still works and the unused table stays. Prefer to keep the folder.
- Dropping the old tables is a separate decision for the owner. Do not include it.

## 9. Build order

1. Release 1.
2. Editor with text, headers, lists, footnotes and autosave.
3. Timeline block. Pause here and let the owner try it.
4. The other blocks, then markdown paste. Ship release 2.
5. New `getEssay` and text renderer, with the verify script passing. Ship release 3.
6. Release 4, only when the owner says so.

## 10. Done when

- [ ] The migration SQL only creates `EssayDocument`.
- [ ] The verify script reports no differences for every page that is not deleted.
- [ ] You can select and delete across several paragraphs, and undo it.
- [ ] A footnote survives typing next to it, cut and paste, undo and reload, and the numbers stay in order.
- [ ] Pasted markdown with headers, bold, links, lists, quotes and footnotes becomes the right blocks.
- [ ] A draft edit is not public until Publish.
- [ ] Two open tabs cannot overwrite each other.
- [ ] Signed out, no API or page returns an unpublished essay, and upload is refused.
- [ ] BlockNote is not in the JavaScript that `/essays/*` loads.
- [ ] Going back to the previous release has been tried once on a copy of the database.
- [ ] Lint, typecheck and tests pass, with tests for the converter, validation, numbering, conflicts and access. Replace the old block tests in `edit.spec.tsx` in release 4.

## Appendix: what was already tested

- The converter ran on the four published essays (114 blocks). All 59 citations in paragraphs and typed lists were kept, with the same order and numbering among them. The only change was one link going from `&amp;` to `&`.
- The converted essays loaded into a BlockNote 0.59.0 editor on React 18 in a simulated browser and came back unchanged. All 59 footnotes also survived conversion to HTML and back, which is the format BlockNote uses for copying.
- On a scratch Postgres database, the migration added only the new table. The older code, without the migration folder, then deployed, read and wrote pages normally.
- **Not tested:** unpublished essays, real typing and pasting in a browser, the custom block controls, and full rendered pages with timelines.
- Before any changes, typecheck reports one error (`north-eastern-us.jpg`), which comes from Next's generated types. The "add and delete new list" test in `edit.spec.tsx` failed here on Node 22. The repo asks for Node 26, so check it there first.
