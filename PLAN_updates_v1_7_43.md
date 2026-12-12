# Pembaruan (app-update notes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** People with a new tick post app-update notes. Each note sits in everyone else's bell until they click it, and a Lainnya page lists every note.

**Architecture:** A note is a row in a new `app_updates` table, and it points at one `events` row (card NULL, kind `update_add`). The bell's existing click marks (`notif_read`) and per-person floor (`notif_seen_id`) then apply unchanged. `notifRows` gains one query for those notes. The screen gets a page modelled on Pengumuman (same `.ann` card styles), a bell branch and a tick in the person dialog.

**Tech Stack:** Node (no framework) `app/server.mjs`, PostgreSQL through `app/lib/db.mjs`, vanilla ES5 `app/public/app.js` with the `h()` helper, `node:test` with `app/test/helpers.mjs`.

Spec: `SPEC_updates_v1_7_43.md`. Owner decisions: see the spec header.

**House rules that bind every task (project memory):**
- **Edit in place.** Work in F:\Office Board directly, with no worktree. `app\public` is live the moment a file is saved, so the screen files come last, after the restart.
- **Tests.** Ask the owner before ANY test run. Run one file at a time. Afterwards stop the test cluster and confirm port 55432 is free.
- **Restart.** It is owner-run; auto mode refuses mine. The line, with forward slashes because `!` runs in Git Bash:
  `! powershell -NoProfile -ExecutionPolicy Bypass -File "F:/Office Board/app/stop-office-board.ps1" && powershell -NoProfile -ExecutionPolicy Bypass -File "F:/Office Board/app/run-office-board.ps1" -Port 3006 -Data "F:/Office Board/data"`
- **Commits.** Public repo: commits carry NO co-author line. Commit with explicit paths, and read `git branch --show-current` first, as its own call.
- **i18n.** Every new `i18n.json` key needs its `en` text (server.test enforces it). Messages in `lib/messages.json` take `{"id":…,"en":…}`.
- **Test-title text** in single quotes must not contain an apostrophe.

---

### Task 0: Commit the owner's own app.js edit

The owner confirmed (10 Dec 2026) that the uncommitted change is theirs: the `no_subtasks` sentence is removed from the task panel (`app/public/app.js`, about line 1599). Commit it on its own, so later commits carry only this feature.

- [ ] **Step 1: Confirm the diff is still exactly that one line**

Run: `git -C "F:/Office Board" diff --stat` and `git -C "F:/Office Board" diff app/public/app.js`
Expected: `1 file changed, 1 insertion(+), 1 deletion(-)`, and the hunk replaces `h('p', { cls: 'muted', text: t('no_subtasks') })` with `h('p', { cls: 'muted'})`.

- [ ] **Step 2: Commit**

```bash
git -C "F:/Office Board" commit -m "Task panel: no 'no sub-tasks' sentence under an empty sub-task list (the owner's own edit)" -- app/public/app.js
```

---

### Task 1: The test file (written first, run in Task 4)

**Files:**
- Create: `app/test/updates.test.mjs`
- Modify: `app/test/run_tests.mjs` (add the file to its list; grep the list first)

- [ ] **Step 1: Write `app/test/updates.test.mjs`**

