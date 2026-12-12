# Office Board v1.8 (27 Nov 2026): sign in with a typed username and a password

Asked by the app owner on 27 Nov 2026, in this copy (`F:\Office Board Hosting`, a copy of `F:\Office Board`):
"change the login rules, instead of using dropdown username, make a typed username, with password (not PIN)".
Sign-in is not one of the director's rules in HANDOVER section 5, but it changes what every person does each day:
tell the director, and hand out the usernames before this version goes live.

## What changed

- **Sign-in:** two typed fields, Nama pengguna and Kata sandi. The list of names is gone, and so is
  `GET /api/people-public`, which gave every active person's name and nickname to anyone on the network before
  sign-in. `POST /api/login` now takes `{ username, password }`; the old `{ id, pin }` is refused.
- **Usernames:** a new column `people.username`, unique, stored trimmed and in lower case (1 to 40 of `a-z 0-9 . _ -`).
  Sign-in ignores capitals and spaces around it. A director gives one when adding a person (required) and can change
  it in the person's dialog (Atur). The Orang & Pengaturan table shows it. Only directors receive usernames; the
  people list everyone else gets has none. A username change is in the change log (`person` event, before/after).
- **Passwords:** 8 to 128 characters with at least one letter and one digit (`passwordOk` in `lib/db.mjs`), any
  characters, spaces included. The fields no longer bring up a number pad. A temporary password (new person, Reset,
  `tools/reset-pin.mjs`, first start) is 10 characters such as `kmrt4827hx`, and must be changed at the first sign-in
  as before.
