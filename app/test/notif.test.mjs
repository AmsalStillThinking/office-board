// v1.7.24: the bell. What rings, for whom, and what is new: GET /api/notifications (since v1.7.40 an item stays until
// POST /api/notifications/read says it was clicked), GET /api/notifications/count and
// /api/me's notif_new. Fictional people only (test/fixture/people.json).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { startApp, APP_DIR, FIXTURE, rawDb, PNG } from './helpers.mjs';

const apps = [];
after(async () => { for (const a of apps) { try { await a.close(); } catch { /* closed */ } } });
const T = { timeout: 90000 };
const D1 = 'T01', D2 = 'T02', DEWI = 'T03', EKO = 'T04', FAJAR = 'T05', GITA = 'T06';
const EVERYONE = [D1, D2, DEWI, EKO, FAJAR, GITA];

async function signedIn() {
  const a = await startApp({ tag: 'notif' });
  apps.push(a);
  for (const w of EVERYONE) await a.login(w);
  // what rings for w, as [kind, card, actor]; a.bell opens the list and clicks every item a click takes away (v1.7.40:
  // the events; a task not started yet or waiting for my decision is not taken away by a click, so the screen sends none)
  a.list = async (w) => { const r = await a.req(w, 'GET', '/api/notifications'); assert.equal(r.status, 200, r.text); return r.json.items; };
  a.read = (w, id) => a.req(w, 'POST', '/api/notifications/read', { id });
  a.bell = async (w) => {
    const items = await a.list(w);
    for (const n of items) if (!n.todo && !n.wait) { const r = await a.read(w, n.id); assert.equal(r.status, 200, r.text); }
    return items;
  };
  a.rings = async (w) => (await a.bell(w)).map((n) => [n.kind, n.card, n.actor]);
  a.count = async (w) => { const r = await a.req(w, 'GET', '/api/notifications/count'); assert.equal(r.status, 200, r.text); return r.json.n; };
  a.me = async (w) => (await a.req(w, 'GET', '/api/me')).json.notif_new;
  a.readAll = async () => { for (const w of EVERYONE) await a.bell(w); };
  return a;
}

test('NT1 a new task waits in the bell of its PIC and team until Mulai; not its maker, a viewer or a director (v1.7.31)', T, async () => {
  const a = await signedIn();
  for (const w of EVERYONE) assert.equal(await a.count(w), 0, 'nobody starts with a backlog');
  const c = await a.create(DEWI, { owner: EKO, members: [FAJAR], private: true, viewers: [GITA], title: 'Tugas untuk Eko' });
  assert.equal(await a.me(EKO), 1, '/api/me counts it for the PIC');
  assert.equal(await a.count(FAJAR), 1, 'and for the team');
  for (const w of [DEWI, GITA, D1, D2]) assert.equal(await a.count(w), 0, w + ' is not rung');
  const items = await a.bell(EKO);
  assert.deepEqual(items.map((n) => [n.kind, n.todo, n.card, n.actor, n.title]), [['create', true, c, DEWI, 'Tugas untuk Eko']]);
  assert.equal(await a.count(EKO), 1, 'opening the list does not take it away');
  assert.deepEqual((await a.bell(EKO)).map((n) => n.card), [c], 'still listed the next time');
  // Mulai by anyone on its team takes it off both lists for good: its create event does not come back as new
  assert.equal((await a.act(FAJAR, c, 'start')).status, 200);
  for (const w of [EKO, FAJAR]) {
    assert.equal(await a.count(w), 0, w + ': started, not counted');
    assert.deepEqual(await a.list(w), [], w + ': started, not listed');
  }
  // a sub-task made with the task waits in its own PIC's bell
  const r = await a.req(DEWI, 'POST', '/api/cards', { title: 'Induk', owner: EKO, due: '2026-11-25', source: 'Lisan', type: 'umum',
    subtasks: [{ title: 'Anak', owner: GITA, due: '2026-11-24' }] });
  assert.equal(r.status, 201, r.text);
  const gita = await a.rings(GITA);
  assert.equal(gita.length, 1, 'Gita: the sub-task only');
  assert.deepEqual([gita[0][0], gita[0][2]], ['create', DEWI]);
  assert.equal(a.db.prepare('SELECT owner FROM cards WHERE id = ?').get(gita[0][1]).owner, GITA);
});