```js
// v1.7.43: Pembaruan, app-update notes in the bell (SPEC_updates_v1_7_43.md). A person with the tick (people.updater)
// posts; the note rings everyone else until they click it. Fictional people only (test/fixture/people.json).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp } from './helpers.mjs';

const apps = [];
after(async () => { for (const a of apps) { try { await a.close(); } catch { /* closed */ } } });
const T = { timeout: 90000 };
const D1 = 'T01', D2 = 'T02', DEWI = 'T03', EKO = 'T04', FAJAR = 'T05', GITA = 'T06';
const EVERYONE = [D1, D2, DEWI, EKO, FAJAR, GITA];

async function signedIn() {
  const a = await startApp({ tag: 'upd' });
  apps.push(a);
  for (const w of EVERYONE) await a.login(w);
  a.post = (w, body) => a.req(w, 'POST', '/api/updates', body);
  a.notes = async (w) => { const r = await a.req(w, 'GET', '/api/updates'); assert.equal(r.status, 200, r.text); return r.json; };
  // the bell's update items for w (other kinds are other tests' business)
  a.items = async (w) => { const r = await a.req(w, 'GET', '/api/notifications'); assert.equal(r.status, 200, r.text); return r.json.items.filter((n) => n.kind === 'update'); };
  a.count = async (w) => { const r = await a.req(w, 'GET', '/api/notifications/count'); assert.equal(r.status, 200, r.text); return r.json.n; };
  a.tick = async (w, on = true) => { const r = await a.req(D1, 'POST', `/api/people/${w}`, { updater: on }); assert.equal(r.status, 200, r.text); };
  return a;
}

test('U1 only a person with the tick posts; a director without it does not', T, async () => {
  const a = await signedIn();
  const n = a.eventCount();
  for (const w of [DEWI, D1]) {
    const r = await a.post(w, { title: 'v9.9 Coba', body: 'Isi' });
    assert.equal(r.status, 403, r.text);
    assert.equal(r.json.error, 'forbidden');
  }
  assert.equal(a.eventCount(), n, 'a refusal writes nothing');
  assert.equal((await a.notes(DEWI)).can_post, false);
  await a.tick(EKO);
  assert.equal((await a.notes(EKO)).can_post, true);
  const r = await a.post(EKO, { title: '  v9.9 Coba  ', body: 'Baris satu\nBaris dua' });
  assert.equal(r.status, 201, r.text);
  assert.deepEqual([r.json.update.title, r.json.update.author], ['v9.9 Coba', EKO], 'trimmed, and the poster recorded');
  assert.deepEqual((await a.notes(DEWI)).updates.map((u) => u.body), ['Baris satu\nBaris dua'], 'everyone reads it, line breaks kept');
});

test('U2 a note rings everyone signed in except its poster, and the count has it', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  const before = {};
  for (const w of EVERYONE) before[w] = await a.count(w);
  const id = (await a.post(EKO, { title: 'v9.9 Bel', body: 'Isi' })).json.update.id;
  for (const w of EVERYONE) {
    const items = await a.items(w);
    if (w === EKO) { assert.deepEqual(items, [], 'not for its poster'); assert.equal(await a.count(w), before[w]); continue; }
    assert.equal(items.length, 1, w);
    assert.deepEqual([items[0].upd, items[0].title, items[0].actor, items[0].card], [id, 'v9.9 Bel', EKO, null], w);
    assert.equal(await a.count(w), before[w] + 1, w + ': the badge counts it');
  }
});

test('U3 a click takes the note from that one bell only; reading the page clears nothing', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  await a.post(EKO, { title: 'v9.9 Klik', body: 'Isi' });
  await a.notes(GITA);
  assert.equal((await a.items(GITA)).length, 1, 'opening the Pembaruan page leaves the bell item');
  const [n] = await a.items(DEWI);
  const r = await a.req(DEWI, 'POST', '/api/notifications/read', { id: n.id });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(await a.items(DEWI), [], 'gone for the one who clicked');
  assert.equal((await a.items(GITA)).length, 1, 'still there for everyone else');
  assert.equal((await a.notes(DEWI)).updates.length, 1, 'the page keeps the note');
});

test('U4 someone added after a note gets no item for it, but gets the next one', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  await a.post(EKO, { title: 'v9.9 Lama', body: 'Isi' });
  const np = await a.req(D1, 'POST', '/api/people', { name: 'Uji Orang Baru', role: 'staf' });
  assert.equal(np.status, 201, np.text);
  const who = np.json.person.id;
  a.pins.set(who, np.json.pin);
  await a.login(who);
  assert.deepEqual(await a.items(who), [], 'no backlog of old notes');
  assert.equal((await a.notes(who)).updates.length, 1, 'the page still shows it');
  await a.post(EKO, { title: 'v9.9 Baru', body: 'Isi' });
  assert.deepEqual((await a.items(who)).map((x) => x.title), ['v9.9 Baru']);
});

test('U5 an edit changes the title everywhere and does not ring again', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  const id = (await a.post(EKO, { title: 'v9.9 Salah', body: 'Isi' })).json.update.id;
  const [n] = await a.items(DEWI);
  await a.req(DEWI, 'POST', '/api/notifications/read', { id: n.id });
  await a.tick(FAJAR); // anyone with the tick may change any note
  const r = await a.req(FAJAR, 'POST', `/api/updates/${id}/edit`, { title: 'v9.9 Benar', body: 'Isi baru' });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.update.edited_at, 'marked as edited');
  assert.deepEqual(await a.items(DEWI), [], 'an edit rings nobody who clicked it');
  assert.deepEqual((await a.items(GITA)).map((x) => x.title), ['v9.9 Benar'], 'the bell shows the new title');
  assert.deepEqual((await a.notes(GITA)).updates.map((u) => [u.title, u.body]), [['v9.9 Benar', 'Isi baru']]);
  assert.equal((await a.req(DEWI, 'POST', `/api/updates/${id}/edit`, { title: 'x', body: 'y' })).status, 403);
  assert.equal((await a.req(FAJAR, 'POST', '/api/updates/999999/edit', { title: 'x', body: 'y' })).status, 404);
});

test('U6 a removed note leaves every bell and the page; the change log has both lines', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  const id = (await a.post(EKO, { title: 'v9.9 Hapus', body: 'Isi' })).json.update.id;
  assert.equal((await a.req(DEWI, 'POST', `/api/updates/${id}/delete`, {})).status, 403);
  const r = await a.req(EKO, 'POST', `/api/updates/${id}/delete`, {});
  assert.equal(r.status, 200, r.text);
  for (const w of EVERYONE) assert.deepEqual(await a.items(w), [], w);
  assert.deepEqual((await a.notes(GITA)).updates, []);
  assert.equal((await a.req(EKO, 'POST', `/api/updates/${id}/delete`, {})).status, 404, 'a second remove finds nothing');
  const log = (await a.req(D1, 'GET', '/api/admin-events?limit=50')).json.events;
  assert.ok(log.some((e) => e.kind === 'update_add' && e.actor === EKO), 'written');
  assert.ok(log.some((e) => e.kind === 'update_delete' && e.actor === EKO), 'removed');
});

test('U7 only a director sets the tick, and a person edit without the key keeps it', T, async () => {
  const a = await signedIn();
  assert.equal((await a.req(DEWI, 'POST', `/api/people/${EKO}`, { updater: true })).status, 403);
  await a.tick(EKO);
  const mine = async () => (await a.req(EKO, 'GET', '/api/me')).json.me.updater;
  assert.equal(await mine(), 1);
  const r = await a.req(D1, 'POST', `/api/people/${EKO}`, { nick: 'Ek' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.person.updater, 1, 'an old dialog that leaves the key out keeps it');
  await a.tick(EKO, false);
  assert.equal(await mine(), 0);
  assert.equal((await a.post(EKO, { title: 'v9.9', body: 'Isi' })).status, 403, 'taken away, it stops posting');
  const np = await a.req(D1, 'POST', '/api/people', { name: 'Uji Penulis', role: 'staf', updater: true });
  assert.equal(np.status, 201, np.text);
  assert.equal(np.json.person.updater, 1, 'Tambah orang sets it too');
});

test('U8 an empty title or text is refused; a long one is cut at its limit', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  const n = a.eventCount();
  for (const [body, code] of [[{ title: '  ', body: 'Isi' }, 'need_upd_title'], [{ title: 'v9.9', body: '' }, 'need_upd_body'], [{ body: 'Isi' }, 'need_upd_title']]) {
    const r = await a.post(EKO, body);
    assert.equal(r.status, 400, r.text);
    assert.equal(r.json.error, code);
  }
  assert.equal(a.eventCount(), n, 'a refusal writes nothing');
  const r = await a.post(EKO, { title: 'J'.repeat(250), body: 'I'.repeat(6000) });
  assert.equal(r.status, 201, r.text);
  assert.deepEqual([r.json.update.title.length, r.json.update.body.length], [200, 5000]);
});
```

