// v1.7.43/v1.7.44: Pembaruan, app-update notes, shown as ONE sticky box in Notifikasi (SPEC_updates_v1_7_43.md,
// "Revision v1.7.44"). A person with the tick (people.updater) writes; the newest note counts once in everyone else's
// bell until they have seen it. Fictional people only (test/fixture/people.json).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startApp, MSG } from './helpers.mjs';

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
  // what Notifikasi answers w: { items, update, can_post }
  a.bell = async (w) => { const r = await a.req(w, 'GET', '/api/notifications'); assert.equal(r.status, 200, r.text); return r.json; };
  a.count = async (w) => { const r = await a.req(w, 'GET', '/api/notifications/count'); assert.equal(r.status, 200, r.text); return r.json.n; };
  // what the screen does after drawing the box
  a.seen = async (w) => { const u = (await a.bell(w)).update; const r = await a.req(w, 'POST', '/api/notifications/read', { id: u.event }); assert.equal(r.status, 200, r.text); return r.json.n; };
  a.tick = async (w, on = true) => { const r = await a.req(D1, 'POST', `/api/people/${w}`, { updater: on }); assert.equal(r.status, 200, r.text); };
  return a;
}
const counts = async (a) => { const c = {}; for (const w of EVERYONE) c[w] = await a.count(w); return c; };

test('U1 only a person with the tick writes; a director without it does not; the box shows it to everyone', T, async () => {
  const a = await signedIn();
  const n = a.eventCount();
  for (const w of [DEWI, D1]) {
    const r = await a.post(w, { title: 'v9.9 Coba', body: 'Isi' });
    assert.equal(r.status, 403, r.text);
    assert.equal(r.json.error, 'forbidden');
  }
  assert.equal(a.eventCount(), n, 'a refusal writes nothing');
  assert.deepEqual([(await a.bell(DEWI)).update, (await a.bell(DEWI)).can_post], [null, false], 'no note yet, no tick');
  await a.tick(EKO);
  assert.equal((await a.bell(EKO)).can_post, true);
  const itemsBefore = (await a.bell(DEWI)).items.length;
  const r = await a.post(EKO, { title: '  v9.9 Coba  ', body: 'Baris satu\nBaris dua' });
  assert.equal(r.status, 201, r.text);
  assert.deepEqual([r.json.update.title, r.json.update.author], ['v9.9 Coba', EKO], 'trimmed, and the writer recorded');
  for (const w of [DEWI, EKO]) assert.equal((await a.bell(w)).update.body, 'Baris satu\nBaris dua', w + ' sees the box, line breaks kept');
  assert.equal((await a.bell(DEWI)).items.length, itemsBefore, 'the box is not a list item');
  // the nightly copy carries the notes (TABLES)
  fs.rmSync(path.join(a.dataDir, 'backups'), { recursive: true, force: true });
  const file = a.app.snapshot();
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).tables.app_updates.length, 1);
});

test('U2 a new note counts once for everyone except its writer', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  const before = await counts(a);
  await a.post(EKO, { title: 'v9.9 Bel', body: 'Isi' });
  const now = await counts(a);
  for (const w of EVERYONE) assert.equal(now[w], before[w] + (w === EKO ? 0 : 1), w);
});

test('U3 seeing the box takes it out of that count only; the box stays; loading the list alone marks nothing', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  await a.post(EKO, { title: 'v9.9 Lihat', body: 'Isi' });
  const before = await counts(a);
  await a.bell(GITA);
  assert.equal(await a.count(GITA), before[GITA], 'a GET alone marks nothing');
  assert.equal(await a.seen(DEWI), before[DEWI] - 1, 'the read answer has the new count');
  assert.equal(await a.count(DEWI), before[DEWI] - 1);
  assert.equal((await a.bell(DEWI)).update.title, 'v9.9 Lihat', 'the box stays after it is seen');
  assert.equal(await a.count(GITA), before[GITA], 'still counted for everyone else');
});