test('NT2 a comment rings the PIC, the team and the Pemberi, not its writer; a file or a link does not', T, async () => {
  const a = await signedIn();
  const c = await a.create(DEWI, { owner: EKO, members: [FAJAR] });
  assert.equal((await a.act(EKO, c, 'start')).status, 200); // v1.7.31: started, so only the comments ring
  await a.readAll();
  assert.equal((await a.act(EKO, c, 'comment', { text: 'Separuh sudah' })).status, 200);
  for (const [w, n] of [[DEWI, 1], [FAJAR, 1], [EKO, 0], [GITA, 0], [D1, 0]]) assert.equal(await a.count(w), n, w);
  const dewi = await a.bell(DEWI);
  assert.deepEqual(dewi.map((n) => [n.kind, n.card, n.actor, n.text]), [['comment', c, EKO, 'Separuh sudah']], 'the Pemberi, with the text');
  await a.readAll();
  assert.equal((await a.act(DEWI, c, 'comment', { text: 'Catatan Pemberi', purpose: 'lampiran' })).status, 200);
  for (const [w, n] of [[EKO, 1], [FAJAR, 1], [DEWI, 0]]) assert.equal(await a.count(w), n, 'the Pemberi\'s note: ' + w);
  await a.readAll();
  assert.equal((await a.act(EKO, c, 'link', { url: 'https://drive.example/f/1' })).status, 200);
  assert.equal((await a.upload(EKO, c, PNG)).status, 200);
  for (const w of [DEWI, FAJAR]) assert.equal(await a.count(w), 0, 'a link or a file does not ring ' + w);
  // a director who is not on the task comments: its three people ring, nobody else
  assert.equal((await a.act(D1, c, 'comment', { text: 'Dari direktur', purpose: 'lampiran' })).status, 200);
  for (const [w, n] of [[DEWI, 1], [EKO, 1], [FAJAR, 1], [D1, 0], [D2, 0], [GITA, 0]]) assert.equal(await a.count(w), n, 'a director\'s comment: ' + w);
});

test('NT3 a private task someone was taken off drops out of their bell', T, async () => {
  const a = await signedIn();
  const p = await a.create(DEWI, { owner: EKO, members: [FAJAR], private: true });
  assert.equal((await a.act(EKO, p, 'start')).status, 200); // v1.7.31: started, so only the comment rings
  await a.readAll();
  assert.equal((await a.act(EKO, p, 'comment', { text: 'Rahasia kecil' })).status, 200);
  assert.equal(await a.count(FAJAR), 1, 'control: on the team, rung');
  assert.equal((await a.act(DEWI, p, 'team', { members: [] })).status, 200);
  assert.equal(await a.count(FAJAR), 0, 'off the team: not counted');
  assert.deepEqual((await a.rings(FAJAR)).filter((n) => n[1] === p), [], 'nor listed (title and text)');
});

