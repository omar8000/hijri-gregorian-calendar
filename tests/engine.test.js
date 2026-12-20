/* Engine tests — values read off the reference PDF (Hijri 1447 / 2025-2026).
 * Run: node tests/engine.test.js */
'use strict';
var path = require('path');
var E = require(path.join(__dirname, '..', 'engine.js'));

var pass = 0, fail = 0;
function eq(actual, expected, msg) {
  var a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) pass++;
  else { fail++; console.log('FAIL: ' + msg + '\n   expected ' + e + '\n   actual   ' + a); }
}
function ok(cond, msg) { eq(!!cond, true, msg); }

ok(E.usingUmmAlQura, 'runtime supports Intl islamic-umalqura');

/* ---- Month starts / weekdays / lengths (all 12 rows of the PDF) ---- */
var Y = E.buildYear(1447, { data: undefined, today: '2000-01-01' });
var expected = [ // [start iso, weekday 0=Sun, length]
  ['2025-06-26', 4, 30], ['2025-07-26', 6, 29], ['2025-08-24', 0, 30], ['2025-09-23', 2, 30],
  ['2025-10-23', 4, 30], ['2025-11-22', 6, 29], ['2025-12-21', 0, 30], ['2026-01-20', 2, 29],
  ['2026-02-18', 3, 30], ['2026-03-20', 5, 29], ['2026-04-18', 6, 30], ['2026-05-18', 1, 29]
];
eq(Y.label, '2025-2026', 'hijri year label');
eq(Y.months.length, 12, '12 months');
Y.months.forEach(function (m, i) {
  eq([m.days[0].iso, m.startWeekday, m.length], expected[i], 'month ' + (i + 1) + ' start/weekday/length');
  eq(m.nameKey, 'h' + (i + 1), 'nameKey ' + (i + 1));
  eq(m.days.length, m.length, 'days count ' + (i + 1));
});
eq(E.gregOf(1448, 1, 1), '2026-06-16', '1 Muharram 1448');

/* ---- Spans (month label column) ---- */
eq(Y.months[0].spans.map(function (s) { return [s.cal, s.month, s.year]; }), [['g', 6, 2025], ['g', 7, 2025]], 'Muharram spans Jun/Jul 2025');
eq(Y.months[6].spans.map(function (s) { return [s.month, s.year]; }), [[12, 2025], [1, 2026]], 'Rajab spans Dec 2025/Jan 2026');
eq(Y.months[0].spans.map(function (s) { return s.parity; }), [1, 0], 'Jun red (1), Jul blue (0)');

function day(iso) {
  for (var i = 0; i < Y.months.length; i++)
    for (var j = 0; j < Y.months[i].days.length; j++) if (Y.months[i].days[j].iso === iso) return Y.months[i].days[j];
  return null;
}
function allDays(y) { return y.months.reduce(function (a, m) { return a.concat(m.days); }, []); }

/* ---- Salary (gray cells in the PDF) ---- */
var salary = allDays(Y).filter(function (d) { return d.tags.indexOf('salary') >= 0; }).map(function (d) { return d.iso; });
eq(salary, ['2025-06-26', '2025-07-27', '2025-08-27', '2025-09-28', '2025-10-27', '2025-11-27',
  '2025-12-28', '2026-01-27', '2026-02-26', '2026-03-26', '2026-04-27', '2026-05-24'], 'salary gray cells');
eq([day('2026-05-24').hm, day('2026-05-24').hd], [12, 7], 'May salary on 7 Dhul-Hijjah (first Eid-holiday day)');

/* ---- National days ---- */
var f = day('2026-02-22'); eq([f.hm, f.hd, f.tag], [9, 5, 'founding'], 'Founding Day = 5 Ramadan');
var fl = day('2026-03-11'); eq([fl.hm, fl.hd, fl.tag], [9, 22, 'flag'], 'Flag Day = 22 Ramadan');
var n = day('2025-09-23'); eq([n.hm, n.hd, n.tag], [4, 1, 'national'], 'National Day = 1 Rabi II');

/* ---- Weekend ---- */
eq(day('2025-06-27').tags.indexOf('weekend') >= 0 && day('2025-06-28').tags.indexOf('weekend') >= 0, true, 'Fri/Sat weekend');
eq(day('2025-06-29').tags.indexOf('weekend'), -1, 'Sunday not weekend');

/* ---- Eid holidays (light blue cells) ---- */
function tagged(t, y) { return allDays(y || Y).filter(function (d) { return d.tags.indexOf(t) >= 0; }).map(function (d) { return d.hm + '/' + d.hd; }); }
var eid = tagged('eid');
var expEid = [];
for (var i = 26; i <= 30; i++) expEid.push('9/' + i);
for (i = 1; i <= 5; i++) expEid.push('10/' + i);
for (i = 7; i <= 15; i++) expEid.push('12/' + i);
eq(eid, expEid, 'eid holiday cells (26 Ramadan–5 Shawwal, 7–15 Dhul-Hijjah)');

