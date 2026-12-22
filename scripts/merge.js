/* Compares what the sources say with the calendar's data and returns only what has to change. Pure functions. */
'use strict';
const { addDays, daysBetween, hijri } = require('./sources.js');

const TYPES = [
  ['national', /اليوم الوطني/], ['autumn', /الخريف/], ['midyear', /منتصف العام/], ['founding', /التأسيس/],
  ['fitr', /الفطر/], ['adha', /الأضحى/], ['spring', /الربيع/], ['summer', /نهاية العام/], ['extra', /إضافية/]
];
const EN = { national: 'National Day holiday', autumn: 'Autumn break', midyear: 'Mid-year break', founding: 'Founding Day holiday', fitr: 'Eid al-Fitr break (schools)', adha: 'Eid al-Adha break (schools)', spring: 'Spring break', summer: 'End-of-year (summer) break' };
const typeOf = title => /إجازة/.test(title) ? (TYPES.find(t => t[1].test(title)) || [null])[0] : null;
const clone = x => JSON.parse(JSON.stringify(x));

/**
 * rows: parseMoe() output. current: schoolCalendars now in use. ends: {startIso: endIso} from the secondary source.
 * Returns {calendars: only the changed years, changes: [text], questions: [text]}.
 */
function mergeSchool(rows, current, ends, today, urls) {
  const starts = rows.map(r => ({ date: r.date, m: /^بداية (?:العام الدراسي|الدراسة للعام الدراسي) (14\d\d)/.exec(r.title) }))
    .filter(r => r.m).map(r => ({ year: r.m[1], date: r.date }));
  if (!starts.length) throw new Error('MOE: no school-year start found');
  const calendars = {}, changes = [], questions = [];
  const edit = y => calendars[y] || (calendars[y] = clone(current[y] ||
    { label: `العام الدراسي ${y}هـ`, labelEn: `Academic year ${y} AH`, source: urls.moe, terms: [], holidays: [] }));
  const view = y => calendars[y] || current[y] || { terms: [], holidays: [] };

  starts.forEach((s, i) => {
    const next = starts[i + 1];
    const old = (view(s.year).terms || [])[0];
    if (s.date >= today && (!old || old.start !== s.date)) {
      const cal = edit(s.year);
      if (cal.terms.length) cal.terms[0].start = s.date;
      else cal.terms.push({ start: s.date, end: null, label: 'بداية العام الدراسي', labelEn: 'School year starts', source: urls.moe });
      changes.push(`بداية العام الدراسي ${s.year}: ${old ? old.start + ' ← ' : ''}${s.date}`);
    }
    const inYear = rows.filter(r => r.date > s.date && (!next || r.date < next.date) && typeOf(r.title));
    for (const r of inYear) {
      const type = typeOf(r.title);
      const start = type === 'summer' && /نهاية دوام/.test(r.title) ? addDays(r.date, 1) : r.date;
      if (start < today) continue;
      const same = view(s.year).holidays.filter(h => h.kind === 'school' && typeOf(h.ar) === type);
      if (same.some(h => h.start === start)) continue;
      const name = `${r.title} ${s.year}`;
      const end = type === 'summer' ? (next ? addDays(next.date, -1) : null) : ends[start];
      if (type === 'extra' || !end || end < start || daysBetween(start, end) > 100) {
        questions.push(`${name}: الوزارة تقول إنها تبدأ ${start}، ونهايتها غير معروفة. ${same.length && type !== 'extra' ? 'الموجود في التقويم: ' + same[0].start + ' إلى ' + same[0].end : 'غير موجودة في التقويم'}.`);
        continue;
      }
      const cal = edit(s.year);
      if (type !== 'extra') cal.holidays = cal.holidays.filter(h => !(h.kind === 'school' && typeOf(h.ar) === type));
      cal.holidays.push({ start, end, ar: same.length ? same[0].ar : r.title.replace(/^بداية /, '').replace(/ ?-? ?نهاية دوام.*$/, ''), en: EN[type], kind: 'school', source: urls.moe, endSource: type === 'summer' ? urls.moe : urls.ends });
      cal.holidays.sort((a, b) => a.start < b.start ? -1 : 1);
      changes.push(`${name}: ${same.length ? same[0].start + ' إلى ' + same[0].end + ' ← ' : 'جديدة: '}${start} إلى ${end}`);
    }
    // Semester boundaries follow from the mid-year break and the last school day.
    const mid = view(s.year).holidays.find(h => typeOf(h.ar) === 'midyear'), last = inYear.find(r => typeOf(r.title) === 'summer');
    if (mid && mid.end >= today && last) {
      const want = [[s.date, addDays(mid.start, -1)], [addDays(mid.end, 1), last.date]];
      const have = view(s.year).terms.map(t => [t.start, t.end]);
      if (JSON.stringify(want) !== JSON.stringify(have)) {
        edit(s.year).terms = want.map(([start, end], k) => ({ start, end, label: k ? 'الفصل الدراسي الثاني' : 'الفصل الدراسي الأول', labelEn: 'Semester ' + (k + 1), source: urls.moe }));
        delete calendars[s.year].partial;
        changes.push(`الفصلان الدراسيان ${s.year}: ${want.map(w => w.join(' إلى ')).join('، ')}`);
      }
    }
    // Something the calendar shows that the ministry no longer lists: never removed automatically.
    if (inYear.length >= 5) view(s.year).holidays.filter(h => h.kind === 'school' && h.start >= today && !['extra', null].includes(typeOf(h.ar))
      && !inYear.some(r => typeOf(r.title) === typeOf(h.ar)))
      .forEach(h => questions.push(`${h.ar} ${s.year} (${h.start}) موجودة في التقويم وغير موجودة في صفحة الوزارة.`));
  });
  return { calendars, changes, questions };
}

/** starts: {"1448-9": iso} announced month starts. Returns {offsets, changes} against plain Umm al-Qura. */
function mergeSighting(starts, current) {
  const offsets = Object.assign({}, current), changes = [];
  for (const [key, iso] of Object.entries(starts)) {
    const [y, m] = key.split('-').map(Number);
    // Umm al-Qura start = the day near `iso` whose Hijri day is 1 of that month.
    let base = null;
    for (let d = -2; d <= 2; d++) { const h = hijri(addDays(iso, d)); if (h[0] === y && h[1] === m && h[2] === 1) base = addDays(iso, d); }
    if (!base) throw new Error(`AlAdhan: start of ${key} (${iso}) is more than 2 days away from Umm al-Qura`);
    const off = daysBetween(base, iso), old = offsets[key] || 0;
    if (off === old) continue;
    if (off) offsets[key] = off; else delete offsets[key];
    changes.push(`بداية شهر ${m} لسنة ${y}: ${addDays(base, old)} ← ${iso}`);
  }
  return { offsets, changes };
}

/** published: [iso] paydays from the secondary source; computed: {"YYYY-MM": iso} from the engine. */
function mergeSalary(published, computed, current, today) {
  const overrides = Object.assign({}, current), changes = [], questions = [];
  for (const iso of published) {
    const key = iso.slice(0, 7);
    if (iso < today || !computed[key] || computed[key] === iso) continue;
    if (Math.abs(daysBetween(computed[key], iso)) > 10) { questions.push(`راتب ${key}: المصدر يقول ${iso} والتقويم ${computed[key]}، والفرق كبير.`); continue; }
    overrides[key] = iso;
    changes.push(`راتب ${key}: ${computed[key]} ← ${iso}`);
  }
  return { overrides, changes, questions };
}

module.exports = { typeOf, mergeSchool, mergeSighting, mergeSalary };