test('NT6 v1.7.40: an item leaves only when it is clicked; opening the bell takes nothing away; the click is checked', T, async () => {
  const a = await signedIn();
  // on comments; a task not started yet has its own rule (NT8), so the task here is started
  const c = await a.create(DEWI, { owner: EKO, members: [FAJAR] });
  assert.equal((await a.act(EKO, c, 'start')).status, 200);
  const say = async (text) => assert.equal((await a.act(DEWI, c, 'comment', { text, purpose: 'lampiran' })).status, 200);
  await say('Satu');
  await say('Dua');
  const texts = async (w) => (await a.list(w)).map((n) => n.text);
  const two = await a.list(EKO);
  assert.deepEqual(two.map((n) => n.text), ['Dua', 'Satu'], 'newest first');
  assert.deepEqual(await texts(EKO), ['Dua', 'Satu'], 'opening the list again takes nothing away');
  assert.equal(await a.count(EKO), 2);
  // a page from before v1.7.40 still sends the old mark on every open: it is gone, so it takes nothing away
  assert.equal((await a.req(EKO, 'POST', '/api/notifications/seen', { upto: two[0].id })).status, 404);
  assert.deepEqual(await texts(EKO), ['Dua', 'Satu'], 'and moved nothing');
  // the OLDER one clicked: the newer one stays (a mark up to the clicked one would take both or neither)
  const r = await a.read(EKO, two[1].id);
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.n, 1, 'the answer carries the count left');
  assert.deepEqual(await texts(EKO), ['Dua'], 'only the clicked one left');
  assert.equal((await a.read(EKO, two[1].id)).status, 200, 'a second click on it is harmless');
  for (const bad of ['x', '5', -1, 0, 1.5, null, true, [5], undefined]) assert.equal((await a.read(EKO, bad)).status, 400, 'refused: ' + JSON.stringify(bad));
  const reads = () => a.db.prepare('SELECT COUNT(*) AS n FROM notif_read').get().n;
  const before = reads();
  assert.equal((await a.read(EKO, Number.MAX_SAFE_INTEGER)).status, 200);
  assert.equal(reads(), before, 'an id no event has writes nothing');
  assert.deepEqual(await texts(EKO), ['Dua'], 'and none of them took anything away');
  await say('Tiga');
  assert.deepEqual(await texts(EKO), ['Tiga', 'Dua'], 'a later comment rings beside the unclicked one');
  assert.deepEqual(await texts(FAJAR), ['Tiga', 'Dua', 'Satu'], "Eko's click leaves Fajar's list alone");
  assert.equal((await a.req(null, 'POST', '/api/notifications/read', { id: two[0].id })).status, 401, 'a click needs a session');
  // a task not started yet keeps its own rule: a click (were one sent) does not take it away, only Mulai does
  const t = await a.create(DEWI, { owner: EKO, title: 'Belum mulai' });
  const todo = (await a.list(EKO)).find((n) => n.todo && n.card === t);
  assert.ok(todo && todo.id > 0, 'control: the task waits in the bell, with its create event id');
  assert.equal((await a.read(EKO, todo.id)).status, 200);
  assert.ok((await a.list(EKO)).some((n) => n.todo && n.card === t), 'still there after a click');
  assert.equal((await a.act(EKO, t, 'start')).status, 200);
  assert.ok(!(await a.list(EKO)).some((n) => n.card === t), 'gone after Mulai');
});

test('NT5 a NUL pasted into a comment or a title breaks neither /api/me nor the bell', T, async () => {
  const a = await signedIn();
  const c = await a.create(DEWI, { owner: EKO, title: 'Judul\u0000aneh' });
  assert.equal((await a.act(EKO, c, 'comment', { text: 'teks\u0000aneh' })).status, 200);
  assert.equal(a.db.prepare("SELECT COUNT(*) AS n FROM events WHERE kind IN ('create', 'evidence') AND strpos(detail, 'u0000') > 0").get().n, 2, 'control: both events hold \\u0000');
  for (const w of EVERYONE) { const m = await a.req(w, 'GET', '/api/me'); assert.equal(m.status, 200, w + ': ' + m.text); }
  assert.deepEqual((await a.rings(DEWI)).map((n) => n[0]), ['comment'], 'the comment rings its Pemberi');
  assert.deepEqual((await a.rings(EKO)).map((n) => n[0]), ['create'], 'the task rings its PIC');
});

