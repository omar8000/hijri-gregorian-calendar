/* Tests for the data updater. Run: node tests/update-data.test.js (no network) */
'use strict';
const S = require('../scripts/sources.js'), M = require('../scripts/merge.js');
const DATA = require('../data.js'), E = require('../engine.js');
let pass = 0, fail = 0;
function eq(actual, expected, msg) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) pass++; else { fail++; console.log('FAIL: ' + msg + '\n   expected ' + e + '\n   actual   ' + a); }
}
function throws(fn, re, msg) { try { fn(); } catch (e) { return eq(re.test(e.message), true, msg + ': ' + e.message); } eq('no error', 'an error', msg); }

const URLS = { moe: 'moe', ends: 'ends' }, TODAY = '2026-12-23';
const row = (date, title) => ({ date, title });
// What the ministry page lists for 1448, as read on 2026-12-23.
const MOE = [
  row('2026-08-23', 'بداية العام الدراسي 1448 - 1449 هـ'), row('2026-09-23', 'إجازة اليوم الوطني'), row('2026-11-20', 'إجازة الخريف'),
  row('2027-01-08', 'إجازة منتصف العام الدراسي'), row('2027-02-19', 'إجازة يوم التأسيس'), row('2027-02-26', 'إجازة عيد الفطر'),
  row('2027-05-07', 'إجازة عيد الأضحى'), row('2027-06-24', 'بداية إجازة نهاية العام الدراسي - نهاية دوام يوم الخميس'),
  row('2027-08-22', 'بداية العام الدراسي 1449/1450 هـ')];
const swap = (date, to) => MOE.map(r => r.date === date ? row(to, r.title) : r);
const merge = (rows, ends) => M.mergeSchool(rows, DATA.schoolCalendars, ends || {}, TODAY, URLS);

/* ---- parsers ---- */
const li = (d, h, t) => `<li data-calendar-milestone data-date="${d}" class="x"><time data-calendar-hijri class="y" datetime="${d}">${h}</time> <span data-calendar-title class="z">${t}</span></li>`;
const page = Array.from({ length: 60 }, () => li('2027-01-08', '30 رجب 1448هـ', 'إجازة منتصف العام الدراسي')).join('');
eq(S.parseMoe(page)[0], { date: '2027-01-08', title: 'إجازة منتصف العام الدراسي' }, 'MOE row');
throws(() => S.parseMoe('<html>maintenance</html>'), /only 0 dates/, 'MOE page without dates is refused');
throws(() => S.parseMoe(page + li('2027-01-09', '30 رجب 1448هـ', 'x')), /disagree/, 'MOE Hijri/Gregorian mismatch is refused');
const tr = s => `<tr><td>${s}</td></tr>`;
eq(S.parseAjelHolidays(tr('إجازة عيد الفطر</td><td>19 رمضان – 5 شوال 1448هـ</td><td>الجمعة 26 فبراير – السبت 13 مارس 2027</td><td>16 يومًا') + tr('الجمعة 8 – السبت 16 يناير 2027')
  + tr('الجمعة 25 ديسمبر 2026 – السبت 2 يناير 2027')), { '2027-02-26': '2027-03-13', '2027-01-08': '2027-01-16', '2026-12-25': '2027-01-02' }, 'Ajel ranges');
throws(() => S.parseAjelHolidays('<p>x</p>'), /layout/, 'Ajel page without a table is refused');
eq(S.parseAladhanStart({ data: [{ hijri: { day: '1' }, gregorian: { date: '08-02-2027' } }] }), '2027-02-08', 'AlAdhan month start');
const item = (t, d) => `<item><title><a href="https://www.hrsd.gov.sa/media-center/news/x" hreflang="ar">${t}</a></title><description>&lt;p&gt;${d}&lt;/p&gt;</description></item>`;
eq(S.parseHrsd(item('الوزارة تفتتح معرضًا', '3 مارس 2027') + item('الموارد البشرية تعلن إجازة عيد الفطر للقطاع الخاص', 'تبدأ بنهاية دوام 29 رمضان 1448 الموافق 8 مارس 2027')),
  [{ title: 'الموارد البشرية تعلن إجازة عيد الفطر للقطاع الخاص', url: 'https://www.hrsd.gov.sa/media-center/news/x', dates: ['29 رمضان 1448', '8 مارس 2027'] }], 'HRSD holiday announcement');

/* ---- school calendar ---- */
eq(merge(MOE), { calendars: {}, changes: [], questions: [] }, 'nothing to do when the ministry agrees with the calendar');
let r = merge(swap('2027-05-07', '2027-05-06'), { '2027-05-06': '2027-05-22' });
eq(r.calendars['1448'].holidays.filter(h => /الأضحى/.test(h.ar)).map(h => [h.start, h.end]), [['2027-05-06', '2027-05-22']], 'moved holiday is replaced, not duplicated');
eq([r.changes.length, r.questions.length], [1, 0], 'moved holiday reported once');
r = merge(swap('2027-05-07', '2027-05-06'));
eq([Object.keys(r.calendars), r.changes.length, r.questions.length], [[], 0, 1], 'moved holiday with unknown end is asked about, not guessed');
r = merge(swap('2027-01-08', '2027-01-01'), { '2027-01-01': '2027-01-09' });
eq(r.calendars['1448'].terms.map(t => [t.start, t.end]), [['2026-08-23', '2026-12-31'], ['2027-01-10', '2027-06-24']], 'semesters follow the mid-year break');
eq(merge(swap('2026-11-20', '2026-11-13')).changes, [], 'past dates are left alone');
eq(merge(MOE.filter(x => x.date !== '2027-05-07')).questions.length, 1, 'holiday dropped by the ministry is asked about, not removed');
r = merge(MOE.concat(row('2027-11-19', 'إجازة الخريف')), { '2027-11-19': '2027-11-27' });
eq(r.calendars['1449'].holidays.map(h => [h.start, h.end, h.kind]), [['2027-11-19', '2027-11-27', 'school']], 'first holiday of a new year is added');
eq(DATA.schoolCalendars['1449'].holidays, [], 'built-in data is not modified');

/* ---- sighting and salaries ---- */
eq(M.mergeSighting({ '1448-9': '2027-02-08' }, {}), { offsets: {}, changes: [] }, 'sighting equal to Umm al-Qura');
eq(M.mergeSighting({ '1448-9': '2027-02-09' }, {}).offsets, { '1448-9': 1 }, 'month announced one day later');
eq(M.mergeSighting({ '1448-9': '2027-02-08' }, { '1448-9': 1 }).offsets, {}, 'correction taken back');
throws(() => M.mergeSighting({ '1448-9': '2027-02-20' }, {}), /more than 2 days/, 'impossible month start is refused');
eq(M.mergeSalary(['2026-11-20', '2027-03-04'], { '2026-11': '2026-11-26', '2027-03': '2027-03-28' }, {}, TODAY).overrides, {}, 'past or far-off payday is not applied');
eq(M.mergeSalary(['2027-05-20'], { '2027-05': '2027-05-27' }, {}, TODAY).overrides, { '2027-05': '2027-05-20' }, 'moved payday');
const may = E.buildYear(2026, { mode: 'gregorian', data: DATA }).months[4].days.filter(d => d.tags.includes('salary')).map(d => d.iso);
eq(may, ['2026-05-24'], 'May 2026 payday override from data.js is shown');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