/* ---- Dominant colour per cell vs PDF ---- */
function tagOf(hm, hd) { return Y.months[hm - 1].days[hd - 1].tag; }
eq([tagOf(10, 1), tagOf(10, 2), tagOf(10, 3), tagOf(10, 6), tagOf(10, 7)], ['weekend', 'weekend', 'eid', 'school', 'salary'], 'Shawwal 1-7 colours');
eq([tagOf(12, 7), tagOf(12, 8), tagOf(12, 12), tagOf(12, 15), tagOf(12, 16)], ['salary', 'eid', 'weekend', 'eid', null], 'Dhul-Hijjah colours');
eq([tagOf(9, 19), tagOf(9, 22), tagOf(9, 24), tagOf(9, 26)], ['school', 'flag', 'weekend', 'eid'], 'Ramadan colours');

/* ---- School holidays (peach cells) ---- */
var school = tagged('school');
ok(school.indexOf('1/1') >= 0 && school.indexOf('2/29') >= 0 && school.indexOf('3/1') < 0, 'summer vacation through 29 Safar');
['4/20', '6/2', '6/6', '6/20', '6/23', '7/22', '7/26', '9/19', '9/23', '10/6', '10/7'].forEach(function (k) { ok(school.indexOf(k) >= 0, 'school holiday ' + k); });
['4/19', '6/7', '6/21', '7/21', '7/27', '9/18', '10/8'].forEach(function (k) { ok(school.indexOf(k) < 0, 'not school holiday ' + k); });

/* ---- Secondary colours ---- */
eq([day('2025-06-30').secParity, day('2025-07-01').secParity], [1, 0], 'June red / July blue');

/* ---- Seasons (Meeus) ---- */
var s25 = E.seasonsFor(2025), s26 = E.seasonsFor(2026);
eq([s25.autumn, s25.winter, s26.spring, s26.summer], ['2025-09-22', '2025-12-21', '2026-03-20', '2026-06-21'], 'season dates (Riyadh)');
ok(Math.abs(E._internal.seasonJDE(1962, 1) - 2437837.39245) < 0.0001, 'Meeus example 27.a (June solstice 1962)');
eq([day('2025-09-21').season, day('2025-09-22').season, day('2025-09-22').seasonStart], ['summer', 'autumn', true], 'autumn starts Sep 22');
eq([day('2025-12-21').season, day('2026-03-20').season, day('2026-03-19').season], ['winter', 'spring', 'winter'], 'winter/spring starts');
eq(Y.months[0].days[0].season, 'summer', 'Muharram in summer');

/* ---- Events ---- */
function evKeys(iso) { return day(iso).events.map(function (e) { return e.key; }); }
ok(evKeys('2026-02-18').indexOf('ramadanStart') >= 0, 'Ramadan start event');
ok(evKeys('2026-05-26').indexOf('arafah') >= 0, 'Arafah 9 Dhul-Hijjah = 2026-05-26');
ok(evKeys('2025-07-05').indexOf('ashura') >= 0, 'Ashura 10 Muharram = 2025-07-05');
ok(evKeys('2025-09-23').indexOf('national') >= 0, 'National Day event');

/* ---- today tag ---- */
var Yt = E.buildYear(1447, { today: '2026-01-01' });
ok(Yt.months[6].days[11].tags.indexOf('today') >= 0, 'today tag on 12 Rajab = 2026-01-01');

/* ---- Offsets ---- */
var offY = E.buildYear(1447, { monthOffsets: { '1447-9': 1 } });
eq([offY.months[8].days[0].iso, offY.months[8].length, offY.months[7].length], ['2026-02-19', 29, 30], 'Ramadan +1');
eq(offY.months[9].days[0].iso, '2026-03-20', 'Shawwal keeps UQ start after Ramadan +1');
var off2 = E.buildYear(1447, { monthOffsets: { '1447-9': 2 } });
eq(off2.months[8].days[0].iso, '2026-02-19', '+2 after 29-day Shaban clamps to +1');
var off3 = E.buildYear(1447, { monthOffsets: { '1447-10': 1 } });
eq([off3.months[8].length, off3.months[9].days[0].iso, off3.months[9].length, off3.months[10].days[0].iso], [30, '2026-03-20', 29, '2026-04-18'], 'Shawwal +1 after 30-day Ramadan clamps to 0');
var off4 = E.buildYear(1447, { monthOffsets: { '1447-8': -1 } });
eq([off4.months[6].length, off4.months[7].days[0].iso, off4.months[7].length, off4.months[8].days[0].iso],
  [29, '2026-01-19', 30, '2026-02-18'], 'Shaban -1 (after 30-day Rajab): Rajab 29, Shaban 30, Ramadan unchanged');