test('NT4 the floor (notif_seen_id): added at the newest event, kept by a restart, a person added later starts now', T, async () => {
  const a = await signedIn();
  await a.create(DEWI, { owner: EKO });
  const c = await a.create(DEWI, { owner: EKO });
  // an older database without the column: it is added at the newest event for everyone
  assert.equal((await a.act(DEWI, c, 'comment', { text: 'Lama', purpose: 'lampiran' })).status, 200);
  assert.equal(await a.count(EKO), 3, 'control: a new comment for Eko, beside two tasks not started yet (v1.7.31)');
  const raw = rawDb(a.dataDir);
  raw.exec('ALTER TABLE people DROP COLUMN notif_seen_id');
  raw.close();
  const { createApp } = await import(pathToFileURL(path.join(APP_DIR, 'server.mjs')).href);
  const old = createApp({ dataDir: a.dataDir, seedDir: FIXTURE, quiet: true });
  await old.listen(0, '127.0.0.1'); await old.close();
  const maxEvent = () => a.db.prepare('SELECT MAX(id) AS m FROM events').get().m;
  const top = maxEvent();
  assert.deepEqual([...new Set(a.db.prepare('SELECT notif_seen_id AS s FROM people').all().map((x) => Number(x.s)))], [Number(top)], 'everyone at the newest event');
  assert.equal(await a.count(EKO), 2, 'so the bell opens on nothing old: only the two tasks not started yet');
  // a restart changes nobody's floor (since v1.7.40 nothing moves it, not even opening or clicking the bell)
  await a.bell(EKO);
  const marks = () => JSON.stringify(a.db.prepare('SELECT id, notif_seen_id FROM people ORDER BY id').all());
  const before = marks();
  assert.ok(Number(top) > 0, 'control: the floor is not 0');
  const again = createApp({ dataDir: a.dataDir, seedDir: FIXTURE, quiet: true });
  await again.listen(0, '127.0.0.1'); await again.close();
  assert.equal(marks(), before, 'a restart changes nobody\'s floor');
  assert.deepEqual([...new Set(a.db.prepare('SELECT notif_seen_id AS s FROM people').all().map((x) => Number(x.s)))], [Number(top)], 'the bell moved nobody\'s floor');
  await a.create(DEWI, { owner: FAJAR }); // a later event: Fajar's count is 1
  assert.equal(await a.count(FAJAR), 1);
  const r = await a.req(D1, 'POST', '/api/people', { name: 'Hana Kusuma', role: 'staf', username: 'hana' }); // v1.8: a new person needs a username
  assert.equal(r.status, 201, r.text);
  assert.equal(a.db.prepare('SELECT notif_seen_id FROM people WHERE id = ?').get(r.json.person.id).notif_seen_id, maxEvent() - 1, 'a new person starts at the newest event before their own');
});

test('NT7 a sub-task proposed by the parent\'s team rings the parent\'s Pemberi, not the proposer, the team or a director (v1.7.30)', T, async () => {
  const a = await signedIn();
  const parent = await a.create(DEWI, { title: 'Tutup buku', owner: EKO, members: [GITA] }); // Dewi is its Pemberi
  assert.equal((await a.act(EKO, parent, 'start')).status, 200); // v1.7.31: started, so it is in nobody's bell
  await a.readAll();
  const r = await a.req(GITA, 'POST', '/api/cards', { title: 'Rekap kas', owner: GITA, due: '2026-11-25', source: 'Lisan', parent });
  assert.equal(r.status, 201, r.text);
  const sub = r.json.card.id;
  assert.equal(a.card(sub).status, 'usul');
  for (const w of [GITA, EKO, FAJAR, D1, D2]) assert.equal(await a.count(w), 0, w + ' is not rung');
  assert.equal(await a.me(DEWI), 1, '/api/me counts it for the Pemberi');
  const items = await a.bell(DEWI);
  assert.deepEqual(items.map((n) => [n.kind, n.propose, n.card, n.actor, n.title]), [['create', true, sub, GITA, 'Rekap kas']]);
  // control: a sub-task the Pemberi adds straight away rings its PIC as before, not as a proposal
  const straight = await a.create(DEWI, { title: 'Dari Dewi', owner: FAJAR, parent });
  assert.deepEqual((await a.bell(FAJAR)).map((n) => [n.card, n.propose]), [[straight, false]]);
  // v1.7.34: a proposal stays in the Pemberi's bell until they decide, and a task proposed with no parent is listed too
  const own = await a.create(EKO, { title: 'Usulan sendiri', owner: EKO, requester: DEWI });
  assert.equal(a.card(own).status, 'usul');
  assert.deepEqual((await a.bell(DEWI)).map((n) => [n.card, n.wait, n.propose, n.actor]), [[own, 'approve', false, EKO], [sub, 'approve', true, GITA]]);
  for (const w of [GITA, EKO, D1, D2]) assert.equal(await a.count(w), 0, w + ' still not rung'); // Fajar has `straight`
  assert.equal((await a.act(DEWI, own, 'approve')).status, 200);
  assert.equal((await a.act(DEWI, sub, 'reject', { reason: 'tidak perlu' })).status, 200);
  assert.equal(await a.count(DEWI), 0, 'decided: both gone');
});

