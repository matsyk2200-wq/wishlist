// Наш віш-лист: автозаповнення з посилання (Cloudflare Worker).
// Вставте цей код у Cloudflare → Workers → Edit code → Deploy.
const ALLOW = 'https://matsyk2200-wq.github.io';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const num = v => { const n = parseFloat(String(v ?? '').replace(/[\s ]/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const decode = s => String(s || '').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim();
function parseProduct(html, pageUrl) {
  const meta = name => { const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${name}["'][^>]*>`, 'i'); const m = html.match(re); if (!m) return ''; const c = m[0].match(/content=["']([^"']*)["']/i); return c ? decode(c[1]) : ''; };
  let title = meta('og:title') || meta('twitter:title'), image = '', ogImg = meta('og:image') || meta('twitter:image'), price = num(meta('product:price:amount') || meta('og:price:amount') || meta('price')), cur = meta('product:price:currency') || meta('og:price:currency') || meta('priceCurrency');
  const walk = (o, f) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(i => walk(i, f)); f(o); Object.values(o).forEach(v => walk(v, f)); };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    walk(j, o => { const ty = [].concat(o['@type'] || []).join(','); if (/Product/i.test(ty)) { if (!title && o.name) title = decode(o.name); if (!image && o.image) { const im = [].concat(o.image)[0]; image = typeof im === 'string' ? im : (im && (im.url || im.contentUrl)) || ''; } }
      if (!price && (/Offer/i.test(ty) || o.price || o.lowPrice)) { const p = num(o.price || o.lowPrice); if (p > 0) { price = p; if (o.priceCurrency) cur = o.priceCurrency; } } else if (!cur && o.priceCurrency) cur = o.priceCurrency; });
  }
  if (!price) { const m = html.match(/itemprop=["']price["'][^>]*content=["']([\d.,\s]+)["']/i); if (m) price = num(m[1]); }
  if (!image) { const m = html.match(/<(?:img|meta|link)[^>]+itemprop=["']image["'][^>]*>/i); if (m) { const v = m[0].match(/(?:content|src|href)=["']([^"']+)["']/i); if (v) image = decode(v[1]); } }
  const generic = s => !s || /logo|share|sharing|default|placeholder|favicon|og[-_]?image|banner|social/i.test(s);
  if (!image && !generic(ogImg)) image = ogImg;
  if (!image) { for (const m of html.matchAll(/<img[^>]+>/gi)) { const tag = m[0], src = (tag.match(/(?:data-src|data-original|src)=["']([^"']+\.(?:jpe?g|png|webp)[^"']*)["']/i) || [])[1];
      if (src && /product|goods|gallery|catalog|item|main/i.test(tag) && !generic(src) && !/\b(?:\d{2}x\d{2}|icon|sprite)\b/i.test(src)) { image = decode(src); break; } } }
  if (!image) image = ogImg;
  if (!title) { const m = html.match(/<title[^>]*>([^<]+)<\/title>/i); if (m) title = decode(m[1]); }
  if (title) { title = title.replace(/\s+[|–—-]\s+(купити|ціна|rozetka|prom|епіцентр|epicentr)(?![\wа-яіїєґ]).*$/i, '').replace(/^Купити\s+/i, '');
    for (let i = 0; i < 2; i++) title = title.replace(/\s+[|–—-]\s+[^|–—-]*\b[\w-]+\.(com\.ua|ua|com|net|shop|store)\s*$/i, '').replace(/\s+[|–—]\s+[^|–—]{2,40}$/, '');
    title = title.replace(/\s*[,;]\s*$/, '').trim(); }
  if (image && typeof image === 'string') { try { image = new URL(image, pageUrl).href; } catch { image = ''; } } else image = '';
  if (!cur) { const m = html.match(/itemprop=["']priceCurrency["'][^>]*content=["']([A-Za-z]{3})["']/i); if (m) cur = m[1]; }
  cur = String(cur || '').trim().toUpperCase().replace('ГРН', 'UAH').replace('$', 'USD').replace('€', 'EUR');
  if (!['UAH', 'USD', 'EUR'].includes(cur)) cur = /\.ua(\/|$)/i.test(new URL(pageUrl).hostname + '/') ? 'UAH' : '';
  return { title: title ? title.slice(0, 160) : '', image, price: price > 0 && price < 1e7 ? price : 0, currency: cur };
}

const cors = { 'Access-Control-Allow-Origin': ALLOW, 'Access-Control-Allow-Methods': 'GET', 'Vary': 'Origin' };
const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' } });
const okUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) && !/^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(x.hostname) ? x.href : ''; } catch { return ''; } };
export default {
  async fetch(req) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    const u = new URL(req.url), target = okUrl(u.searchParams.get('url') || '');
    if (!target) return json({ error: 'bad url' }, 400);
    if (u.pathname === '/img') {
      const r = await fetch(target, { headers: { 'User-Agent': UA, 'Referer': new URL(target).origin } });
      const ct = r.headers.get('content-type') || '';
      if (!r.ok || !/^image\//.test(ct)) return json({ error: 'not image' }, 400);
      const buf = await r.arrayBuffer(); if (buf.byteLength > 6e6) return json({ error: 'too big' }, 400);
      return new Response(buf, { headers: { ...cors, 'Content-Type': ct, 'Cache-Control': 'public, max-age=86400' } });
    }
    try {
      const r = await fetch(target, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'uk-UA,uk;q=0.9' }, redirect: 'follow' });
      if (!r.ok) return json({ error: 'HTTP ' + r.status }, 502);
      const html = (await r.text()).slice(0, 3000000);
      return json(parseProduct(html, r.url || target));
    } catch (e) { return json({ error: String(e).slice(0, 100) }, 502); }
  }
};