- [ ] **Step 2: Add it to the whole-suite runner**

Run: `grep -n "test.mjs" "F:/Office Board/app/test/run_tests.mjs"`, then add `'updates.test.mjs'` to that list in the same style (Edit tool).

- [ ] **Step 3: Parse-check (no run)**

Run: `node --check "F:/Office Board/app/test/updates.test.mjs"`
Expected: no output, exit 0.

---

### Task 2: Data (lib/db.mjs)

**Files:**
- Modify: `app/lib/db.mjs` (SCHEMA end before the closing backtick, near line 59; TABLES and SERIAL_TABLES lines 61-62; late columns near line 105)

- [ ] **Step 1: Add the table to SCHEMA, after the `notif_read` table**

```sql
CREATE TABLE IF NOT EXISTS app_updates(
  id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, author TEXT NOT NULL REFERENCES people(id),
  event BIGINT NOT NULL REFERENCES events(id), created_at BIGINT NOT NULL, edited_at BIGINT);
```

- [ ] **Step 2: Add it to the move/restore lists**

```js
export const TABLES = ['people', 'cards', 'card_people', 'evidence','events', 'routines', 'reviews', 'settings', 'sessions', 'todos', 'announcements', 'notif_read', 'app_updates'];
export const SERIAL_TABLES = ['cards', 'evidence', 'events', 'routines', 'reviews', 'todos', 'announcements', 'app_updates'];
```

