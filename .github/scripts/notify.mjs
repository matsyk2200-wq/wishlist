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
      const undone = ((cfg.plans && cfg.plans[to] && cfg.plans[to][e.id]) || []).filter(i => !i.done).map(i => i.t);
      if (d === 3 && undone.length) msgs.push({ to, tag: e.id + '-3', title: '📝 За 3 дні: ' + evName(e), body: 'Ще не зроблено: ' + undone.slice(0, 4).join(', ') + (undone.length > 4 ? ` і ще ${undone.length - 4}` : '') });
      if (d === 1) msgs.push({ to, tag: e.id + '-1', title: '⏰ Завтра: ' + evName(e), body: undone.length ? 'У плані не відмічено: ' + undone.slice(0, 3).join(', ') : giver ? (gifts.some(x => x.gs === 'wrapped') ? 'Подарунок запаковано ✓' : 'Перевір, чи все готово') : 'Гарного свята завтра!' });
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
// натяки 😉 (лише на власні звичайні бажання)
if (last) for (const x of wishes) {
  if (x.idea || x.got || !['a', 'b'].includes(x.who) || !(Number(x.hintAt || 0) > last && Number(x.hintAt) <= now)) continue;
  msgs.push({ to: other(x.who), tag: 'hint-' + x.id, title: `${nm(x.who)} дуже ${fem(x.who) ? 'хоче' : 'хоче'} 😉`, body: x.title });
}
st.last = now;

// --- стеження за ціною (кожне посилання не частіше ніж раз на 6 год, до 15 за запуск)
const { readProduct } = await import('./price.mjs');
const num = v => parseFloat(String(v ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.')) || 0;
const due = wishes.filter(x => !x.got && num(x.price) > 0 && /^https?:\/\//i.test(String(x.url || '').trim()) && (!x.pchk || now - Number(x.pchk) > 6 * 3600e3)).slice(0, 15);
for (const x of due) {
  let info = null; try { info = await readProduct(String(x.url).trim()); } catch (e) { console.log('Ціна: не вдалося', x.url, String(e).slice(0, 80)); }
  const fields = { pchk: { integerValue: String(now) } }; const mask = ['pchk'];
  if (info && info.price > 0 && (!info.currency || info.currency === (x.cur || 'UAH'))) {
    fields.lastPrice = { doubleValue: info.price }; mask.push('lastPrice');
    const base = num(x.pdrop) || num(x.price);
    if (info.price <= base * 0.97 && base - info.price >= (x.cur && x.cur !== 'UAH' ? 2 : 50)) {
      fields.pdrop = { doubleValue: info.price }; mask.push('pdrop');
      const sym = v => { const s = Math.round(v).toLocaleString('uk-UA'); return x.cur === 'USD' ? '$' + s : x.cur === 'EUR' ? '€' + s : s + ' ₴'; }, diff = sym(base - info.price), np = sym(info.price);
      const tos = x.idea ? [x.by] : x.who === 'both' ? ['a', 'b'] : [x.who, other(x.who)];
      for (const to of tos) msgs.push({ to, tag: 'price-' + x.id, title: '💸 Подешевшало на ' + diff, body: (x.idea || x.who === 'both' || x.who === to ? x.title : `${nm(x.who)}: ${x.title}`) + ' — тепер ' + np });
    }
  }
  await fetch(BASE + '/wishes/' + x.id + '?' + mask.map(m => 'updateMask.fieldPaths=' + m).join('&'), { method: 'PATCH', headers: H, body: JSON.stringify({ fields }) });
}

let sent = 0, gone = 0;
for (const m of msgs) {
  for (const s of subs.filter(s => s.who === m.to && s.sub && s.sub.endpoint)) {
    try { await webpush.sendNotification(s.sub, JSON.stringify({ title: m.title, body: m.body, tag: m.tag, url: APP_URL })); sent++; }
    catch (err) { if (err.statusCode === 404 || err.statusCode === 410) { await fetch(BASE + '/subs/' + s.id, { method: 'DELETE', headers: H }); gone++; } else console.log('Помилка надсилання', err.statusCode, err.body); }
  }
}
await fetch(BASE + '/meta/push', { method: 'PATCH', headers: H, body: JSON.stringify({ fields: { last: { integerValue: String(st.last) }, evDay: { stringValue: st.evDay || '' } } }) });
console.log(`Київ ${today} ${hour}:00 · повідомлень ${msgs.length}, надіслано ${sent}, прострочених підписок ${gone}`);
