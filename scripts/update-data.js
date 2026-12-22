/* Reads the official sources and rewrites live-data.json when something changed.
 *
 *   node scripts/update-data.js [output-dir]
 *
 * output-dir (default: .auto) receives report.md (what changed) and notices.json (things a person must read).
 * live-data.json holds only what differs from data.js. Exit code 1 = at least one source failed; the data from
 * that source is then left as it was, and the other sources are still processed. */
'use strict';
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const S = require('./sources.js'), M = require('./merge.js');
const DATA = require('../data.js'), Engine = require('../engine.js');

const URLS = {
  moe: 'https://www.moe.gov.sa/ar/education/academic-calendar',
  ends: 'https://ajel.sa/guide/school-calendar/holidays',
  salary: 'https://ajel.sa/guide/salaries/payment-date',
  hrsd: 'https://www.hrsd.gov.sa/rss.xml',
  sighting: (m, y) => `https://api.aladhan.com/v1/hToGCalendar/${m}/${y}?calendarMethod=HJCoSA`
};
const SIGHTED_MONTHS = [1, 9, 10, 12]; // the months the court announces

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; hijri-calendar-data-check)' }, signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.text();
    } catch (e) {
      if (attempt === 3) throw new Error(`${new URL(url).host}: ${e.message}`);
      await new Promise(ok => setTimeout(ok, attempt * 5000));
    }
  }
}

function computedPaydays(live, offsets, today) {
  const data = Object.assign({}, DATA, { schoolCalendars: Object.assign({}, DATA.schoolCalendars, live.schoolCalendars), salaryOverrides: {} });
  const out = {}, y0 = +today.slice(0, 4);
  for (const y of [y0, y0 + 1]) for (const mo of Engine.buildYear(y, { mode: 'gregorian', data, monthOffsets: offsets }).months)
    for (const d of mo.days) if (d.tags.includes('salary')) out[`${y}-${String(mo.index).padStart(2, '0')}`] = d.iso;
  return out;
}

async function main() {
  const outDir = path.resolve(process.argv[2] || path.join(root, '.auto')), file = path.join(root, 'live-data.json');
  const today = new Date(Date.now() + 3 * 3600000).toISOString().slice(0, 10); // Riyadh date
  const live = Object.assign({ updated: DATA.updated, schoolCalendars: {}, salaryOverrides: {}, monthOffsets: {} },
    fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});
  const before = JSON.stringify(live), changes = [], notices = [], failures = [];
  const step = async (name, fn) => { try { await fn(); console.log('ok   ' + name); } catch (e) { failures.push(`${name}: ${e.message}`); console.log('FAIL ' + name + ': ' + e.message); } };

  await step('school', async () => {
    const rows = S.parseMoe(await get(URLS.moe));
    let ends = {};
    await step('school end dates', async () => { ends = S.parseAjelHolidays(await get(URLS.ends)); });
    const r = M.mergeSchool(rows, Object.assign({}, DATA.schoolCalendars, live.schoolCalendars), ends, today, URLS);
    Object.assign(live.schoolCalendars, r.calendars);
    changes.push(...r.changes);
    r.questions.forEach(q => notices.push({ title: 'إجازة مدارس تحتاج مراجعة: ' + q.split(':')[0], body: q + '\n\n' + URLS.moe }));
  });

  await step('sighting', async () => {
    const hy = S.hijri(today)[0], starts = {};
    for (const m of SIGHTED_MONTHS) starts[`${hy}-${m}`] = S.parseAladhanStart(JSON.parse(await get(URLS.sighting(m, hy))));
    const r = M.mergeSighting(starts, live.monthOffsets);
    live.monthOffsets = r.offsets;
    changes.push(...r.changes);
  });

  await step('salary', async () => {
    const known = Object.fromEntries(Object.entries((DATA.salary && DATA.salary.overrides) || {}).map(([k, v]) => [k, v.date || v]));
    const computed = Object.assign(computedPaydays(live, live.monthOffsets, today), known, live.salaryOverrides);
    const r = M.mergeSalary(S.parseAjelSalaries(await get(URLS.salary)), computed, live.salaryOverrides, today);
    live.salaryOverrides = r.overrides;
    changes.push(...r.changes);
    r.questions.forEach(q => notices.push({ title: 'راتب يحتاج مراجعة: ' + q.split(':')[0], body: q + '\n\n' + URLS.salary }));
  });

  await step('holiday announcements', async () => {
    for (const a of S.parseHrsd(await get(URLS.hrsd)))
      notices.push({ title: 'إعلان إجازة: ' + a.title, body: `${a.url}\n\nالتواريخ المذكورة في الخبر:\n${a.dates.map(d => '- ' + d).join('\n') || '- ما لقيت تاريخ واضح، راجع الخبر.'}` });
  });

  if (JSON.stringify(live) !== before) live.updated = today;
  if (!fs.existsSync(file) || JSON.stringify(live) !== before) fs.writeFileSync(file, JSON.stringify(live, null, 2) + '\n');
  fs.mkdirSync(outDir, { recursive: true });
  const src = `المصادر: [وزارة التعليم](${URLS.moe})، [عاجل: نهاية الإجازات](${URLS.ends})، [عاجل: الرواتب](${URLS.salary})، [AlAdhan: الرؤية](https://aladhan.com/islamic-calendar-api)`;
  fs.writeFileSync(path.join(outDir, 'report.md'), `راجع التواريخ، وإذا كانت صحيحة ادمج الطلب (Merge) وتنزل في التقويم.\n\n${changes.map(c => '- ' + c).join('\n')}\n\n${src}\n`);
  // "@" would notify unrelated GitHub users if a source ever contains one.
  fs.writeFileSync(path.join(outDir, 'notices.json'), JSON.stringify(notices, null, 2).replace(/@/g, '(at)'));
  console.log(`changes: ${changes.length}, notices: ${notices.length}, failures: ${failures.length}`);
  changes.concat(notices.map(n => n.title)).forEach(x => console.log(' - ' + x));
  if (failures.length) process.exitCode = 1;
}
main();