- [ ] **Step 3: Add the column after the `ann_seen_at` line**

```js
  // v1.7.43: may write Pembaruan (app-update notes); a director sets it on the person. Nobody has it at first.
  db.exec('ALTER TABLE people ADD COLUMN IF NOT EXISTS updater INTEGER NOT NULL DEFAULT 0 CHECK(updater IN (0,1))');
```

- [ ] **Step 4: Parse-check**

Run: `node --check "F:/Office Board/app/lib/db.mjs"`. Expected: exit 0.

---

### Task 3: Server (server.mjs, lib/messages.json)

**Files:**
- Modify: `app/server.mjs` (pubPerson line 101; `/api/me` line 429; `POST /api/people` lines 676-678; `personUpdate` near lines 1460-1468; the bell near lines 826-874; PARAM_ROUTES near line 1503)
- Modify: `app/lib/messages.json`

- [ ] **Step 1: The person shape carries the tick**

Line 101:
```js
  const pubPerson = (p) => ({ id: p.id, name: p.name, nick: p.nick, role: p.role, keeper: p.keeper, updater: p.updater, active: p.active });
```
In `/api/me` (`const mine = …`), add `updater: me.updater,` after `keeper: me.keeper,`.

- [ ] **Step 2: Tambah orang takes it**

```js
      q('INSERT INTO people(id, name, nick, role, keeper, updater, active, pin_hash, must_change_pin, notif_seen_id) VALUES (?,?,?,?,?,?,1,?,1,(SELECT COALESCE(MAX(id), 0) FROM events))')
        .run(id, name, str(body.nick, 40), body.role, body.keeper ? 1 : 0, body.updater ? 1 : 0, hashPin(pin));
      writeEvent(null, me.id, 'person_add', { after: { id, name, role: body.role, keeper: body.keeper ? 1 : 0, updater: body.updater ? 1 : 0 } });
```

- [ ] **Step 3: A person edit takes it, and keeps it when left out**

In `personUpdate`, after the `keeper` line:
```js
    if (body.updater !== undefined) next.updater = body.updater ? 1 : 0; // v1.7.43; an old dialog leaves it out and keeps it
```
and the UPDATE:
```js
      q('UPDATE people SET name = ?, nick = ?, role = ?, keeper = ?, updater = ?, active = ? WHERE id = ?').run(next.name, next.nick, next.role, next.keeper, next.updater, next.active, p.id);
```

- [ ] **Step 4: The notes section, placed right after the `/api/announcements/new` route (line 800)**

```js
  // ------------------------------------------------------------------ v1.7.43: Pembaruan, app-update notes
  // (the app owner, 10 Dec 2026: "so i can give a notification for a new Update"; SPEC_updates_v1_7_43.md). Everyone
  // signed in reads them. Only a person with the "Boleh menulis Pembaruan" tick (people.updater, set by a director)
  // writes, changes or removes one, any one. A note rings through its own events row (update_add, app_updates.event),
  // so the bell's click marks (notif_read) and a new person's floor (notif_seen_id) apply to it unchanged.
  const canUpdate = (me) => me.updater === 1;
  const getUpd = (id) => q('SELECT * FROM app_updates WHERE id = ?').get(id);
  const pubUpd = (u) => ({ id: u.id, title: u.title, body: u.body, author: u.author, created_at: u.created_at, edited_at: u.edited_at });
  function updFields(body) {
    const title = str(body.title, 200);
    if (!title) refuse(400, 'need_upd_title');
    const text = str(body.body, 5000);
    if (!text) refuse(400, 'need_upd_body');
    return { title, body: text };
  }
  // ponytail: every note, no paging; a page of them if the list ever grows long
  add('GET', '/api/updates', (ctx) => send(ctx.res, 200, {
    updates: q('SELECT * FROM app_updates ORDER BY id DESC').all().map(pubUpd), can_post: canUpdate(ctx.me) }));
  add('POST', '/api/updates', async (ctx) => {
    if (!canUpdate(ctx.me)) refuse(403, 'forbidden'); // shortcut only; repeated after the body (FX11)
    const body = await readJson(ctx);
    const me = ctx.me;
    if (!canUpdate(me)) refuse(403, 'forbidden');
    const f = updFields(body);
    const id = tx(() => {
      const ev = Number(q('INSERT INTO events(card, actor, at, kind, detail) VALUES (NULL,?,?,?,?) RETURNING id')
        .run(me.id, now(), 'update_add', JSON.stringify({ title: f.title })).lastInsertRowid);
      return Number(q('INSERT INTO app_updates(title, body, author, event, created_at) VALUES (?,?,?,?,?) RETURNING id')
        .run(f.title, f.body, me.id, ev, now()).lastInsertRowid);
    });
    send(ctx.res, 201, { update: pubUpd(getUpd(id)) });
  });
  async function updEdit(ctx, id) {
    if (!canUpdate(ctx.me)) refuse(403, 'forbidden');
    const body = await readJson(ctx);
    if (!canUpdate(ctx.me)) refuse(403, 'forbidden');
    const f = updFields(body);
    // no new event: an edit rings nobody again
    if (q('UPDATE app_updates SET title = ?, body = ?, edited_at = ? WHERE id = ?').run(f.title, f.body, now(), id).changes !== 1) refuse(404, 'not_found');
    send(ctx.res, 200, { update: pubUpd(getUpd(id)) });
  }
  async function updDelete(ctx, id) {
    if (!canUpdate(ctx.me)) refuse(403, 'forbidden');
    await readJson(ctx); // FX11: read the body, then check the session again
    const me = ctx.me;
    if (!canUpdate(me)) refuse(403, 'forbidden');
    tx(() => {
      const u = getUpd(id);
      if (!u || q('DELETE FROM app_updates WHERE id = ?').run(id).changes !== 1) refuse(404, 'not_found');
      writeEvent(null, me.id, 'update_delete', { update: id, title: u.title });
    });
    send(ctx.res, 200, { ok: true });
  }
```

