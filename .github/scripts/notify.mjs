// Наш віш-лист: щогодинна перевірка і пуш-сповіщення.
// Події нагадуються раз на день о 9:00 за Києвом, нові бажання щогодини.
import webpush from 'web-push';

const API_KEY = 'AIzaSyCKrGLcwV9lethjy5r95qAIPS2uw5HZHdg';
const PROJECT = 'wishlist-928f3';
const CODE = (process.env.LIST_CODE || '').trim();
const PRIV = (process.env.VAPID_PRIVATE || '').trim();
const APP_URL = 'https://matsyk2200-wq.github.io/wishlist/';
if (!/^[A-Za-z0-9]{24,64}$/.test(CODE) || !PRIV) { console.log('Немає LIST_CODE або VAPID_PRIVATE у секретах репозиторію'); process.exit(0); }

const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/lists/${CODE}`;
const signIn = async () => {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Referer: APP_URL }, body: JSON.stringify({ returnSecureToken: true }) });
  const j = await r.json(); if (!j.idToken) throw new Error('Вхід не вдався: ' + JSON.stringify(j)); return j.idToken;
};
const dec = v => v == null ? null : 'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue
  : 'booleanValue' in v ? v.booleanValue : 'nullValue' in v ? null : 'mapValue' in v ? decF(v.mapValue.fields || {}) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : null;
const decF = f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, dec(v)]));

const tok = await signIn();
const H = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
const get = async p => { const r = await fetch(BASE + p, { headers: H }); if (r.status === 404) return null; if (!r.ok) throw new Error(p + ' ' + r.status + ' ' + await r.text()); return r.json(); };
const list = async c => { let out = [], pt = ''; do { const j = await get(`/${c}?pageSize=300${pt ? '&pageToken=' + pt : ''}`); (j?.documents || []).forEach(d => out.push({ id: d.name.split('/').pop(), ...decF(d.fields || {}) })); pt = j?.nextPageToken || ''; } while (pt); return out; };

const cfgDoc = await get('/meta/cfg'); const cfg = cfgDoc ? decF(cfgDoc.fields || {}) : {};
if (!cfg.vapid) { console.log('Ключі ще не створено в застосунку (Профіль → Налаштування надсилання)'); process.exit(0); }
webpush.setVapidDetails('mailto:matsyk2200@users.noreply.github.com', cfg.vapid, PRIV);
const stDoc = await get('/meta/push'); const st = stDoc ? decF(stDoc.fields || {}) : {};
const subs = await list('subs');
if (!subs.length) { console.log('Немає підписок'); process.exit(0); }
const wishes = await list('wishes');
const nm = w => w === 'both' ? 'Разом' : (cfg[w] || (w === 'a' ? 'Влад' : 'Кохана'));
const other = w => w === 'a' ? 'b' : 'a';
const fem = w => w === 'b';

// сьогодні за Києвом
const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date()).map(p => [p.type, p.value]));
const today = `${parts.year}-${parts.month}-${parts.day}`, hour = Number(parts.hour) % 24;
const tD = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day));
const days = d => Math.round((d - tD) / 864e5);
const nextOcc = e => { const [y, m, d] = String(e.d).split('-').map(Number); if (!y) return null; if (!e.rep) return new Date(Date.UTC(y, m - 1, d)); let n = new Date(Date.UTC(tD.getUTCFullYear(), m - 1, d)); if (n < tD) n = new Date(Date.UTC(tD.getUTCFullYear() + 1, m - 1, d)); return n; };
const sameOcc = (x, e) => x.occ && String(x.occ).trim().toLowerCase() === String(e.t).trim().toLowerCase();
const evName = e => e.t + (e.who && e.who !== 'both' ? ' · ' + nm(e.who) : '');

const msgs = []; // {to:'a'|'b', title, body, tag}
const force = process.env.FORCE_EVENTS === '1';
if (process.env.TEST_PUSH === '1') for (const to of ['a', 'b']) msgs.push({ to, tag: 'test', title: '🎁 Наш віш-лист', body: `Привіт, ${nm(to)}! Пуш-сповіщення працюють ✓` });
if ((hour === 9 && st.evDay !== today) || force) {
  for (const e of (cfg.ev || [])) {
    const n = nextOcc(e); if (!n) continue; const d = days(n);
    for (const to of ['a', 'b']) {
      const giver = e.who === 'both' || e.who !== to;
      const gifts = wishes.filter(x => !x.got && sameOcc(x, e) && x.res === to && (x.who === other(to) || (x.idea && x.by === to)));
      if (d === 14 && giver) msgs.push({ to, tag: e.id + '-14', title: '🎁 Через 2 тижні: ' + evName(e), body: gifts.length ? 'Подарунок уже обрано ✓ Перевір, чи встигаєш купити й запакувати' : 'Час підготувати подарунок. Зазирни в список бажань' });
      if (d === 7 && giver && !gifts.length) msgs.push({ to, tag: e.id + '-7', title: '⏳ Тиждень до: ' + evName(e), body: 'А подарунок ще не обрано' });
      if (d === 7 && giver && gifts.length && gifts.some(x => !['bought', 'wrapped'].includes(x.gs))) msgs.push({ to, tag: e.id + '-7', title: '⏳ Тиждень до: ' + evName(e), body: 'Подарунок обрано, але ще не куплено' });
      if (d === 1) msgs.push({ to, tag: e.id + '-1', title: '⏰ Завтра: ' + evName(e), body: giver ? (gifts.some(x => x.gs === 'wrapped') ? 'Подарунок запаковано ✓' : 'Перевір, чи все готово') : 'Гарного свята завтра!' });
      if (d === 0) msgs.push({ to, tag: e.id + '-0', title: '🎉 Сьогодні: ' + evName(e), body: giver ? 'Не забудь подарунок!' : 'Зі святом!' });
    }
  }
  st.evDay = today;
}
// нові бажання від партнера (без таємних ідей і без спогадів)
const last = Number(st.last || 0), now = Date.now();
if (last) {
  for (const to of ['a', 'b']) {
    const from = other(to);
    const fresh = wishes.filter(x => !x.idea && !x.mem && !x.got && (x.who === from || x.who === 'both') && Number(x.at || 0) > last && Number(x.at || 0) <= now);
    const byFrom = fresh.filter(x => x.who === from), both = fresh.filter(x => x.who === 'both');
    if (byFrom.length) msgs.push({ to, tag: 'new-' + from, title: `${nm(from)} ${fem(from) ? 'додала' : 'додав'} ${byFrom.length === 1 ? 'нове бажання' : byFrom.length + ' нових бажання'}`, body: byFrom.slice(0, 3).map(x => x.title).join(', ') });
    // спільні мрії не мають автора, тож не сповіщаємо, щоб не дублювати тому, хто додав
  }
}
st.last = now;

let sent = 0, gone = 0;
for (const m of msgs) {
  for (const s of subs.filter(s => s.who === m.to && s.sub && s.sub.endpoint)) {
    try { await webpush.sendNotification(s.sub, JSON.stringify({ title: m.title, body: m.body, tag: m.tag, url: APP_URL })); sent++; }
    catch (err) { if (err.statusCode === 404 || err.statusCode === 410) { await fetch(BASE + '/subs/' + s.id, { method: 'DELETE', headers: H }); gone++; } else console.log('Помилка надсилання', err.statusCode, err.body); }
  }
}
await fetch(BASE + '/meta/push', { method: 'PATCH', headers: H, body: JSON.stringify({ fields: { last: { integerValue: String(st.last) }, evDay: { stringValue: st.evDay || '' } } }) });
console.log(`Київ ${today} ${hour}:00 · повідомлень ${msgs.length}, надіслано ${sent}, прострочених підписок ${gone}`);