test('U4 someone added after a note sees the box but it does not count; the next one does', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  await a.post(EKO, { title: 'v9.9 Lama', body: 'Isi' });
  const np = await a.req(D1, 'POST', '/api/people', { name: 'Uji Orang Baru', role: 'staf', username: 'ujibaru' }); // v1.8: a new person needs a username
  assert.equal(np.status, 201, np.text);
  const who = np.json.person.id;
  a.pins.set(who, np.json.pin);
  await a.login(who);
  const c0 = await a.count(who);
  assert.equal((await a.bell(who)).update.title, 'v9.9 Lama', 'the box shows it');
  await a.post(EKO, { title: 'v9.9 Baru', body: 'Isi' });
  assert.equal(await a.count(who), c0 + 1);
  assert.equal((await a.bell(who)).update.title, 'v9.9 Baru');
});

test('U5 Ubah fixes the shown note without counting again', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  const id = (await a.post(EKO, { title: 'v9.9 Salah', body: 'Isi' })).json.update.id;
  await a.seen(DEWI);
  const before = await counts(a);
  await a.tick(FAJAR); // anyone with the tick may fix the note
  const r = await a.req(FAJAR, 'POST', `/api/updates/${id}/edit`, { title: 'v9.9 Benar', body: 'Isi baru' });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.update.edited_at, 'marked as edited');
  assert.deepEqual(await counts(a), before, 'a fix counts for nobody again');
  assert.deepEqual([(await a.bell(GITA)).update.title, (await a.bell(GITA)).update.body], ['v9.9 Benar', 'Isi baru']);
  const bad = await a.req(FAJAR, 'POST', `/api/updates/${id}/edit`, { title: '  ', body: 'x' });
  assert.equal(bad.status, 400, bad.text);
  assert.equal(bad.json.error, 'need_upd_title');
  assert.equal((await a.bell(GITA)).update.title, 'v9.9 Benar', 'a refused fix changes nothing');
  assert.equal((await a.req(DEWI, 'POST', `/api/updates/${id}/edit`, { title: 'x', body: 'y' })).status, 403);
  assert.equal((await a.req(FAJAR, 'POST', '/api/updates/999999/edit', { title: 'x', body: 'y' })).status, 404);
});

test('U6 a newer note replaces the box and counts again; only the newest ever counts; no Hapus', T, async () => {
  const a = await signedIn();
  await a.tick(EKO);
  const first = (await a.post(EKO, { title: 'v9.9 Satu', body: 'Isi' })).json.update.id;
  await a.seen(DEWI);
  const before = await counts(a); // DEWI has seen the first; GITA has not
  await a.post(EKO, { title: 'v9.9 Dua', body: 'Isi' });
  assert.equal((await a.bell(GITA)).update.title, 'v9.9 Dua', 'the box shows the newest only');
  assert.equal(await a.count(DEWI), before[DEWI] + 1, 'counts again for someone who saw the first');
  assert.equal(await a.count(GITA), before[GITA], 'someone who missed both counts one, not two');
  assert.equal((await a.req(EKO, 'POST', `/api/updates/${first}/delete`, {})).status, 404, 'there is no Hapus');
  assert.equal((await a.req(EKO, 'GET', '/api/updates')).status, 404, 'there is no Pembaruan page list');
  const log = (await a.req(D1, 'GET', '/api/admin-events?limit=50')).json.events;
  assert.equal(log.filter((e) => e.kind === 'update_add' && e.actor === EKO).length, 2, 'the change log has both');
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
  assert.equal((await a.post(EKO, { title: 'v9.9', body: 'Isi' })).status, 403, 'taken away, it stops writing');
  const np = await a.req(D1, 'POST', '/api/people', { name: 'Uji Penulis', role: 'staf', username: 'ujipenulis', updater: true }); // v1.8: a new person needs a username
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
    assert.equal(r.json.message, MSG[code].id, 'its own sentence');
  }
  assert.equal(a.eventCount(), n, 'a refusal writes nothing');
  const r = await a.post(EKO, { title: 'J'.repeat(250), body: 'I'.repeat(6000) });
  assert.equal(r.status, 201, r.text);
  assert.deepEqual([r.json.update.title.length, r.json.update.body.length], [200, 5000]);
});