- [ ] **Step 5: The bell lists the notes**

In `notifRows`, after the `for (const w of wait) { … }` loop and before `return out.sort(…)`:
```js
    // v1.7.43: an app-update note by someone else, above my floor, not clicked yet; a removed note has no row
    const upd = q(`SELECT e.id, u.id AS upd, e.actor, e.at, u.title FROM app_updates u JOIN events e ON e.id = u.event
      WHERE e.id > ? AND u.author <> ? AND NOT EXISTS (SELECT 1 FROM notif_read n WHERE n.person = ? AND n.event = e.id)`).all(sinceId, me.id, me.id);
    for (const x of upd) out.push({ ...x, card: null, kind: 'update', after: {} });
```
In `GET /api/notifications`, change the item's `kind` and add `upd`:
```js
      kind: e.kind === 'create' || e.kind === 'update' ? e.kind : 'comment', upd: e.upd || null, propose: !!e.propose, todo: !!e.todo, wait: e.wait || null, tag: !!e.tag,
```

- [ ] **Step 6: The two routes with an id, in PARAM_ROUTES after the announcement lines**

```js
    ['POST', /^\/api\/updates\/(\d{1,12})\/edit$/, (ctx, m) => updEdit(ctx, Number(m[1]))],
    ['POST', /^\/api\/updates\/(\d{1,12})\/delete$/, (ctx, m) => updDelete(ctx, Number(m[1]))],
```

- [ ] **Step 7: The refusal texts in `app/lib/messages.json`, after `need_ann_body`**

```json
 "need_upd_title": {"id":"Tulis judul pembaruan.","en":"Write the update's title."},
 "need_upd_body": {"id":"Tulis apa yang berubah.","en":"Write what changed."},
```

- [ ] **Step 8: Checks that need no test run**

Run: `node --check "F:/Office Board/app/server.mjs"` (exit 0) and `node -e "JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))" "F:/Office Board/app/lib/messages.json"` (exit 0).
Run: `grep -n "q('INSERT INTO people\|UPDATE people SET name\|kind: e.kind ===" "F:/Office Board/app/test/mutants.mjs"`. Expected: no hits, so no mutant needle broke.

---

### Task 4: Run the new test file (owner's OK first)

- [ ] **Step 1: Ask the owner.** Propose `updates.test.mjs` alone (about a minute, one throwaway PostgreSQL on 55432, stopped after). Also offer `notif.test.mjs`, because the bell's list changed shape.
- [ ] **Step 2: Run what was allowed**

Run (PowerShell): `Push-Location "F:\Office Board\app"; try { node --test --test-reporter=tap test/updates.test.mjs > "<scratchpad>\ob-upd-test.out" 2>&1; "exit=$LASTEXITCODE" } finally { Pop-Location }`
Expected: `# pass 8`, `# fail 0`, no `^not ok` lines, exit=0.
- [ ] **Step 3: Stop the test cluster and confirm 55432 is free**

Run: `& "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" -D "F:\Office Board\app\test\_tmp\pg" stop -m fast`, then `Get-NetTCPConnection -LocalPort 55432 -State Listen -ErrorAction SilentlyContinue` (expected: nothing).
- [ ] **Step 4: Commit the server half**