var off5 = E.buildYear(1447, { monthOffsets: { '1447-9': -1 } });
eq(off5.months[8].days[0].iso, '2026-02-18', 'Ramadan -1 after 29-day Shaban clamps to 0 (Shaban cannot be 28)');
var lens = off4.months.map(function (m) { return m.length; });
ok(lens.every(function (l) { return l === 29 || l === 30; }), 'all lengths 29/30 with offsets');
eq(E.hijriOf('2026-02-18', { monthOffsets: { '1447-9': 1 } }), { hy: 1447, hm: 8, hd: 30 }, 'hijriOf honours offsets');
eq(E.hijriOf('2026-02-18'), { hy: 1447, hm: 9, hd: 1 }, 'hijriOf plain');
// eid rule follows offsets
var offE = tagged('eid', E.buildYear(1447, { monthOffsets: { '1447-12': 1 } }));
ok(offE.indexOf('12/7') >= 0 && offE.indexOf('12/15') >= 0, 'eid rule in Hijri terms after offset');

/* ---- Gregorian mode ---- */
var G = E.buildYear(2026, { mode: 'gregorian' });
eq(G.label, '1447-1448', 'gregorian label');
eq([G.months[0].nameKey, G.months[0].startWeekday, G.months[0].length, G.months[1].length], ['g1', 4, 31, 28], 'Jan/Feb 2026');
eq([G.months[1].days[17].sd, G.months[1].days[17].sm], [1, 9], 'Feb 18 2026 = 1 Ramadan (secondary)');
eq(G.months[1].spans.map(function (s) { return [s.cal, s.month]; }), [['h', 8], ['h', 9]], 'Feb spans Shaban/Ramadan');
ok(G.months[1].days[21].tags.indexOf('founding') >= 0, 'Founding Day in gregorian mode');
// rule-based eid for 1448 (no explicit data): Fitr 26 Ramadan 1448
var fitr1448 = E.gregOf(1448, 9, 26);
var G27 = E.buildYear(2027, { mode: 'gregorian' });
var dd = allDays(G27).filter(function (d) { return d.iso === fitr1448; })[0];
ok(dd && dd.tags.indexOf('eid') >= 0, 'rule-based Fitr holiday 1448 starts ' + fitr1448);

/* ---- data override ---- */
var custom = { fixed: [{ month: 1, day: 1, key: 'national', ar: 'x', en: 'x' }], salaryOverrides: { '2025-07': '2025-07-24' } };
var C = E.buildYear(1447, { data: custom });
ok(C.months[0].days[0].tags.indexOf('salary') >= 0, 'still computed salary');
ok(allDays(C).some(function (d) { return d.iso === '2025-07-24' && d.tags.indexOf('salary') >= 0; }), 'salary override');
ok(!allDays(C).some(function (d) { return d.tags.indexOf('founding') >= 0; }), 'custom fixed list replaces default');

/* ---- names & digits ---- */
eq([E.names.h.ar.length, E.names.h.arAlt.length, E.names.h.en.length, E.names.g.ar.length, E.names.g.arLevant.length, E.names.g.arMaghreb.length, E.names.g.en.length, E.names.wd.ar.length, E.names.wd.en.length],
  [12, 12, 12, 12, 12, 12, 12, 7, 7], 'name list sizes');
eq([E.names.h.en[8], E.names.h.en[10], E.names.h.ar[8]], ['Ramadhan', 'Thul-Qidah', 'رمضان'], 'PDF month names');
eq(E.digits(1447, 'arab'), '١٤٤٧', 'arabic digits');
eq(E.digits('2025-2026', 'latn'), '2025-2026', 'latin digits');

/* ---- broad sanity: many years, all month lengths 29/30, contiguous ---- */
var bad = 0;
for (var hy = 1400; hy <= 1500; hy++) {
  for (var hm = 1; hm <= 12; hm++) {
    var a = E.hijriMonth(hy, hm), nx = hm === 12 ? E.hijriMonth(hy + 1, 1) : E.hijriMonth(hy, hm + 1);
    var diff = (Date.parse(nx.start) - Date.parse(a.start)) / 86400000;
    if (diff !== a.length || (a.length !== 29 && a.length !== 30)) bad++;
  }
}
eq(bad, 0, 'month lengths 1400-1500');

/* ---- offsets fuzz: any single offset keeps every month 29/30 & contiguous ---- */
var fuzzBad = 0, pushed = 0;
for (hy = 1445; hy <= 1450; hy++) for (hm = 1; hm <= 12; hm++) [-2, -1, 1, 2].forEach(function (o) {
  var offs = {}; offs[hy + '-' + hm] = o;
  var yy = E.buildYear(hy, { monthOffsets: offs }), base = E.buildYear(hy);
  var prevEnd = null;
  yy.months.forEach(function (m, k) {
    if (m.length !== 29 && m.length !== 30) fuzzBad++;
    var st = Date.parse(m.days[0].iso);
    if (prevEnd !== null && st !== prevEnd + 86400000) fuzzBad++;
    prevEnd = Date.parse(m.days[m.length - 1].iso);
    if (k > hm && m.days[0].iso !== base.months[k].days[0].iso) pushed++;
  });
});
eq(fuzzBad, 0, 'offset fuzz 1445-1450');
ok(pushed > 0, 'some offsets push later months ("later months follow")');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
