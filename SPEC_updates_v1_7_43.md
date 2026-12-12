# Office Board v1.7.43: Pembaruan, app-update notes in the bell (spec, 10 Dec 2026)

## Revision v1.7.44 (10 Dec 2026, the owner): one sticky box in Notifikasi, no page
"Dont make it at a new page, keep it sticky at notification, so there's only one field information every Update."
Decided by the owner (two questions): the box stays until the next update; it is written and changed in the box.
This replaces the page, the per-note bell items and Hapus described further down (kept below as the v1.7.43 history).
- **The box:** Notifikasi opens with one box at the top, above the list: "Pembaruan aplikasi", the date (and "diubah"),
  the title and the full text of the NEWEST note only. Everyone sees it, its writer included, until a newer note
  replaces it. No box when there is no note, except for a person with the tick (below).
- **The count:** the newest note adds 1 to the bell's number for a person until they have opened Notifikasi with it
  drawn (the screen then posts `/api/notifications/read` with the note's event id); after that the box stays and adds
  nothing. Not counted: for its writer, and for someone added after it (the `notif_seen_id` floor). A new note
  replaces the box and counts again; only the newest note ever counts, so a person who missed two counts 1.
- **Writing (tick only, in the box):** "Ubah" fixes the shown note (title, text; no new count, as before). "Pembaruan
  baru" writes a new note, which replaces the box for everyone and counts again. With no note yet, the box shows
  "Belum ada pembaruan." and "Tulis pembaruan", to people with the tick only. Same form as before (a dialog over
  Notifikasi); after Simpan the box redraws.
- **Removed:** the Lainnya > Pembaruan page, its menu item and icon; the per-note bell items (`kind: 'update'`); Hapus
  and `POST /api/updates/:id/delete`; `GET /api/updates`. Older notes stay in the table (and the change log) but are
  never shown.
- **Server:** `GET /api/notifications` also answers `update` (the newest note: id, event, title, body, author,
  created_at, edited_at, or null) and `can_post`. `notifNew` = the list's items + 1 when the newest note counts for
  this person. `POST /api/updates` and `POST /api/updates/:id/edit` stay.
- **Old tabs** (v1.7.43 screen, not reloaded, after the restart): the bell's number shows one more than its list
  (the unseen newest note) and opening the bell cannot clear it, because the old screen never marks the note seen;
  the next poll puts it back. Lainnya > Pembaruan stays in their menu and answers "Tidak ditemukan." Nothing is
  written wrongly. A reload brings the box. So the screen files go in right after the restart (until then even a
  fresh reload gets the v1.7.43 screen), everyone reloads once (F5), and the writer reloads before writing.

Request (the app owner, 10 Dec 2026): "Create A New Feature, so i can give a notification for a new Update".

Decided by the owner on 10 Dec 2026:
- An update is a note the owner writes in the board (not a pop-up, not a Pengumuman). It goes into everyone's bell
  and stays there until that person clicks it. A page lists every note.
- Only people with a new tick, "Boleh menulis Pembaruan", may post. Directors set it on the Orang & Pengaturan page.
  It starts off for everyone.
- The owner approved the design below as sent, with no defaults struck.

## What a note is
A title and a text written by someone with the tick, for example "v1.7.42 Ubah di tabel tugas" and a few lines on
what changed. It has no file, no expiry, no pin and no read list. It is shown exactly as written, in both the ID and
the EN screen (no translation).

## Data (lib/db.mjs)
- `people.updater INTEGER NOT NULL DEFAULT 0 CHECK(updater IN (0,1))`, added with `ALTER TABLE ... ADD COLUMN IF NOT
  EXISTS` like the other late columns. Nobody has it after the first start.
- Table `app_updates(id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, author TEXT NOT NULL
  REFERENCES people(id), event BIGINT NOT NULL REFERENCES events(id), created_at BIGINT NOT NULL, edited_at BIGINT)`
  in SCHEMA (`CREATE TABLE IF NOT EXISTS`).
- `TABLES` gains `app_updates` after `events` (it refers to it), so a move or a restore keeps the notes.

## How a note rings
Each note has one row in the existing `events` log (card NULL, kind `update_add`), and `app_updates.event` points at
it. The bell already works off that log, so two rules come with no new mechanism:
- **Stays until clicked:** the item carries the event's id, and a click sends `POST /api/notifications/read` with it,
  which writes `notif_read` as it does for comments today.
- **Not for people who join later:** a new person's `notif_seen_id` is `MAX(events.id)` when they are added, and the
  bell lists nothing at or below it.

`notifRows` gains one query: notes whose event is above my floor, written by someone other than me, with no
`notif_read` row for me. They join the list sorted by event id like everything else, so the count, the 100-item cap
and the "newest first" order hold. A note that was removed (Hapus) has no row, so it leaves every bell.

The list item sent to the screen: `{ id: <event id>, card: null, kind: 'update', upd: <note id>, title, actor, at }`.

## Server routes (server.mjs)
- `GET /api/updates` (everyone signed in): every note, newest first, with `can_post` (this person has the tick).
- `POST /api/updates` (tick only): title and text trimmed and required; past 200 and 5000 characters they are cut,
  as every other text in the board is (`str()`), and the form's boxes stop there anyway. Refusals in
  `lib/messages.json` with ID and EN text. In one transaction: the event row (`update_add`, detail `{ title }`; the
  note points at its event, not the reverse), then the note row with its event id. 201 with the note.
- `POST /api/updates/:id/edit` (tick only): the same checks; writes title, text and `edited_at`. No new event, so an
  edit does not ring again. 404 when the note is gone.
- `POST /api/updates/:id/delete` (tick only): removes the row and writes an event `update_delete` (detail `{ update:
  id, title }`). 404 when the note is gone.
- The tick is checked again after the body is read (FX11), as every other write does.
- Anyone with the tick may change or remove any note (a small team; nobody owns a note).
- `POST /api/people` and `POST /api/people/:id` (directors only, as today) take `updater: true/false`. When a request
  leaves the key out, the stored value stays (an old Orang dialog never clears it). `pubPerson` and `/api/me` send
  `updater` (the person dialog shows the tick from it). The Pembaruan page decides whether to show the form and the
  Ubah / Hapus buttons from `GET /api/updates`'s `can_post`, read fresh on every load, not from `ME.updater`.
- The change log (`/api/admin-events`, directors) shows the two new kinds as "Pembaruan ditulis" and "Pembaruan
  dihapus", with the poster; the detail has no `person`, `routine` or `after`, so no subject is shown.

## Screen (app/public: app.js, i18n.json; style.css not needed: a note reuses the Pengumuman `.ann` card and `.body`)
- **Lainnya > Pembaruan** (`#updates`, for everyone; sidebar `#more-updates`, phone `#menu-updates`): the notes,
  newest first. Each shows its title, its date and time, who wrote it, "diubah" when edited, and its text with line
  breaks kept. With the tick: a "+ Tulis pembaruan" button opens a form (Judul, Apa yang berubah, Simpan, Batal), and each note has
  Ubah (the same form, filled) and Hapus (asks once more before removing).
- **Bell:** a note shows as "Pembaruan aplikasi" with its title and time. A click closes the bell, marks that item
  read, and opens `#updates/<note id>`, which scrolls to that note. Reading the page clears nothing in the bell; only
  a click on the item does (the v1.7.40 rule).
- **Orang & Pengaturan > Atur:** a new tick "Boleh menulis Pembaruan" under "Boleh buka Review Jumat", in the
  person dialog and in the Tambah orang dialog.
- Every new key in `i18n.json` gets its `en` text (server.test enforces it).

## Old tabs
A tab opened before the screen files are saved and not reloaded: its bell shows a note as "<poster> menulis
komentar" with the note's title (it has no dictionary text for `kind: 'update'`). A click marks the item read, then
opens the task drawer for `#card/null`, which answers "Tidak ditemukan." After a reload the screen is right, but that
item does not come back to the bell (the click already marked it read); the note stays on the Pembaruan page. Nothing
is written wrongly. A director's old tab also shows the two change-log kinds under their raw key names. So everyone
reloads (F5) once the screen files are saved. (Traced by the quality review, 10 Dec.)

## Go-live order
1. Server: lib/db.mjs, server.mjs, lib/messages.json. Nothing reads the new column or table until the restart.
2. The owner runs the restart line (auto mode refuses mine). The first start adds the column and the table.
3. Screen: app.js and i18n.json, live on save.
4. A director ticks "Boleh menulis Pembaruan" for the person who will post.

Undo: `git revert` plus a restart. The column and table stay and the old code does not read them; its change log
would show the leftover `update_add` / `update_delete` events under their raw key names (cosmetic).

## Checks
- A new test file, `app/test/updates.test.mjs`, run only with the owner's OK (one file, then the test database
  stopped):
  - U1 posting is refused (403) for a staff member and for a director without the tick, and allowed with it.
  - U2 a note rings everyone signed in except its poster, and the count includes it.
  - U3 a click (read) takes it from that person's bell only.
  - U4 a person added after the note gets no item for it.
  - U5 an edit changes the title in the bell and on the page and does not ring again for someone who clicked it.
  - U6 a removed note leaves every bell and the page; the change log has both lines.
  - U7 only a director sets the tick, and a person edit without the key keeps it.
  - U8 an empty title or text is refused with 400; a too-long one is cut at its limit.
- `node --check` on app.js and server.mjs; the served files read back from the live board.
- Not planned unless the owner asks: the other test files, planted bugs, a browser look.

## Left out
Files on a note, a "seen by" list, a pop-up after an update, translating a note, notes for one group only.