```bash
git -C "F:/Office Board" add app/test/updates.test.mjs
git -C "F:/Office Board" commit -m "v1.7.43 server: Pembaruan notes, the updater tick, and their bell items" -- app/lib/db.mjs app/server.mjs app/lib/messages.json app/test/updates.test.mjs app/test/run_tests.mjs
```

---

### Task 5: The owner's restart

- [ ] **Step 1: Hand over the restart line** (above, verbatim), saying the board is down for a few seconds.
- [ ] **Step 2: Verify the new server**

Run: `curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3006/api/updates` (expected 401: the route exists; the old code answered 404). Read the new board pid: `Get-NetTCPConnection -LocalPort 3006 -State Listen | Select OwningProcess`.

---

### Task 6: Screen (i18n.json, app.js)

**Files:**
- Modify: `app/public/i18n.json` (in both `id` and `en`, after `fact_edit`)
- Modify: `app/public/app.js` (icon table near line 273; `moreItems` line 436; `notifDialog` lines 397-411; the person dialog lines 2075, 2096, 2101, 2106, 2115; new functions after `openAnnForm`)

- [ ] **Step 1: Dictionary.** In `id`, after `"fact_edit": "Ubah",`:

```json
  "upd": "Pembaruan",
  "upd_new_btn": "Tulis pembaruan",
  "upd_empty": "Belum ada pembaruan.",
  "upd_edit": "Ubah",
  "upd_edit_label": "Ubah pembaruan {title}",
  "upd_del": "Hapus",
  "upd_del_label": "Hapus pembaruan {title}",
  "upd_del_q": "Hapus pembaruan ini dari halaman dan dari lonceng semua orang?",
  "upd_del_yes": "Ya, hapus",
  "upd_cancel": "Batal",
  "upd_edited": "diubah {d}",
  "upd_dlg_new": "Pembaruan baru",
  "upd_dlg_edit": "Ubah pembaruan",
  "upd_dlg_note": "Semua orang menerimanya di lonceng, sampai mereka menekannya.",
  "upd_dlg_note_edit": "Perubahan tidak membunyikan lonceng lagi.",
  "upd_f_title": "Judul (misalnya versi dan perubahannya)",
  "upd_f_body": "Apa yang berubah",
  "notif_update": "Pembaruan aplikasi",
  "p_updater": "Boleh menulis Pembaruan",
  "adm_update_add": "Pembaruan ditulis",
  "adm_update_delete": "Pembaruan dihapus",
```
In `en`, after `"fact_edit": "Change",`:
```json
  "upd": "Updates",
  "upd_new_btn": "Write an update",
  "upd_empty": "No updates yet.",
  "upd_edit": "Edit",
  "upd_edit_label": "Edit the update {title}",
  "upd_del": "Remove",
  "upd_del_label": "Remove the update {title}",
  "upd_del_q": "Remove this update from the page and from everyone's bell?",
  "upd_del_yes": "Yes, remove",
  "upd_cancel": "Cancel",
  "upd_edited": "edited {d}",
  "upd_dlg_new": "New update",
  "upd_dlg_edit": "Edit update",
  "upd_dlg_note": "Everyone gets it in the bell until they press it.",
  "upd_dlg_note_edit": "A change does not ring the bell again.",
  "upd_f_title": "Title (for example the version and the change)",
  "upd_f_body": "What changed",
  "notif_update": "App update",
  "p_updater": "May write updates",
  "adm_update_add": "Update written",
  "adm_update_delete": "Update removed",
```

- [ ] **Step 2: Icon and menu entry.** In the icon table, after the `ann:` line:
```js
    updates: 'M12 3l2.2 5.3L20 9l-4.4 3.8L17 18.5 12 15.6 7 18.5l1.4-5.7L4 9l5.8-.7z', // v1.7.43 Pembaruan: a star
```
In `moreItems`, after `items.push(['ann', 'ann']);`:
```js
    items.push(['updates', 'upd']); // v1.7.43: Pembaruan, for everyone
```

- [ ] **Step 3: The page, the note card and the form, after `openAnnForm`**

