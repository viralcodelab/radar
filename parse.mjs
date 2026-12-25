import { createHash } from 'node:crypto';
function decode(s) {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;|&#39;|&#039;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : '')
    .replace(/[ \t]+/g, ' ').trim();
}
export function parsePreview(html, username) {
  const result = [];
  for (const part of html.split('data-post="').slice(1)) {
    const id = part.match(/^([^"]+)"/)?.[1];
    if (!id || id.split('/')[0].toLowerCase() !== username.toLowerCase()) continue;
    const date = part.match(/<time datetime="([^"]+)"/)?.[1];
    const body = part.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/)?.[1];
    if (!date || !body || !Number.isFinite(Date.parse(date))) continue;
    const text = decode(body);
    if (!text) continue;
    const links = [...body.matchAll(/href="([^"]+)"/g)].map(m => decode(m[1]));
    result.push({ id, username, date, text, links, url: 'https://t.me/' + id });
  }
  return result;
}
export function fresh(date, minutes, now = Date.now()) {
  const age = now - Date.parse(date);
  return Number.isFinite(age) && age >= -60000 && age <= minutes * 60000;
}
export function fingerprint(text) {
  return createHash('sha256').update(text.toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()).digest('hex');
}
export function candidate(text) {
  return /сайт|лендинг|веб.?прилож|приложен|бот\b|бота\b|ботов|mini.?app|мини.?апп|telegram|телеграм|wordpress|tilda|тильд|разработ|верст|вёрст|crm|интеграц|web.?dev|website|app\b|developer|automation/i.test(text);
}