test('NT8 every task of mine not started yet stays in the bell, whoever made it, until Mulai, a cancel or a move (v1.7.31)', T, async () => {
  const a = await signedIn();
  const fromDewi = await a.create(DEWI, { owner: EKO, title: 'Dari Dewi' });
  const self = await a.create(EKO, { owner: EKO, title: 'Catatan sendiri' }); // made for oneself
  const rt = await a.req(D1, 'POST', '/api/routines', { title: 'Rutin uji', type: 'laporan', owner: EKO, schedule: { kind: 'monthly', day: 20 }, lead_days: 5, active: true });
  assert.equal(rt.status, 201, rt.text);
  assert.equal(rt.json.created, 1, 'the routine made its task');
  const routine = a.db.prepare('SELECT id FROM cards WHERE routine_key IS NOT NULL AND owner = ?').get(EKO).id;
  const later = await a.create(DEWI, { owner: FAJAR, title: 'Untuk Fajar' });
  assert.equal((await a.act(DEWI, later, 'team', { members: [EKO] })).status, 200); // put on its team afterwards
  const moved = await a.create(DEWI, { owner: EKO, title: 'Dipindah' });
  const usul = await a.create(EKO, { owner: EKO, requester: DEWI, title: 'Usulan' }); // control: waiting for approval, not yet Eko's to start
  const started = await a.create(DEWI, { owner: EKO, title: 'Sudah jalan' });
  assert.equal((await a.act(EKO, started, 'start')).status, 200); // control: running
  const todo = async (w) => (await a.list(w)).filter((n) => n.todo).map((n) => [n.card, n.actor]);
  const want = [[moved, DEWI], [later, DEWI], [routine, null], [self, EKO], [fromDewi, DEWI]];
  assert.deepEqual(await todo(EKO), want, 'newest first, each with its maker');
  assert.deepEqual((await a.list(EKO)).filter((n) => !n.todo), [], 'and nothing else (the waiting proposal and the running task are not listed)');
  assert.deepEqual([a.card(usul).status, a.card(started).status], ['usul', 'jalan'], 'control: the two left out');
  await a.bell(EKO);
  await a.bell(EKO);
  assert.equal(await a.count(EKO), 5, 'opened twice: all still there');
  // they leave one way each: cancelled, moved to someone else (now theirs), started by the PIC of a team task
  assert.equal((await a.act(D1, self, 'cancel', { reason: 'tidak perlu' })).status, 200);
  assert.equal((await a.act(D1, moved, 'owner', { owner: GITA, reason: 'pindah' })).status, 200);
  assert.equal((await a.act(FAJAR, later, 'start')).status, 200);
  assert.equal((await a.act(EKO, fromDewi, 'start')).status, 200);
  assert.deepEqual(await todo(EKO), [[routine, null]], 'only the routine task is left');
  assert.deepEqual(await todo(GITA), [[moved, DEWI]], 'the moved one waits for its new PIC');
});

// v1.7.34 (the app owner, 1 Dec 2026: "Make a notification for Pemberi Tugas, if they haven't confirm the task yet")
test('NT9 proof waiting for confirmation stays in its Pemberi\'s bell until Terima or Minta koreksi; nobody else\'s (v1.7.34)', T, async () => {
  const a = await signedIn();
  const one = await a.create(DEWI, { title: 'Pajak', owner: EKO, members: [GITA] });
  const two = await a.create(DEWI, { title: 'Nota', owner: EKO });
  const ctl = await a.create(DEWI, { title: 'Masih jalan', owner: EKO }); // control: running, no proof sent
  for (const c of [one, two, ctl]) assert.equal((await a.act(EKO, c, 'start')).status, 200);
  const submit = async (w, c, text) => {
    assert.equal((await a.act(w, c, 'comment', { text })).status, 200);
    assert.equal((await a.act(w, c, 'proof')).status, 200);
  };
  await submit(GITA, one, 'Sudah lapor');
  await submit(EKO, two, 'Nota terlampir');
  assert.deepEqual([a.card(one).status, a.card(two).status, a.card(ctl).status], ['bukti', 'bukti', 'jalan']);
  const wait = async (w) => (await a.list(w)).filter((n) => n.wait).map((n) => [n.card, n.wait, n.actor, n.title, n.text]);
  assert.deepEqual(await wait(DEWI), [[two, 'proof', EKO, 'Nota', ''], [one, 'proof', GITA, 'Pajak', '']], 'newest first, with who sent it');
  for (const w of [EKO, GITA, FAJAR, D1, D2]) assert.deepEqual(await wait(w), [], w + ': not their decision');
  const first = (await a.list(DEWI)).find((n) => n.card === two && n.wait).id;
  await a.bell(DEWI);
  await a.bell(DEWI);
  assert.equal(await a.me(DEWI), 2, 'opened twice: the comments are seen, the two waiting tasks stay and are counted');
  assert.equal((await a.act(DEWI, one, 'accept')).status, 200);
  assert.equal((await a.act(DEWI, two, 'return', { reason: 'kurang jelas' })).status, 200);
  assert.deepEqual(await wait(DEWI), [], 'decided: both gone');
  await submit(EKO, two, 'Nota baru'); // sent again after the correction: back, as of the new proof
  const back = (await a.list(DEWI)).filter((n) => n.wait);
  assert.deepEqual(back.map((n) => [n.card, n.wait, n.actor]), [[two, 'proof', EKO]]);
  assert.ok(back[0].id > first, 'it carries the newer proof');
});