```js
  // v1.7.43: Pembaruan, the app-update notes (SPEC_updates_v1_7_43.md). Everyone reads them; a person with the tick
  // (ME.updater; the server decides again on every write) writes, changes and removes them. #updates/<id> comes from
  // the bell and moves to that note. Reading the page clears nothing in the bell (only a click on its item does).
  ROUTES.updates = function (arg) {
    var list = h('div', { id: 'upd-list' });
    var seq = 0;
    var load = function () {
      var mine = ++seq;
      pageGet('/api/updates').then(function (r) {
        if (!ME || mine !== seq) return;
        var fid = document.activeElement && document.activeElement.id;
        clear(list);
        if (!r.ok) return showErr(list, r);
        var items = r.data.updates;
        list.appendChild(items.length ? h('div', { cls: 'ann-list' }, items.map(function (u) { return updItem(u, load); }))
          : h('p', { cls: 'muted empty', id: 'upd-empty', text: t('upd_empty') }));
        var at = arg && document.getElementById('upd-' + arg);
        if (at) { arg = ''; at.focus(); return; } // once: a later reload keeps the reader where they are
        if (fid && document.activeElement === document.body) { var f = document.getElementById(fid); if (f) f.focus(); else view.focus(); }
      });
    };
    view.appendChild(h('div', { cls: 'page-head' }, h('h1', { text: t('upd') }),
      ME.updater === 1 ? h('button', { type: 'button', id: 'upd-new', onclick: function () { openUpdForm(load); } }, icon('new'), h('span', { text: t('upd_new_btn') })) : null));
    view.appendChild(list);
    load();
  };
  function updItem(u, reload) {
    var slot = h('div', { cls: 'msg' });
    var acts = null;
    if (ME.updater === 1) {
      acts = h('div', { cls: 'row ann-acts' });
      var ask; // Hapus asks once, in the page
      var plain = function () {
        clear(acts);
        acts.appendChild(h('button', { type: 'button', id: 'upd-edit-' + u.id, cls: 'secondary small', 'aria-label': tf('upd_edit_label', { title: u.title }), text: t('upd_edit'),
          onclick: function () { openUpdForm(reload, u); } }));
        acts.appendChild(h('button', { type: 'button', id: 'upd-del-' + u.id, cls: 'secondary small', 'aria-label': tf('upd_del_label', { title: u.title }), text: t('upd_del'), onclick: ask }));
      };
      ask = function () {
        clear(acts);
        var no = h('button', { type: 'button', id: 'upd-del-no-' + u.id, cls: 'secondary small', text: t('upd_cancel'), onclick: function () { plain(); document.getElementById('upd-del-' + u.id).focus(); } });
        acts.appendChild(h('p', { cls: 'fhelp', id: 'upd-del-q-' + u.id, text: t('upd_del_q') }));
        acts.appendChild(h('button', { type: 'button', id: 'upd-del-yes-' + u.id, cls: 'danger small', 'aria-describedby': 'upd-del-q-' + u.id, text: t('upd_del_yes'), onclick: function () {
          api('POST', '/api/updates/' + u.id + '/delete', {}).then(function (x) { if (!x.ok) return showErr(slot, x); reload(); });
        } }));
        acts.appendChild(no);
        no.focus(); // the safe choice under the finger
      };
      plain();
    }
    return h('article', { cls: 'ann', id: 'upd-' + u.id, tabindex: '-1' },
      h('h2', { text: u.title }),
      h('div', { cls: 'meta' },
        h('span', { cls: 'who' }, avatar(u.author, 'sm'), h('span', { text: personName(u.author) })),
        h('span', { text: fmtTime(u.created_at) }),
        u.edited_at ? h('span', { text: tf('upd_edited', { d: fmtDate(dayOf(u.edited_at)) }) }) : null),
      h('p', { cls: 'body', text: u.body }),
      acts, slot);
  }
  // The note form in a native <dialog>, as Pengumuman's. u: a note to change instead of a new one.
  function openUpdForm(added, u) {
    var openerId = u ? 'upd-edit-' + u.id : 'upd-new';
    var msg = h('div', { cls: 'msg' });
    var title = h('input', { id: 'upd-title', type: 'text', maxlength: '200', autocomplete: 'off' });
    var body = h('textarea', { id: 'upd-body', rows: '8', maxlength: '5000' });
    if (u) { title.value = u.title; body.value = u.body; }
    var dlg = h('dialog', { id: 'upd-dlg', cls: 'dlg', 'aria-labelledby': 'upd-dlg-h', onclose: function () {
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      var o = document.getElementById(openerId);
      if (o) o.focus(); // back to the button that opened it
    } },
      h('div', { cls: 'dr-head' }, h('h1', { id: 'upd-dlg-h', cls: 'dr-title', text: t(u ? 'upd_dlg_edit' : 'upd_dlg_new') }),
        h('button', { type: 'button', id: 'upd-dlg-close', cls: 'icon-btn secondary', 'aria-label': t('close'), onclick: function () { dlg.close(); } }, icon('close'))),
      h('div', { cls: 'dr-body' },
        h('p', { cls: 'muted', id: 'upd-note', text: t(u ? 'upd_dlg_note_edit' : 'upd_dlg_note') }),
        h('form', { id: 'upd-form', onsubmit: function (ev) {
          ev.preventDefault();
          var submit = document.getElementById('upd-save');
          if (submit.disabled) return; // a second tap saves nothing twice
          submit.disabled = true;
          api('POST', u ? '/api/updates/' + u.id + '/edit' : '/api/updates', { title: title.value, body: body.value }).then(function (x) {
            if (!x.ok) { submit.disabled = false; showErr(msg, x); (x.data && x.data.error === 'need_upd_body' ? body : title).focus(); return; }
            if (dlg.open) dlg.close();
            added();
          });
        } },
          h('label', { for: 'upd-title', text: t('upd_f_title') }), title,
          h('label', { for: 'upd-body', text: t('upd_f_body') }), body,
          h('div', { cls: 'row' }, h('button', { type: 'submit', id: 'upd-save', text: t('btn_save') }),
            h('button', { type: 'button', id: 'upd-cancel', cls: 'secondary', text: t('upd_cancel'), onclick: function () { dlg.close(); } })),
          msg)));
    layer.appendChild(dlg);
    dlg.showModal();
    title.focus();
  }
```
Before writing, read the end of `openAnnForm` (the lines after `layer.appendChild(dlg);`) and do what it does after `showModal()`, so the two forms open the same way.

