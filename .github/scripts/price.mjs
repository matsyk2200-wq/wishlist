// Читання назви, фото й ціни зі сторінки товару (Rozetka, Prom, Epicentr, будь-який сайт з розміткою Product)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const num = v => { const n = parseFloat(String(v ?? '').replace(/[\s ]/g, '').replace(',', '.')); return isFinite(n) ? n : 0; };
const decode = s => String(s || '').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).trim();
export function parseProduct(html, pageUrl) {
  const meta = name => { const re = new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${name}["'][^>]*>`, 'i'); const m = html.match(re); if (!m) return ''; const c = m[0].match(/content=["']([^"']*)["']/i); return c ? decode(c[1]) : ''; };
  let title = meta('og:title') || meta('twitter:title'), image = meta('og:image') || meta('twitter:image'), price = num(meta('product:price:amount') || meta('og:price:amount') || meta('price'));
  const walk = (o, f) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) return o.forEach(i => walk(i, f)); f(o); Object.values(o).forEach(v => walk(v, f)); };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let j; try { j = JSON.parse(m[1].trim()); } catch { continue; }
    walk(j, o => { const ty = [].concat(o['@type'] || []).join(','); if (/Product/i.test(ty)) { if (!title && o.name) title = decode(o.name); if (!image && o.image) image = [].concat(o.image)[0]?.url || [].concat(o.image)[0]; }
      if (!price && (/Offer/i.test(ty) || o.price || o.lowPrice)) { const p = num(o.price || o.lowPrice); if (p > 0) price = p; } });
  }
  if (!price) { const m = html.match(/itemprop=["']price["'][^>]*content=["']([\d.,\s]+)["']/i); if (m) price = num(m[1]); }
  if (!title) { const m = html.match(/<title[^>]*>([^<]+)<\/title>/i); if (m) title = decode(m[1]); }
  if (title) { title = title.replace(/\s+[|–—-]\s+(купити|ціна|rozetka|prom|епіцентр|epicentr)(?![\wа-яіїєґ]).*$/i, '').replace(/^Купити\s+/i, '');
    for (let i = 0; i < 2; i++) title = title.replace(/\s+[|–—-]\s+[^|–—-]*\b[\w-]+\.(com\.ua|ua|com|net|shop|store)\s*$/i, '').replace(/\s+[|–—]\s+[^|–—]{2,40}$/, '');
    title = title.replace(/\s*[,;]\s*$/, '').trim(); }
  if (image && typeof image === 'string') { try { image = new URL(image, pageUrl).href; } catch { image = ''; } } else image = '';
  return { title: title ? title.slice(0, 160) : '', image, price: price > 0 && price < 1e7 ? price : 0 };
}
export async function readProduct(url) {
  const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'uk-UA,uk;q=0.9' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const html = (await r.text()).slice(0, 3_000_000);
  return parseProduct(html, r.url || url);
}