test('NT10 a tag in a comment: the tagged person\'s item says so, the rest of the task get a plain one; only the task\'s people (v1.7.39)', T, async () => {
  const a = await signedIn();
  const c = await a.create(DEWI, { owner: EKO, members: [FAJAR] });
  assert.equal((await a.act(EKO, c, 'start')).status, 200);
  await a.readAll();
  const tagsOf = () => JSON.parse(a.db.prepare("SELECT detail FROM events WHERE card = ? AND kind = 'evidence' ORDER BY id DESC").get(c).detail).after.tags;
  const bellTags = async (w) => (await a.bell(w)).map((n) => [n.kind, n.card, n.actor, n.tag]);
  // the PIC tags a team member; Gita is not on the task, and the writer's own name tags nobody
  assert.equal((await a.act(EKO, c, 'comment', { text: 'Tolong cek @fajar nugroho, juga @Gita Maharani dan @Eko Saputro' })).status, 200);
  assert.deepEqual(tagsOf(), [FAJAR], 'stored: Fajar only');
  assert.deepEqual(await bellTags(FAJAR), [['comment', c, EKO, true]], 'Fajar: tagged');
  assert.deepEqual(await bellTags(DEWI), [['comment', c, EKO, false]], 'the Pemberi, not tagged: a plain comment');
  for (const w of [GITA, EKO, D1]) assert.equal(await a.count(w), 0, w + ': not on the task, or the writer');
  // the team tags the Pemberi, past the 200 characters the history keeps
  assert.equal((await a.act(FAJAR, c, 'comment', { text: 'x'.repeat(250) + ' @Dewi Kartika' })).status, 200);
  assert.deepEqual(tagsOf(), [DEWI]);
  assert.deepEqual(await bellTags(DEWI), [['comment', c, FAJAR, true]], 'the Pemberi: tagged');
  assert.deepEqual(await bellTags(EKO), [['comment', c, FAJAR, false]]);
  // the Pemberi's own note tags the PIC and the team
  assert.equal((await a.act(DEWI, c, 'comment', { text: '@Eko Saputro @Fajar Nugroho cek lampiran', purpose: 'lampiran' })).status, 200);
  assert.deepEqual(tagsOf(), [EKO, FAJAR]);
  await a.readAll();
  // no tag: no tags key; a tagged comment taken back before it is seen leaves the bell (v1.7.33)
  assert.equal((await a.act(EKO, c, 'comment', { text: 'Tanpa tanda' })).status, 200); // the email case: rules.test
  assert.equal(tagsOf(), undefined, 'nothing tagged, nothing stored');
  await a.readAll();
  assert.equal((await a.act(EKO, c, 'comment', { text: '@Fajar Nugroho batal' })).status, 200);
  assert.equal(await a.count(FAJAR), 1);
  const ev = a.db.prepare("SELECT id FROM evidence WHERE card = ? ORDER BY id DESC").get(c).id;
  assert.equal((await a.act(EKO, c, 'unsend', { evidence: ev })).status, 200);
  assert.equal(await a.count(FAJAR), 0, 'taken back: gone from the bell');
});