- [ ] **Step 4: The bell item.** In `notifDialog`, change the click's navigation:
```js
          go(n.kind === 'update' ? 'updates' : 'card', String(n.kind === 'update' ? n.upd : n.card)); // v1.7.43: a note opens Pembaruan at it
```
and put the update text first in the label expression:
```js
            h('span', { text: n.kind === 'update' ? t('notif_update') : n.todo ? (…unchanged…) }),
```
The read POST stays as it is: an update item is neither `todo` nor `wait`, so the click marks it.

- [ ] **Step 5: The person dialog.** After the `keeper` input (line 2075):
```js
    var updater = h('input', { id: 'pd-updater', type: 'checkbox', checked: !!(p && p.updater === 1) }); // v1.7.43
```
After the keeper label (line 2115):
```js
          h('label', { cls: 'check', for: 'pd-updater' }, updater, h('span', { text: t('p_updater') })),
```
In both POST bodies (lines 2096 and 2101), add `updater: updater.checked` after `keeper: keeper.checked`. On the reset line (2106), add `updater.checked = false;`.

- [ ] **Step 6: Checks**

Run: `node --check "F:/Office Board/app/public/app.js"`, and parse i18n.json, printing every new key in both languages:
`node -e "const d=require(process.argv[1]); const ks=Object.keys(d.id).filter(k=>/^(upd|notif_update|p_updater|adm_update)/.test(k)); console.log(ks.length, ks.filter(k=>!(k in d.en)))" "F:/Office Board/app/public/i18n.json"`
Expected: `21 []`.
Run: `curl -s http://127.0.0.1:3006/app.js | grep -c "ROUTES.updates"` (expected 1) and `curl -s http://127.0.0.1:3006/i18n.json | grep -c "notif_update"` (expected 2).
Grep the specs for any text these edits changed: `grep -rn "go('card', String(n.card))\|keeper: keeper.checked" "F:/Office Board/app/test" "F:/Office Board/seat_checks"`. Fix or list each hit.

- [ ] **Step 7: Commit the screen half**

```bash
git -C "F:/Office Board" commit -m "v1.7.43 screen: the Pembaruan page, the bell item and the Boleh menulis Pembaruan tick" -- app/public/app.js app/public/i18n.json
```

---

### Task 7: Notes and hand-over

- [ ] **Step 1:** Add a `# v1.7.43 (10 Dec 2026)` entry to `CHANGES_v1_7.md` with Asked, Done, the defaults, the go-live steps taken, what was and was not checked, and "a director ticks the poster first". Commit it with its path.
- [ ] **Step 2:** Update the memory note `office-board-updates-v1743.md` and the MEMORY.md index line: built, commits, board pid, tests run.
- [ ] **Step 3:** Tell the owner what to do next: a director ticks "Boleh menulis Pembaruan" for them under Orang & Pengaturan > Atur, then they post from Lainnya > Pembaruan. Then offer one hidden-Chrome look covering v1.7.41-43 (it needs their OK).