- **Existing people (an existing database):** each gets their id in lower case as username on the first start of
  v1.8 (`EMP001` signs in as `emp001`) until a director changes it. Their old PIN still signs in, but the board then
  shows nothing except "Buat kata sandi baru", at every sign-in until a password is set (a secret that does not meet
  today's rule always gets this), and their other sessions end there, because that change asks for no old password.
  Nobody is locked out by the upgrade. One edge: an id with a space or a non-ASCII letter gives a username that may
  not meet the rule (or, for a non-ASCII capital, that PostgreSQL and the browser lower-case differently): such a
  person may be unable to sign in until a director gives them a new username. The dialog saves a person whose old
  username breaks the rule as long as the username is not changed.
- **Usernames are not secret:** only directors receive the `username` field, but a default username is the person's
  id in lower case, and every signed-in person receives everyone's id. Give people other usernames if that matters.
- **First start:** `first-pins.txt` has four columns now: id, name, username, temporary password. A seed
  `people.json` may give `"username"`; without one it is the id in lower case. A bad or repeated username stops the
  first start (`bad seed person`), and nobody is handed a password.
- **Wrong tries:** 5 wrong tries lock a PERSON for 5 minutes, as before, whichever way their username is typed (the
  lock is keyed by the person the username finds; the database drops a NUL character, so keying by the typed text
  would have let `t03` and `t03<NUL>` count separately). A username nobody has gets the same refusal and the same lock
  after 5 tries as a real one. It is answered without the password check (about 25 ms of work that holds up the whole
  server), so invented usernames cost no hashing; the price is that a quicker answer can tell someone timing it that
  a username does not exist. Locks of invented usernames are kept for the newest 1000 only; a real person's lock is
  never dropped to make room. A first version also ran the check for invented usernames, to hide that; the code
  review of 27 Nov 2026 removed it, because then anyone could freeze the board by sending invented usernames. A
  director's reset lifts the lock.
- **Words:** every "PIN" on screen and in the server's refusals says "kata sandi" / "password". Inside the code
  "pin" stays the name of the secret (`pin_hash`, `must_change_pin`, `/api/pin`, `tools/reset-pin.mjs`, the
  `pin_*` codes, `#login-pin`): columns are never renamed, and the backups and `load-db.mjs` checks use those names.

## Database

An existing database gains `people.username` (filled from the id) and the unique index `people_username` on the next
start (`lib/db.mjs`, nothing dropped). `tools/load-db.mjs` fills the usernames of people loaded from an older
`office.db` or backup before it commits. A v1.8 backup carries the usernames.

## Checks

- Node tests (new: sign-in by username, the old-PIN change, unknown-username parity, a NUL in the username, invented
  usernames not pushing out a real lock, a reset lifting the lock, the in-place upgrade of an old database, director
  usernames, seed usernames; changed: every sign-in and password value in the tests). Last whole-suite run, after
  the review fixes: 155 of 156 passed; the one failure was the director-usernames test reading "the newest person
  event" after a new edit had been added below it. That assertion now finds Dewi's event, and `server.test.mjs` was
  run again on its own: 54 of 54.
- 13 new mutants in `test/mutants.mjs` (`unknown_username_not_counted`, `lock_keyed_by_typed_text`,
  `real_lock_evicted`, `upgrade_no_fill`, `unchanged_username_checked`, `username_case_sensitive`, `old_pin_kept`,
  `old_pin_keeps_sessions`, `reset_keeps_lock`, `username_clash_unchecked`, `username_to_everyone`,
  `password_without_digit`, `load_no_usernames`), run by name: 13 of 13 caught, every control passed, RESULT: PASS.
  The full mutant list was not run. The time an answer takes is not pinned by any test.
- A headless-Chrome pass of the new screens (sign-in, wrong password, forced change to a 23-character password with
  spaces, sign-in with it, the director's people table and Tambah orang with a username): 13 of 13.
- NOT updated or run: `test/browser_check.py` (it still drives the old name list; it was already out of date, HANDOVER
  top note) and the reviewer-side `seat_checks\` (they sign in with `{ id, pin }` and expect 8-digit PINs). Update
  both before trusting them.

# v1.8.1 (28 Nov 2026): Tunda and Alasan, a person or a reason (Office Board v1.7.29)

Asked by the app owner on 28 Nov 2026: "Do the same Update on Office Board Hosting", after Office Board v1.7.29
("Change the name for "Macet" to "Tunda" and "Catatan Singkat" to "Alasan", so instead of require the "Menunggu Siapa"
*And* "Alasan" make it require the "Menunggu Siapa" *Or* "Alasan"").

- The same change as Office Board v1.7.29 (its commits 3423561 and 8c98c7f, applied here over v1.8 with no
  conflicts; the lines added and removed are identical, 145 of 145). What it does is written there, in
  `CHANGES_v1_7.md` of `F:\Office Board`. In short: on screen "Macet" is "Tunda" (en On hold) and "Catatan singkat"
  is "Alasan" (en Reason); putting a task on hold needs a person waited on OR a reason, and a person given must still
  be active and not on the task's team. The code comments name it v1.7.29, as in Office Board.
- The printed sheet (`SOP_Papan_Tugas_Kantor.html`) equals a fresh build of this copy's `make_sop_sheet.py`.
- Checks here: the files parse (`node --check`), and the dictionary has the same 395 keys in id and en with no
  "Macet" / "Catatan singkat" / "stuck" left. NOT run here, on the owner's choice: `server.test.mjs` (its R6 test is
  rewritten for the new rule; it passed in Office Board, but this copy's sign-in helpers differ since v1.8).
- This copy is not running (no `data\`), so nothing was restarted.
- Files: `server.mjs`, `lib/messages.json`, `public/i18n.json`, `public/app.js`, `public/style.css` (two comments),
  `test/server.test.mjs`, `test/mutants.mjs`, `seat_checks/seat_probe.mjs`, `make_sop_sheet.py`,
  `SOP_Papan_Tugas_Kantor.html`, `HANDOVER.md`, `CHANGES_v1_8.md`.

## v1.8.2 (28 Nov 2026): on a Linux VPS, behind the Cloudflare tunnel

Asked by the app owner on 28 Nov 2026: put this copy on the VPS that already runs the shop's ERP, as a new live site
for the shop, empty (no data from the office board), with the office board on the PC left as it is.

- **`--https`** (`server.mjs`): for a board behind an HTTPS proxy. Cookies get `Secure`; every answer carries
  `Strict-Transport-Security: max-age=31536000`; a request the proxy marks as plain http (`X-Forwarded-Proto: http`,
  which Cloudflare sends) gets a 301 to the same address on https, a POST a 403, before any page, file or answer.
  Measured on 28 Nov 2026: the shop's domain does not force https at Cloudflare (`http://` answered 200), so without
  this a password typed at an `http://` address would cross the Internet in the clear. Not yet measured: that
  cloudflared hands `X-Forwarded-Proto` to the board (check after the first start: `http://<hostname>/` must answer
  301). Without the flag (the office LAN) nothing changes.
- **`vps/office-board-vps.sh`**: `check` (read-only), `install <hostname>`, `tunnel <hostname>`, `update`. README,
  "On a Linux VPS". The board runs as its own system user, on 127.0.0.1:3006 only, with a database password made on
  the server and never printed. It starts with one director, typed at install; everyone else is added in the board.
- **`videos <folder>`** (asked the same day: "Add the tutorial Videos too"): copies a folder sent from the PC
  (`app\tutorial`: `videos.json`, 11 `.mp4`, 11 `.jpg`, 49.7 MB) into `app/tutorial`, only the files the list names,
  refusing a missing file or a name that leaves the folder, then restarts the board. The videos were recorded on
  25 Nov 2026 from v1.7.4 with fictional people: they show the old sign-in (a name list and a PIN), and video 2 says
  "Macet" where the board now says "Tunda". They are served to anyone who asks for them, signed in or not, as on the
  LAN.
- Checks: the new `--https` test and the CLI test (the flag reaches the app), run by name: 2 of 2. Five new mutants
  (`https_cookie_not_secure`, `https_logout_not_secure`, `https_no_redirect`, `https_static_before_redirect`,
  `https_flag_not_wired`), run by name: 5 of 5 caught. `tunnel` ran 17 of 17 cases against stand-ins for cloudflared
  and systemctl in Git Bash (both a planted unescaped-dot match and a planted "no restore on refusal" were caught).
  `install`, `update` and `videos` ran 25 of 25 cases against stand-ins (psql, systemctl, git, sudo, useradd, curl, ss) with
  `OB_ROOT` at a scratch folder: a fresh install, a re-run after a half-done database step and after a first start
  that did not answer (each finishes without asking again), the refusals (bad username, a database with tables but no
  `database.url`, a busy port, Node 22), and update's four ways (nothing new, nothing new but down, a new commit, a new
  commit that does not answer), and four for `videos` (the listed files only, a missing file, a list that does not
  parse, a name leaving the folder). Six planted faults were caught (always asking again, always redoing the database
  step, update not checking a board that is down, the password printed, no check on video names, every file in the
  folder copied). The whole `server.test.mjs` after these
  changes (the first whole run since v1.8.1): 55 of 55. NOT run: the script on a real Linux server (`check` has only
  been syntax-checked).

## v1.8.3 (28 Nov 2026): the shortest password is 6 characters

Asked by the app owner on 28 Nov 2026: "Change the password rule to minimal 6".

- `passwordOk` (`lib/db.mjs`): 6 to 128 characters, was 8 to 128; still at least one letter and one digit. The
  refusal (`pin_weak`), the help on the password form, the README and the printed sheet say 6.
- Nobody has to do anything: every password set until now is 8 or longer, so it still passes. A temporary password is
  still 10 characters.
- Checks: the PIN-rules test now refuses `ab123` (5) and accepts `abc123` (6), run by name: 1 of 1. Two new mutants,
  `password_min_5` and `password_min_8`, run by name: 2 of 2 caught. The printed sheet equals a fresh build of
  `make_sop_sheet.py`. The whole `server.test.mjs` was not run.

## v1.8.4 (28 Nov 2026): no letter-and-digit combination

Asked by the app owner on 28 Nov 2026: "update again, for the password, change the rule "no combination"".

- `passwordOk`: any 6 to 128 characters. Digits only (`123456`) and letters only (`abcdef`) are accepted. The
  refusal, the password form's help, the README and the printed sheet no longer mention letters and digits; the help
  no longer mentions an old PIN.
- **An old PIN now meets the rule.** PINs were always 6 to 12 digits (every version of the office board), so a person
  moving from an older board signs in with their PIN and keeps it as their password; they are no longer asked to
  choose one (the v1.8 section above described the old behaviour). The VPS board was started empty and holds no PINs.
  The sign-in check stays: a secret below today's rule must still be replaced at the next sign-in, which is what will
  make a stricter rule bite if one comes later. No stored secret is below the rule today.
- A short password is easier to guess. The brake is the lock of 5 wrong tries per person per 5 minutes; a Cloudflare
  rate limit on the sign-in (deferred since v1.8.2) would add a second one for the board on the Internet.
- Checks: the PIN-rules test refuses `12345` and `ab123` and accepts `123456` and `abcdef`; the old-PIN test now uses a
  5-character secret for the forced change and checks that a 6-digit PIN signs in without one. Both run by name: 2 of 2.
  Mutants, run by name: 6 of 6 caught (`password_needs_digit` and `password_needs_letter`, new, replace
  `password_without_digit`; `password_min_5`, `password_min_8`, `old_pin_kept`, `old_pin_keeps_sessions`), both
  controls passed. The printed sheet equals a fresh build. The whole `server.test.mjs` was not run.

## v1.8.5 (28 Nov 2026): a green icon

Asked by the app owner on 28 Nov 2026: "Change the icon to Green".

- The browser-tab icon (`public/favicon.svg`) and the logo square in the sidebar and on the sign-in card
  (`.brand-mark` in `style.css`) are green `#1d7a3a` (the board's own "segar" green), in both themes; white on it is
  5.4:1. Buttons and links keep the blue accent. The office board on the PC keeps its blue icon, so the two tell apart
  in a browser's tabs.
- A browser keeps a tab icon for a while: a hard refresh (Ctrl+F5) shows the new one at once.
- Checked: both icons drawn by headless Chrome with the real stylesheet, light and dark theme. No test pins them.

## v1.8.6 (28 Nov 2026): a checklist icon

Asked by the app owner on 28 Nov 2026: "Change the icon too, give me your recommendation".

- One drawing everywhere: two ticks, each beside a line (a list being ticked off), white on the green square. It
  replaces the board with three coloured cards in the tab (`favicon.svg`) and the three bars in the sidebar and on the
  sign-in card (`index.html`), which were two different drawings.
- Chosen over a clipboard with a tick (at 64 px it read as a battery) and a single tick (clear, but it says "done",
  not "task board"); the three were drawn at 64, 32 and 16 px and as the sidebar logo, light and dark.
- Checked: the shipped `favicon.svg` and the logo taken from `index.html`, drawn by headless Chrome with the real
  stylesheet, light and dark.

## v1.8.7 (28 Nov 2026): everyone changes their own full name

Asked by the app owner on 28 Nov 2026: "make an update, so they can change their Full Name by themself at Setting
Button on the Corner".

- Pengaturan (the gear beside the name, bottom left) has a second part under the password: "Ganti nama saya" with the
  box "Nama lengkap" holding the current name, and "Simpan nama". It answers "Tersimpan." and the dialog stays open;
  the name beside the gear changes at once, and the page under the dialog is drawn again when it is closed.
- The server call is `POST /api/me/name` with `{ name }`: the signed-in person's own row only, the name only (trimmed,
  at most 100 characters, as in the director's form; an empty name is refused with `bad_input`). The nickname, role,
  username and active stay the director's, in Lainnya -> Orang & Pengaturan. Someone who must still replace a
  temporary password is refused (`must_change_pin`), as for every other change.
- The change is written to the change log as a director's edit is (`person`, with the name before and after), so a
  director sees "Data orang diubah" with the person as both the one who did it and the one it was done to. Saving the
  same name again logs nothing.
- The dialog still puts the cursor in "Kata sandi lama": a password typed out of habit on opening Pengaturan must never
  land in the name box, which everyone sees.
- The board shows a person's nickname where they have one (sidebar, task lists). Someone with a nickname sees their
  new full name in the name lists and pickers, not beside the gear; the nickname is changed by a director.
- Nothing checks the new name against the others: a person could take a colleague's name, and the change log would
  not show it plainly. Its line names people by their names of today and carries no before and after, so it reads as
  that colleague changing their own data; the old name is only in the log's database row. In Orang & Pengaturan the
  username column still tells two people of the same name apart. Showing "old -> new" in the log, or refusing a name
  an active colleague already has, is the owner's call.
- Checks: a new test (`v1.8.7 a person changes their own full name in Settings, and nothing else`) sends every field
  of the director's form plus another person's id and checks that only her own name moved; it and the dictionary test,
  run by name: 2 of 2. Mutants, run by name: 5 of 5 caught (`self_name_takes_nick`, `self_name_other_row`,
  `self_name_blank`, `self_name_unlogged`, `self_name_before_password`), the control passed. The dialog was driven
  in headless Chrome against the real `app.js`, `style.css` and `i18n.json` with the server answered in the page: one
  request per save, the sidebar name changes, the focus is on the old password, an empty name is not sent, and closing
  redraws the page while closing without a save does not (that headless mode never fires the dialog's `close` event,
  so the check fires it). Drawn at 1280 and 500 px wide; at 1366x768, 1280x600 and 500x560 the taller dialog stays
  inside the window and scrolls, and Keluar is reached by scrolling. The whole `server.test.mjs` and
  `browser_check.py` were not run.

## v1.8.8 (30 Nov 2026): everyone changes their own nickname too

Asked by the app owner on 30 Nov 2026, after changing their full name in Settings and still seeing their username on a
task: "u should make an option to change the NickName at the settings". Wherever the board names a person (task rows
and details, history, notifications, the change log, routines, announcements, the person filters, the name beside the
gear, the weekly review, the timeline) it shows their nickname, where one is set, instead of their full name; only the
name pickers show "Name (Nickname)", and the people table in Orang & Pengaturan has a Nama and a Panggilan column. So a
full name changed in v1.8.7's form did not show on tasks while a nickname was set, and until
now only a director could change that. Whether a nickname (rather than a page not reloaded since the save) was the
cause in the owner's case was not measured: their own row could not be read from this PC.

- "Ganti nama saya" in Pengaturan has a second box under "Nama lengkap": "Panggilan" (English: Nickname), holding the
  nickname as the page loaded it, with the line "Panggilan tampil di tugas dan daftar menggantikan nama lengkap.
  Kosongkan agar nama lengkap yang tampil." "Simpan nama" saves whichever of the two boxes was changed. The name beside
  the gear and the page under the dialog show the result as for v1.8.7.
- Only a box changed since the form was filled (or since its last answer) is sent, and a box changed only in spaces
  counts as unchanged (the server trims): the form is filled from what the page loaded when it was opened or reloaded,
  and an untouched box must not write that back over a director's newer edit. The answer is the row as stored, and the
  form shows it, except in a box typed in while the answer was on its way, which keeps that text. The director's
  dialog in Orang & Pengaturan now does the same for the name and nickname, so its untouched boxes no longer undo a
  person's own newer edit; and a director who changes their own row there sees it beside the gear at once (before, only
  after a reload).
- `POST /api/me/name` takes `{ name, nick }`, either or both; a field left out is kept, so `{}` changes nothing (it was
  refused with `bad_input` in v1.8.7) and a page loaded before v1.8.8, which sends the name alone, keeps the nickname.
  The nickname is trimmed and cut at 40 characters, as in the director's form; an empty one clears it. A name that is
  sent is still required and cut at 100. The role, username and active stay the director's. `POST /api/people/:id`
  already kept a name or nickname left out; the director's dialog now relies on that.
- A change of either is written to the change log as before: the line reads "Data orang diubah" with the person as
  both the one who did it and the one it was done to, named by their nickname of today (or full name if none); the
  nickname and name before and after are only in the log's database row. Saving both unchanged logs nothing.
- A name or nickname another person goes by is refused in Settings. Asked "Should the board refuse a nickname or name
  that a colleague already uses?", the owner answered "Yes" (30 Nov 2026). The change log could not have shown such a
  case plainly: a person who took a colleague's nickname read there as that colleague changing their own data. So a
  name or nickname that changes in Settings is refused (409 `name_taken` / `nick_taken`, "... sudah dipakai rekan lain,
  sebagai nama atau panggilan") when an active colleague already goes by it as a full name or a nickname, compared
  without case or extra spaces. Their own full name as their nickname is fine, a colleague who has left holds no name,
  and only what changes is checked, so a name a director gave stays while the nickname changes. The director's form
  in Orang & Pengaturan is not checked: a director may have two staff of one name and tell them apart by nickname.
  The check runs before the write, not under a lock: two people taking the same new name in the same instant both
  pass. Showing "old -> new" in the change log is still open.
- Fixed with it (in v1.8.7 too): "Simpan nama" pressed and the dialog closed before the answer was back (a slow line)
  left the page under it showing the old name until a reload, while the name beside the gear changed. The answer now
  redraws the page itself when the dialog is already gone and nothing else is open over the page. If something else
  was opened meanwhile (Settings again, Tugas baru, a person's dialog), the page is left alone, so nothing typed there
  is lost, and shows the new name at its next redraw.
- Not changed (seen while doing this): other open tabs and devices, the person's own included, keep the names they
  loaded until they are reloaded; a refusal or a dropped line that arrives after the Settings dialog was closed is shown
  nowhere.
- After the update, everyone reloads the board, the directors first: a tab still on a v1.8.7 page sends every field
  from the person dialog, so it can put an old nickname back over one the person has just set in Settings.
- Checks: the server test (`v1.8.8 a person changes their own full name and nickname in Settings, and nothing else`,
  which replaces the v1.8.7 one: every field of the director's form plus another person's id, a refused name taking no
  nickname, `{}` changing nothing, a name alone keeping the nickname, the emptied box `nick: ''` alone clearing it and
  keeping the name, spaces clearing it, the nickname before and after in the stored row, the cuts at 100 and 40, a
  director's save without name and nickname keeping both), a second one (`v1.8.8 Settings refuses a name or nickname
  an active colleague goes by`: a colleague's full name in another case and spacing, a colleague's nickname as a name
  and as a nickname, nothing written or logged on a refusal, her own name as her nickname, a colleague who left, a
  director-given duplicate name kept while the nickname changes) and the dictionary test, run by name: 3 of 3. Mutants,
  run by name: 20 of 20 caught, both controls passed, RESULT: PASS (`self_nick_ignored`, `self_nick_old_page_clears`,
  `self_nick_uncut`, `self_name_required_again`, `self_nick_falsy_keeps`, `self_nick_after_unlogged`,
  `dir_drops_omitted_nick`, `dir_requires_name`, `self_nick_change_unsaved`, v1.8.7's four on the new lines:
  `self_name_other_row`, `self_name_blank`, `self_name_unlogged`, `self_name_before_password`, and for the clash rule
  `taken_nick_unchecked`, `taken_name_unchecked`, `taken_case_sensitive`, `taken_counts_who_left`,
  `taken_counts_herself`, `taken_ignores_nicknames`, `taken_checks_unchanged`); `self_name_takes_nick` is gone, taking
  the nickname is now the rule. The clash refusal reaches the screen through the dialog's existing error line; that
  display was not driven in the browser. The screen side was checked with a browser harness that is NOT in this
  repository (it lived in the session's scratch folder): one headless Chrome against the real `app.js`, `style.css` and
  `i18n.json`, the server answered by the harness, 58 of 58. Among them: the task row naming the person by the new
  nickname and, once it is emptied, by the full name with no reload; a full-name save after a director's newer nickname
  sending no nickname, also with a stray space in the nickname box; text typed while an answer was on its way staying
  (both dialogs); the late answer redrawing an otherwise empty page and leaving a reopened Settings with typed text
  alone; the director's dialog sending no untouched name or nickname, and a director's own new nickname showing beside
  the gear; the focus still on the old password; the Indonesian and English labels; the dialog inside a 390 px window.
  Red on the code before their fix, then green: the close-before-the-answer, stale-box, stray-space (both dialogs),
  typed-while-the-answer-was-on-its-way (both dialogs), reopened-Settings, director's-dialog and own-row cases; the rest
  (the labels, the focus, the layout, the nickname and full name on the task row) check what already worked. The
  screen and the real server were never run together here: the server test has no browser, and the browser harness
  answered for the server itself. No committed check covers the screen side
  (no mutant targets `app.js`); `browser_check.py` has no case for it and, like the whole `server.test.mjs`, was not
  run.

## v1.8.9 (30 Nov 2026): a new phone layout

Asked by the app owner on 30 Nov 2026: "Help me redesign the layout of Smartphone", drawn on a design canvas where they
picked "A2 and B2" (the denser task row; Tugas baru as a round button), then "Apply this design". Screen files only
(`index.html`, `app.js`, `style.css`, `i18n.json`); the server is unchanged. Under 900 px only: a computer draws the
same as v1.8.8.

- Top: a slim navy bar that stays while the page scrolls, with the page's name, today's date and the bell. The name,
  Pengaturan (the gear's dialog: password, name, Keluar), Bahasa ID | EN and Mode gelap moved to a card at the top of
  Lainnya. The page heading is still there for a screen reader.
- Bottom: Papan Saya, Papan Kantor, Lainnya (a director: Pengecualian, Papan Kantor, Papan Saya, Lainnya), 12 px
  labels, the page you are on in a filled pill. The canvas's extra room under the bar for an iPhone's home bar is NOT
  there: the bar asks for the phone's safe area, which a browser reports only to a page that sets `viewport-fit=cover`,
  and this one does not, so the room is 6 px; not seen on an iPhone. Tugas baru is a round button above the
  bar's right end, on Papan Saya, Papan Kantor and Pengecualian only. The page ends with room under its last row, so
  the button never hides it for good.
- Task rows (every list): line 1 the urgency (Papan Kantor: and the status; Pengecualian's Menunggu Anda and Riwayat
  Tugas: the status only, as their tables have no urgency) with the date at the right, without the
  year when it is this year, red or amber and bold when late or due; line 2 the title and "Jenis · notes · PIC & Tim ·
  dari Pemberi", with the one quick button beside them. Buka is gone on a phone (a tap on the row opens the task, as
  before); a computer's Aksi column keeps it. Two buttons (Terima and Minta koreksi, Setujui and Tolak) take their own
  line under the title. Riwayat Tugas keeps "Tenggat:" beside "Ditutup:".
- Papan Saya: Tugas Saya | Permintaan Saya across the page; the announcement strip one line with Baca at its end; the
  four counts in one row, each tinted like its badge (colour, word and icon kept).
- Papan Kantor: Daftar | Kanban | Timeline across the top, search on its own line, the quick filter and PIC & tim side
  by side; while a filter is on, "N dari M tugas" and Hapus filter under them. Kanban and Timeline still scroll
  sideways, as before.
- Task panel: "← Kembali" at the top left (the X on a computer). The facts as label-over-value, two a line (Tenggat,
  Tim, Alasan and Yang melihat across). The buttons, the form one opens and any refusal sit in a bar at the foot of the
  screen; Ubah tenggat, Ganti pemilik, Ubah tim, Siapa yang melihat and Batalkan tugas are behind its Lainnya button.
  Picking one closes the list and puts the focus in its form's first field; Escape closes the list before the panel;
  Lainnya comes before the list in the page, so the keys and a screen reader reach it next. The panel leaves 150 px
  under its last line and keeps a focused field above the bar (the bar is two rows at 320 px). Between 561 and 899 px
  the panel keeps its 560 px and the bar keeps to it.
- Tugas baru: the short fields in pairs (Pemberi | PIC, Judul alone, Tenggat | Jenis, Sumber | Tenggat hukum); a
  sub-task row's PIC, Tenggat and an X (Hapus) on one line; Buat tugas, and a refusal of it, always at the foot.
- Lainnya: your card, then the pages as one list with an arrow each and Pengumuman's count.
- The canvas's open questions, built as drawn or left as they were: the round button is not on Lainnya and the other
  Lainnya pages; Kanban and Timeline unchanged; both of the Pemberi's buttons kept in a row; the panel's word
  "Lainnya" kept (the bottom bar is hidden while a panel is open). Say if any should go the other way.
- New words: `back` (Kembali / Back) and `filter_count` ({a} dari {b} tugas / {a} of {b} tasks). On a computer the task
  panel's X is now named by a hidden "Tutup panel" text instead of an aria-label: the same name, read the same way.
- Checks: a browser harness that is NOT in this repository (the session's scratch folder): one hidden headless Chrome
  against the real screen files, the server answered by the harness with invented people and tasks, 146 of 146 (a code
  review's cases among them: six of them failed on the first commit's files before their fix). At
  1280 px, nine pages (Papan Saya both halves, Papan Kantor list and Kanban, Lainnya, a task panel, Tugas baru, a
  director's Pengecualian, Riwayat Tugas) in Indonesian, English and dark mode draw every element at the same place
  with the same text as v1.8.8's files (27 pages; a planted 1 px change is caught). At 390 px the layout above was
  measured, Riwayat Tugas's two dates included: the top
  bar's height and that it stays, the tabs (3 and 4, labels not cut at 360 in English), the round button above the
  bar and clear of the last row, the row lines, the two-button line, the toolbar, the count line, the panel's bar at
  the foot while the panel scrolls, the Lainnya list, a rarer button's form and a refusal on screen, Tugas baru's
  pairs and foot, Lainnya's card (Pengaturan opens the dialog, Mode gelap on and off, EN keeping the focus on EN), no
  sideways scroll at 320, 360, 390 and 899, the director's four labels whole at 320 in both languages, every control
  a finger reaches at least 40 px on seven pages (the check shown to fire), the panel's bar as wide as the panel at
  560, 700 and 899, nothing on a white fill in dark mode, and the sidebar back at 900. The dictionary test's own
  checks were run from a copy of its lines (no database): both languages, same keys and placeholders, with a planted
  control. `server.test.mjs`, `browser_check.py` and the seat checks were not run; no test changed.
- Printing: a printout narrower than 900 px (a portrait page) has used the phone layout since v1.2, so it changes with
  it: the top bar names the page, the rows are the shorter ones, Buka is not there. The round Tugas baru button is left
  out of printouts. Not printed here.
- The bottom bar's focus ring is the accent colour (the sidebar's light ring was invisible on the white bar).
- `browser_check.py` (already out of date since v1.8's sign-in and v1.7.23's tabs) signs out at 390 px by tapping the
  sidebar's gear, which a phone no longer shows: at 390 that step now fails too.
- Not done or not seen: a form opened in the panel's bar (Tunda, Ubah tenggat, ...) has no close of its own, as on a
  computer; on a phone it stays in the bar until it is sent, another button is picked or Kembali closes the panel.
  Nothing here was tried on a real phone, and no on-screen keyboard was opened over the bar or over Buat tugas: try
  Tunda in a task and Tugas baru on a phone before the shop gets it.
- After the update everyone reloads the board once, so the new screen files are loaded.

## v1.8.10 (30 Nov 2026): the phone's top bar shows your full name

Asked by the app owner on 30 Nov 2026, over a screenshot of the phone's top bar: change "Papan Saya" beside the icon
to the full name. Asked where the page's name should go then, they picked "No page name".

- On a phone the top bar shows the signed-in person's full name (not the nickname) above "Hari ini: <date>", on every
  page. A long name stays on one line, cut with "...", and the bar stays 56 px. While the first password is being
  changed it shows the app's name, as before.
- No page name is drawn on a phone any more: the bottom bar's highlighted tab says where you are. Pages under Lainnya
  (To-Do List, Pengumuman, Riwayat Tugas, ...) show no title; each page's heading is still there for a screen reader.
- A computer is unchanged (the name sits at the foot of the sidebar, as before).
- Checked with the same harness as v1.8.9 (outside the repository): the full name and the date in the top bar, a long
  name on one line, cut, clear of the bell; the page name drawn nowhere; the desktop pages still drawn as v1.8.8's.

## v1.8.11 (1 Dec 2026): To-Do List and Pengumuman are tabs of the phone's bottom bar

Asked by the app owner on 1 Dec 2026: "At Smartphone layout, make a menu tab at bottom for Pengumuman and To Do List
Page. Not on the Lainnya page anymore". Screen files only (`app.js`, `style.css`); under 900 px only.

- The bottom bar: Papan Saya, Papan Kantor, To-Do List, Pengumuman, Lainnya (a director: Pengecualian, Papan Kantor,
  Papan Saya, To-Do List, Pengumuman, Lainnya). Tugas baru stays the round button; for the keys and a screen reader it
  comes between Pengumuman and Lainnya, as it came before Lainnya.
- Five or six names do not fit across a phone: at 360 px a director's names ran over each other, and "Pengumuman" and
  "Announcements" were cut on most phones. Shown both ways, the owner picked this one: icons only, and the tab you are
  on is two columns wide with its name under it (since v1.8.10 that is the page's name on a phone). Every tab keeps its
  name for a screen reader. The other way, shorter words on the bar, was not taken. Every icon sits at the same height,
  with its name under it or not; the pill narrows with a narrow tab (the icon keeps its size); the count of new posts
  stays inside its tab, two digits included.
- A small tablet (up to 899 px) gets the same bar: at 768 px there is room for every name, but only the lit tab's shows.
  Say if every name should show where it fits.
- The count of new posts moved from Lainnya to Pengumuman. It goes when Pengumuman is opened, as before.
- Lainnya lists the rest under your card (Pengaturan, Bahasa, Mode gelap): Riwayat Tugas and Cara pakai, with Review
  Jumat for a director and for the person who keeps it, and Rutin and Orang & Pengaturan for a director.
- v1.8.10's "pages under Lainnya (To-Do List, Pengumuman, ...) show no title" holds for the pages still under Lainnya;
  To-Do List and Pengumuman are named by their lit tab.
- A computer is unchanged: the sidebar lists To-Do List and Pengumuman under Lainnya, the count beside Pengumuman.
- One edge: "Announcements" (English) on a director's 320 px screen is 92 px under an 89 px tab, so it runs about 2 px
  into the empty room beside its tab, over nothing.
- Checks: the same kind of harness as v1.8.9 (outside the repository; one hidden headless Chrome, the server answered
  by the harness, invented people), 139 of 139. At 390 px for a staff member and a director: the tabs and their order,
  one name drawn (the lit tab's, 12 px), the lit tab two columns wide, each tab at least 44 x 44 px, the count on
  Pengumuman only and gone after the visit, tapping To-Do List, Pengumuman and Lainnya, the lit tab on each (Riwayat
  Tugas and Pengumuman's archive included), the round button with its words on the first page and not on To-Do List,
  Lainnya's list.
  At 320, 360, 375, 390 and 412 px, in Indonesian and English, for both: on the first page, Pengumuman and Lainnya, with
  a count of 12, only the lit tab's name drawn, every name, pill and count on the screen and over no other tab's, every
  icon at the same height, no sideways scroll (60 rows). 899 px shows the two tabs, 900 px hides them. At 1280 px, seven pages in both languages draw every element at
  the same place with the same text as v1.8.10's files (14 pages). Controls, each seen to fire: every name drawn at
  360, a lit name too long for the first tab, the old 56 px pill at 320, a planted change on a computer. Red first: the
  phone checks fail on v1.8.10's files (3 tabs), and with any of three lines put back (the count's place in the code:
  26 checks fail; its position: 38; the icons centred as before: 60).
- `server.test.mjs` was not run (the server is unchanged). `browser_check.py`'s tab lists, out of date since v1.7.23,
  are further off now; not run, not changed. Not tried on a real phone. After the update everyone reloads once.

## v1.8.12 (2 Dec 2026): the office board's v1.7.30 to v1.7.35

Asked by the app owner on 2 Dec 2026, over the list of what the office board (`F:\Office Board`) had and this copy
did not: "Update this to Office Board Hosting". The office board's own log of these versions is not in this
repository, so what they do is written here.

- **Sub-task proposals (v1.7.30).** On a task's page its PIC and the people on its team get "+ Sub-tugas" too (until
  now only its Pemberi and the directors). The form is the same with the line "<Pemberi> perlu menyetujui sub-tugas
  ini dulu. Anda PIC-nya. ..."; the PIC field is locked to the one adding it, and Tim and Lampiran are hidden. The
  sub-task waits (status `usul`) for the task's Pemberi, whatever the request names: Setujui or Tolak under "Perlu
  persetujuan Anda" (a director may only Tolak; the one who added it may Tarik usulan). While it waits it is seen by
  that Pemberi, the one who added it, the task's PIC and team, and the directors; it holds back the task's proof
  ("Selesaikan dulu {n} sub-tugas yang masih terbuka"); cancelling the task cancels it. The Pemberi and the
  directors still add sub-tasks straight away.
- **Setujui starts the task (v1.7.31).** Approving a proposed task or sub-task puts it in Jalan with its start time,
  as if its PIC had pressed Mulai. If the PIC already runs the limit it is approved and waits in Antri for their
  Mulai; the Setujui is never refused for that. The history reads "Disetujui dan dimulai" or "Disetujui".
- **The bell keeps what still needs action (v1.7.31, v1.7.34).** Every task not started yet (Antri) that I am the PIC
  of or on the team of is listed and counted until someone on it presses Mulai (or it is cancelled or moved): "<name>
  membuat tugas untuk Anda, belum dimulai", or "Tugas Anda belum dimulai" when I made it myself or a routine did. A
  task whose Pemberi I am stays the same way until I decide: proof sent and not yet Terima or Minta koreksi ("<name>
  mengirim bukti, menunggu konfirmasi Anda"), and a proposal not yet Setujui or Tolak ("<name> mengusulkan tugas /
  sub-tugas, perlu persetujuan Anda"). Only the Pemberi named, not a director in their place. Opening the bell does
  not take these away; comments still leave once seen. The one-time "membuat tugas untuk Anda" item is gone: the
  listing replaces it (`notif_create` left the dictionary).
- **Remove your own proof item (v1.7.33).** A Hapus button beside a proof item (comment, file or link) under Bukti,
  for the person who added it only, while the task still takes proof and the item has not gone out with Submit.
  After Minta koreksi the items that were sent stay. No confirmation step. The item is deleted for good, a file from
  the disk too; the history keeps that it was added, gains "Bukti dihapus" and no longer shows its name; a removed
  comment leaves the bell. Server: action `unsend` with `{ evidence: id }`; each proof row carries `unsend: true`
  for the viewer who may remove it. Attachments (lampiran) are not covered.
- **"Kirim bukti" reads "Submit" (v1.7.34)**, in both languages. Sentences that only say proof is sent ("kirim
  bukti" in the SOP text, "Bukti dikirim" in the history) are unchanged. The tutorial videos still show and say
  "Kirim bukti".
- **A task and its sub-tasks count as one (v1.7.35).** Running tasks are counted by family, per person: someone
  running a task and three of its sub-tasks has 1, not 4; someone running only a sub-task has 1, and more sub-tasks
  of that same task add nothing. Mulai, Lanjutkan, Setujui, a new PIC or team member on a running task, the "Jalan
  n/3" heading on Papan Saya and Angka's running number all use it. A sub-task added straight away (by the Pemberi or
  a director) to a task that has been started (Jalan, or on hold after starting) starts at once; if its PIC or
  someone on its team has no room it waits in Antri, in their bell. Its PIC and team get one bell item, "<name>
  membuat sub-tugas untuk Anda, sudah berjalan", which leaves once seen; the history says "Dibuat dan langsung
  berjalan". Sub-tasks made before this version keep their status; Tugas baru's sub-tasks still wait.
- **Short bell items start at the left edge (v1.7.32)**: `.notif-item` no longer inherits a button's centring.
- **The printed sheet.** `make_sop_sheet.py` named the button "Kirim bukti", a word the dictionary no longer has, so
  its build refused ("words not in the app dictionary"). It names "Submit" now and the sheet is rebuilt: step 4 says
  "lalu tekan Submit", and SOP 1 carries the "(sebuah tugas dan sub-tugasnya dihitung satu)" of the dictionary. Two
  lines of `SOP_Papan_Tugas_Kantor.html` changed. The office board's own script still names the old word.
- **How it was brought over.** One three-way merge of the office board's changes since its v1.7.29 (commits 208aeee
  to 6b52ab2 there) onto v1.8.11: no conflict in the code, the tests, HANDOVER, the plan or the spec, and for each of
  those 11 files the lines added and removed are the same numbers as in the office board. Its `CHANGES_v1_7.md` was
  not taken. The code comments name v1.7.30 to v1.7.35, as there. No database change. The server changed, so the
  board is restarted (the VPS `update` does it).
- **After the update** everyone reloads the board once: a page loaded before it words the new bell items with its
  old texts (a task not started yet as "membuat tugas untuk Anda", proof waiting for a Pemberi as a comment; read
  from the code, not seen on a screen). At the
  restart everyone with a task in Antri finds it in the bell, and a Pemberi finds the proof and proposals waiting for
  them. How many that is on the VPS was not read from this PC.
- **Checks without a server, database or browser:** the six changed code and test files parse (`node
  --check`); the dictionary has the same 412 keys and placeholders in id and en, the 12 new keys are in both, and
  every key `app.js` names outright is in it; the staff sheet at v1.8.11 equalled a fresh build before the change
  (same hash) and builds again after it; this copy's `app.js` has no second place that draws a bell item, a proof
  list, "+ Sub-tugas" or the "Jalan n/3" heading (the same count of such lines as the office board's file); of the
  155 mutants, every anchor is found exactly once except three that were stale before this version too
  (`history_viewer_counts`, `todo_edit_any_person`, `todo_description_dropped`).
- **Tests run here** (2 Dec 2026, after the first commit of this version, on the owner's word: three files, one at
  a time, one throwaway PostgreSQL, stopped after). They sign in through `helpers.mjs`, with a username and a
  password. `team.test.mjs` 16 of 16, `pemberi.test.mjs` 9 of 9, `notif.test.mjs` 9 of 9 on its second run. Its
  first run was 8 of 9: NT4 added a person without a username, which this copy has refused since v1.8
  (`username_bad`). That line is not part of this update, and `notif.test.mjs` was not in `run_tests.mjs`'s list (it
  is missing from the office board's list too), so it cannot have passed here since v1.8 and no whole-suite run
  showed it. NT4 now gives a username and the list names the file; no other test was changed for this copy, and the
  whole suite has not run with it. Among the
  passes are two that had run nowhere before: NT7 as rewritten for v1.7.34, and TM4 (the team's limit) after the
  family count.
- **One screen pass** (a hidden headless Chrome against the real server on the throwaway database, with the tests'
  fictional people; the harness is NOT in this repository): 53 of 53, at 1280 and 390 px, the Pemberi's bell at 320
  px too. Among them: "Jalan 1/3" on Papan Saya with two and then three running tasks of one family; the number on
  the bell and its six new texts; the waiting items still listed after the bell was opened, the one-time item gone;
  every bell item at the left edge and no text cut; Hapus beside each of my proof items (66 x 40 px, inside the
  window, nothing over it), and pressing it removes the item on screen and in the database, with "Bukti dihapus" in
  the history; "+ Sub-tugas" for a PIC who is not the Pemberi; the proposal form (the line naming the Pemberi, PIC
  locked, Tim and Lampiran not shown, no sideways scroll, Buat tugas at the foot on a phone); Buat tugas making a
  sub-task that waits for the task's Pemberi; the Pemberi's Setujui starting it, "Disetujui dan dimulai", and the
  proposal leaving their bell; no page or console error. Three planted defects were each reported (a centred bell
  item, a 20 px Hapus button, a help line 2000 px wide). All nine of its screenshots were looked at.
- **Still not run:** `server.test.mjs` and the other test files (`fx`, `v15`, `rutin`, `ann`, `todo`, `pg`,
  `rules`), every mutant, `browser_check.py` and the seat checks. None of those test files makes a sub-task,
  approves a proposal or reads the bell (no `parent:`, `'approve'` or `notif` in them), and a task with no sub-task
  counts toward the limit as before, so the new rules cannot change their results; what they share with the three
  files that ran is the create, task-page and proof code. No code review of the ported logic was done here. Not
  seen: English, dark mode, a real phone, an
  on-screen keyboard over the proposal form, a refusal of Hapus on screen. The new tests were not seen failing
  against the older code.

## v1.8.13 (3 Dec 2026): proof items in their own boxes; Baca selengkapnya in Riwayat (Office Board v1.7.36)

The owner asked for it on the office board ("every comment or Proof File have a border" and a "read more" in Riwayat
"so they can see the complete sentence"), then: "Update on OFfice Board Hosting too". Screen files only; no database
or server change.

- **Bukti and Lampiran:** every item (a comment, a file or a link) sits in its own box with a thin border.
- **Riwayat:** the server writes only the first 200 characters of a comment into the history. Such a line now ends
  with "…" and a "Baca selengkapnya" button ("Read more") on its own line under the text; it shows the whole comment
  in place, with its line breaks, and "Sembunyikan" ("Show less") shortens it again. The full text comes from the
  task's own list of evidence. Lines that were complete before are unchanged; a removed item still shows no text.
- **How it came over:** the same three-way merge as v1.8.12 (`git merge-tree`, base `6b52ab2`, the office board's
  `b799dd8`). `app.js` and `style.css` merged with no conflict, and their added and removed lines are byte-for-byte
  the office board's (24 lines). `i18n.json` conflicted only because both sides add keys at the end:
  `read_more` and `read_less` were put after `filter_count` in both languages. CHANGES_v1_7.md left alone as before.
  The next port's merge base is `b799dd8`.
- **Checks here:** the dictionary has the same keys in the same order in both languages, English text for each, and
  no value equal to a server sentence; `node --check app.js`; this server writes a comment into the history the same
  way (200 characters, full text in the evidence list). The staff sheet rebuilds to the same bytes. A node script ran
  this copy's `h()` and `eventLine()` against a small fake page: 14 of 14, and three planted bugs each failed their
  own check. On the office board, one headless look at 1280 and 390 px, light and dark, measured the boxes and the
  button (see its CHANGES_v1_7.md, v1.7.36). Not run here: any test file, a browser look at this copy's own layout.
  The shop sees it only after a push and `bash office-board-vps.sh update` on the VPS.

## v1.8.14 (4 Dec 2026): several files in one upload, chosen files build a list (Office Board v1.7.37 and v1.7.38)

The owner asked for it on the office board ("Make a multi upload feature, so user doesnt have to upload file one by
one"; a sent comment must not clear the chosen file and an upload must not clear the comment; then "when user choose 1
and open, he can choose another one without delete the other file. But they can delete the other file before
uploading it"), then: "Do the same update for Hosting". Screen files only; no database or server change.

- **Several files:** in the task panel's Bukti/Lampiran form and in Tugas baru's attachments, every "Pilih file" adds
  to a list under the button; a file already listed is not added twice, and each listed file has its own Hapus until
  it is sent. "Unggah file" sends the list one file after another ("Mengunggah 2 dari 5..."); the server still takes
  one file per request, 15 MB each. A file over 15 MB is named and refused before anything is sent. If the server
  refuses a file part-way, the upload stops; the files sent show in the list and the ones not sent stay chosen
  ("Belum terunggah: ... File itu masih ada di pilihan."). Pengumuman keeps its single file.
- **The other field is kept:** the task panel is still drawn again after every action, but the comment and file form
  is moved into the new panel as it is: a sent comment empties the comment box and keeps the chosen files, an upload
  keeps the comment being typed. The panel keeps its scroll position. Another task, or closing and reopening the
  panel, starts with an empty form.
- **While files go:** "Unggah file", "Pilih file", the Hapus buttons and Submit stay disabled until the last file is
  in, even across a comment sent meanwhile (Submit tapped part-way would have sent the proof without the rest). Only
  while the panel stays open: closed and reopened mid-upload, its Submit is live (by the code). Files left in the
  list are not sent by Submit, only by "Unggah file".
- **How it came over:** the same three-way merge (`git merge-tree`, base `b799dd8`, the office board's `365db89`).
  `app.js`, `style.css` and `i18n.json` merged with no conflict, and their added and removed lines are byte-for-byte
  the office board's (110, 5 and 10 lines). New keys `uploading_n`, `upload_left`, `unpick_label`, in the same order
  in both languages after `read_less`. CHANGES_v1_7.md left alone as before. The next port's merge base is `365db89`.
- **Checks here (each run allowed by the owner):** the dictionary parses with the same keys in both languages;
  `node --check app.js`; the staff sheet rebuilds to the same bytes. The office board's headless Chrome check (real
  screen files from this copy, a small fake server, no database, real clicks, typing and file choosing) passed 39 of
  39 at 1280 px and 40 of 40 at 390 px, where one extra check confirmed this copy's phone layout was the one tested
  (the phone media query matched and the bottom bar was fixed; an earlier 390 px run, also 39 of 39, had not
  confirmed it). Cases: picks add up, a duplicate is skipped, Hapus before sending and after a comment redraw, a
  comment keeps the files and an upload keeps the comment, a double tap and a comment during a held upload (each file
  sent once, in order), Submit held during an upload, 2nd of 3 refused, 1st refused, a 16 MB file, another task and
  close/reopen empty, Tugas baru with two picks and one Hapus; no page errors. Not run here: any test file (no server
  change), English, dark mode, a real phone. The shop sees it only after a push and `bash office-board-vps.sh update`
  on the VPS.

## v1.8.15 (8 Dec 2026): tag someone in a comment with "@" (Office Board v1.7.39)

The owner asked for the office board's comment tags here too ("Update it to Office Board Hosting too").

- **Tagging:** in the task panel's comment box, "@" opens a list of the task's PIC, active team members and Pemberi,
  never the writer. Typing on narrows it (a name or nick that starts with what was typed); Up/Down move, Enter, Tab
  or a tap picks, Escape closes only the list, and any other key (Left, Home, Ctrl+A) closes it until the next
  character typed. A pick writes "@" and the full name into the text. With the list closed, Enter makes a new line.
  A letter or digit right before the "@" (an email address) opens nothing. A line under the box says "Ketik @ untuk
  menandai orang di tugas ini."; a task with nobody else on it shows neither.
- **What is a tag (server, `rules.mjs` `mentions`):** "@" and a person's name or nick, case ignored, no letter or
  digit right before the "@" or right after the name, the longest name at each "@". Only the task's PIC, team and
  Pemberi, never the writer, read from the whole comment; stored as `after.tags` on the comment's event. A nickname
  changed in Pengaturan (v1.8.8) counts from then on.
- **Bell:** who gets a comment is unchanged. The tagged person's item reads "Budi menandai Anda di komentar"; the
  others on the task keep "... menulis komentar".
- **How it came over:** the same three-way merge (`git merge-tree`, base `365db89`, the office board's `0039a31`).
  Only CHANGES_v1_7.md conflicted (left alone, as before). The seven app files' added and removed lines are
  byte-for-byte the office board's (153 lines, same order, numstat equal per file). The next port's merge base is
  `0039a31`.
- **Checks here:** `node --check` on the five changed code and test files; the dictionary parses with the same 420
  keys in both languages; the staff sheet rebuilds to the same bytes. The owner allowed the rule test only:
  `rules.test.mjs` 13/13. Not run here: `notif.test.mjs` (its new NT10 included), a browser look of the "@" list
  (it has not run on the office board either), English, dark mode, a real phone. This is a server change: the shop
  sees it only after a push and `bash office-board-vps.sh update` on the VPS, and an open page needs one reload.

## v1.8.16 (12 Dec 2026): the office board's v1.7.40 to v1.7.46

The owner asked for all of it here ("Need to update all to Hosting").

- **v1.7.40 Tunda:** a hold can wait for "Orang lain", a name typed for someone not on the board (`cards.waiting_name`).
  A bell comment or tag item stays until that item is clicked (`notif_read`, `POST .../read`); opening the bell no
  longer marks anything seen, and the old seen call is gone.
- **v1.7.41:** the typed Tunda name sits beside "Menunggu siapa" and wraps by its own box.
- **v1.7.42 Ubah in the facts rows:** the task panel's PIC, Tim, Tenggat and Yang melihat rows each carry a small
  Ubah button that opens the same form above the table. The four buttons above (Ubah tenggat, Ganti pemilik, Ubah tim,
  Siapa yang melihat) are gone. Only Batalkan stays there, and it stays behind Lainnya on a phone (`act-more`, v1.8.9).
  The rows keep their `data-k`, so the phone's wide lines still apply.
- **v1.7.43 and v1.7.44 Pembaruan:** app-update notes. A director gives a person the tick "Boleh menulis Pembaruan"
  (`people.updater`, in the Orang dialog beside Penjaga). The newest note shows as one box at the top of Notifikasi,
  counts +1 until seen, and has Ubah and Pembaruan baru for those who may write; no page, no Hapus.
- **v1.7.45:** the Notifikasi dialog is larger (960 px wide, up to 90% high; the list scrolls).
- **v1.7.46 Catatan:** a task made from a routine now carries the routine's Catatan as its description, so it shows in
  the task panel. Tasks made earlier keep an empty description.
- **Here only:** Hosting's sign-in username stays in every merged line (`person_add` and the person update write it
  beside `updater`; the Orang dialog sends both and keeps the v1.8.8 changed-only name and nickname). Three test calls
  that add a person now give a username (notif NT4, updates twice).
- **How it came over:** `git merge-tree`, base `0039a31`, the office board's `3dd0305`. CHANGES_v1_7.md conflicted and
  is left alone, as before; eleven hunks in db.mjs, server.mjs, app.js, notif.test.mjs and run_tests.mjs were
  resolved by hand as above. Per-file added and removed lines equal the office board's range, file for file. The next
  port's merge base is `3dd0305`.
- **Checks here:** `node --check` on the six changed code and test files, no conflict marker left, both dictionaries
  parse, the staff sheet rebuilds to the same bytes. Not run here: any test file (the owner's PC crashes under test
  load, so none was started without leave), a browser look at the Ubah rows, the Notifikasi box or the phone layout,
  English, dark mode. This is a server change: the shop sees it only after a push and `bash office-board-vps.sh update`
  on the VPS, and an open page needs one reload.
