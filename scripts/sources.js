/* Parsers for the pages the calendar data comes from. Pure functions: text in, plain objects out. */
'use strict';

const HIJRI = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
const DAY = 86400000;
const fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });

const latin = s => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const strip = s => latin(s.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' '))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

/** Umm al-Qura date of an ISO day, as [year, month, day]. */
function hijri(iso) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(iso + 'T12:00:00Z')).map(x => [x.type, parseInt(x.value, 10)]));
  return [p.year, p.month, p.day];
}

/** Ministry of Education calendar page -> [{date, title}], oldest first. Throws if the page no longer looks right. */
function parseMoe(html) {
  const re = /data-calendar-milestone\s+data-date="(\d{4}-\d\d-\d\d)"[\s\S]*?data-calendar-hijri[^>]*>([^<]*)<[\s\S]*?data-calendar-title[^>]*>([^<]*)</g;
  const rows = [];
  for (const m of html.matchAll(re)) {
    const h = /^(\d{1,2}) (.+) (14\d\d)هـ$/.exec(strip(m[2]));
    const got = h && [+h[3], HIJRI.indexOf(h[2]) + 1, +h[1]];
    if (!got || String(got) !== String(hijri(m[1]))) throw new Error(`MOE: Hijri and Gregorian dates disagree on ${m[1]} (${strip(m[2])})`);
    rows.push({ date: m[1], title: strip(m[3]) });
  }
  if (rows.length < 50) throw new Error(`MOE: only ${rows.length} dates found, the page layout probably changed`);
  return rows.sort((a, b) => a.date < b.date ? -1 : 1);
}

/** AlAdhan hToGCalendar response -> ISO date of the first day of that Hijri month. */
function parseAladhanStart(json) {
  const first = json && json.data && json.data[0];
  if (!first || +first.hijri.day !== 1) throw new Error('AlAdhan: unexpected response');
  return first.gregorian.date.split('-').reverse().join('-');
}

/** Human Resources ministry RSS -> items that announce a public holiday: [{title, url, dates}]. */
function parseHrsd(xml) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => m[1]);
  if (!items.length) throw new Error('HRSD: no news items found, the feed probably changed');
  const out = [];
  for (const it of items) {
    const rawTitle = (/<title>([\s\S]*?)<\/title>/.exec(it) || [])[1] || '';
    const title = strip(rawTitle);
    if (!/(إجازة|اجازة|عطلة)/.test(title) || !/(عيد|الأضحى|الفطر|اليوم الوطني|التأسيس)/.test(title)) continue;
    const link = (/href="(https:\/\/www\.hrsd\.gov\.sa\/[^"]+)"/.exec(rawTitle) || [])[1] || 'https://www.hrsd.gov.sa/media-center/news';
    const body = strip(strip((/<description>([\s\S]*?)<\/description>/.exec(it) || [])[1] || '').replace(/&#0?39;/g, "'"));
    const months = HIJRI.concat('ربيع الثاني', 'جمادى الثانية', 'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر').join('|');
    const dates = [...new Set([...(title + ' ' + body).matchAll(new RegExp(`\\d{1,2} (?:من )?(?:شهر )?(?:${months})(?: \\d{4})?`, 'g'))].map(x => x[0]))];
    out.push({ title, url: link, dates });
  }
  return out;
}

const GREG = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const iso = (d, name, y) => `${y}-${String(GREG.indexOf(name) + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const tableRows = html => [...html.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(m => strip(m[0]));

/** Ajel school-holidays table -> {startIso: endIso}. Rows without a full from-to range are skipped. */
function parseAjelHolidays(html) {
  const mon = `(${GREG.join('|')})`, out = {};
  const re = new RegExp(`(\\d{1,2})(?: ${mon})?(?: (20\\d\\d))? [–-] (?:[^\\d ]+ )?(\\d{1,2}) ${mon} (20\\d\\d)`);
  for (const row of tableRows(html)) {
    const m = re.exec(row);
    if (!m) continue;
    const start = iso(m[1], m[2] || m[5], m[3] || m[6]), end = iso(m[4], m[5], m[6]);
    if (end >= start) out[start] = end;
  }
  if (!Object.keys(out).length) throw new Error('Ajel: no holiday ranges found, the page layout probably changed');
  return out;
}

/** Ajel payday table -> [iso]. */
function parseAjelSalaries(html) {
  const re = new RegExp(`(\\d{1,2}) (${GREG.join('|')}) (20\\d\\d)`);
  const out = tableRows(html).map(r => re.exec(r)).filter(Boolean).map(m => iso(m[1], m[2], m[3]));
  if (out.length < 6) throw new Error('Ajel: payday table not found, the page layout probably changed');
  return out;
}

module.exports = { parseAjelHolidays, parseAjelSalaries, HIJRI, latin, strip, addDays, daysBetween, hijri, parseMoe, parseAladhanStart, parseHrsd };
