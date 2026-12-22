/*!
 * CalEngine — Hijri (Umm al-Qura) / Gregorian calendar engine.
 * Pure logic, no DOM, no dependencies. ES2019.
 * Browser: window.CalEngine   Node: module.exports
 *
 * Conventions
 *  - All internal dates are "day numbers": integer days since 1970-01-01 (UTC).
 *    Converting through UTC-noon Date objects avoids any timezone/DST drift.
 *  - Weekday: 0 = Sunday … 6 = Saturday.
 *  - Hijri dates come from Intl 'islamic-umalqura' (the official Saudi calendar).
 *    If the runtime lacks it, a tabular (Kuwaiti) arithmetic fallback is used.
 *  - secParity: 0 = first colour (blue), 1 = second colour (red). It is the parity
 *    of the secondary month number (even month -> 1), which reproduces the PDF
 *    (Jun red, Jul blue, …) and keeps alternating across year boundaries.
 *
 * Month offsets (moon-sighting corrections)
 *  opts.monthOffsets = { "1447-9": 1 } moves the start of Ramadan 1447 one day
 *  later than Umm al-Qura. Start of each month is computed by a forward pass:
 *     start(m) = clamp(uq(m) + offset(m), start(m-1) + 29, start(m-1) + 30)
 *  so every month length stays 29 or 30. Consequences:
 *   - An offset that would make the PREVIOUS month 28 or 31 days is reduced
 *     (e.g. +2 after a 29-day month is effectively +1). To move further, also
 *     offset the previous month.
 *   - If the shift makes the CURRENT month shorter than 29 relative to the next
 *     month's Umm al-Qura start, the next month is pushed too ("later months
 *     follow") until a month absorbs the difference.
 *   Offsets are clamped to -2..+2.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.CalEngine = api;
  else if (root) root.CalEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DAY_MS = 86400000;

  /* ------------------------------------------------------------------ *
   * Basic day-number helpers
   * ------------------------------------------------------------------ */
  function dnFromYMD(y, m, d) { return Math.round(Date.UTC(y, m - 1, d, 12) / DAY_MS - 0.5); }
  function dateFromDn(dn) { return new Date(dn * DAY_MS + DAY_MS / 2); } // UTC noon
  function ymdFromDn(dn) {
    var t = dateFromDn(dn);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function isoFromDn(dn) { var g = ymdFromDn(dn); return g.y + '-' + pad(g.m) + '-' + pad(g.d); }
  function dnFromIso(iso) { var p = String(iso).split('-'); return dnFromYMD(+p[0], +p[1], +p[2]); }
  function weekdayOf(dn) { return ((dn + 4) % 7 + 7) % 7; } // 1970-01-01 was Thursday
  function gDaysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function toDn(x) {
    if (typeof x === 'number') return x;
    if (typeof x === 'string') return dnFromIso(x);
    if (x instanceof Date) return dnFromYMD(x.getFullYear(), x.getMonth() + 1, x.getDate()); // local calendar day
    throw new Error('Bad date: ' + x);
  }

  /* ------------------------------------------------------------------ *
   * Umm al-Qura conversion (Intl) with tabular fallback
   * ------------------------------------------------------------------ */
  var uqFmt = null;
  try {
    var f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn',
      { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
    if (f.resolvedOptions().calendar === 'islamic-umalqura') uqFmt = f;
  } catch (e) { uqFmt = null; }

  // Tabular Islamic calendar (civil, Kuwaiti-style) – fallback only.
  var ISL_EPOCH_DN = -492148; // 1 Muharram 1 AH (Julian 16 Jul 622) as day number
  function tabularHijri(dn) {
    var days = dn - ISL_EPOCH_DN;
    var cycle = Math.floor(days / 10631), rem = days - cycle * 10631;
    var y = 0, ylen;
    for (y = 0; y < 30; y++) {
      ylen = ((11 * (y + 1) + 14) % 30) < 11 ? 355 : 354;
      if (rem < ylen) break;
      rem -= ylen;
    }
    var hy = cycle * 30 + y + 1, hm = 1, mlen;
    for (hm = 1; hm <= 12; hm++) {
      mlen = (hm % 2 === 1) ? 30 : 29;
      if (hm === 12 && ylen === 355) mlen = 30;
      if (rem < mlen) break;
      rem -= mlen;
    }
    return { hy: hy, hm: hm, hd: rem + 1 };
  }

  var hijriCache = {};
  /** Umm al-Qura Hijri date of a day number (no user offsets). */
  function uqHijri(dn) {
    var c = hijriCache[dn];
    if (c) return c;
    var r;
    if (uqFmt) {
      var parts = uqFmt.formatToParts(dateFromDn(dn)), o = {};
      for (var i = 0; i < parts.length; i++) o[parts[i].type] = parts[i].value;
      r = { hy: parseInt(o.year || o.relatedYear, 10), hm: parseInt(o.month, 10), hd: parseInt(o.day, 10) };
      if (!(r.hy > 0 && r.hm > 0 && r.hd > 0)) r = tabularHijri(dn);
    } else r = tabularHijri(dn);
    hijriCache[dn] = r;
    return r;
  }

  // Month index: continuous counter of Hijri months.
  function mIndex(hy, hm) { return hy * 12 + (hm - 1); }
  function mFromIndex(mi) { return { hy: Math.floor(mi / 12), hm: mi - Math.floor(mi / 12) * 12 + 1 }; }

  var uqStartCache = {};
  /** Day number of 1 hm/hy per Umm al-Qura. Estimate from mean lunation, then scan. */
  function uqMonthStart(mi) {
    if (uqStartCache[mi] !== undefined) return uqStartCache[mi];
    var est = Math.round(ISL_EPOCH_DN + (mi - 12) * 29.530588853) + 14; // mid-month guess (mi 12 = 1/1 AH)
    var target = mFromIndex(mi), dn = est, guard = 0;
    // Converge: step back to day 1 and by whole months until on 1 hm/hy.
    while (guard++ < 20) {
      var h = uqHijri(dn), dm = mIndex(h.hy, h.hm) - mi;
      if (dm === 0 && h.hd === 1) break;
      dn -= (h.hd - 1) + Math.round(dm * 29.530588853);
    }
    // final safety: ensure dn is day 1 of target month
    var hh = uqHijri(dn);
    if (!(hh.hd === 1 && hh.hm === target.hm && hh.hy === target.hy)) {
      for (var k = -3; k <= 3; k++) {
        hh = uqHijri(dn + k);
        if (hh.hd === 1 && hh.hm === target.hm && hh.hy === target.hy) { dn += k; break; }
      }
    }
    uqStartCache[mi] = dn;
    return dn;
  }

  /* ------------------------------------------------------------------ *
   * Offsets-adjusted Hijri months
   * ------------------------------------------------------------------ */
  function offsetOf(offsets, mi) {
    if (!offsets) return 0;
    var m = mFromIndex(mi), v = offsets[m.hy + '-' + m.hm];
    v = parseInt(v, 10);
    if (!v) return 0;
    return Math.max(-2, Math.min(2, v));
  }
  function offsetsSig(offsets) {
    if (!offsets) return '';
    var keys = Object.keys(offsets).filter(function (k) { return parseInt(offsets[k], 10); }).sort();
    return keys.map(function (k) { return k + ':' + offsets[k]; }).join(',');
  }
  var adjCache = {};
  /** Adjusted start day number of Hijri month index mi (see header for the rule). */
  function monthStart(mi, offsets) {
    var sig = offsetsSig(offsets);
    if (!sig) return uqMonthStart(mi);
    var key = sig + '|' + mi;
    if (adjCache[key] !== undefined) return adjCache[key];
    var w = mi - 24; // window far enough back to absorb any clamp chain
    var s = uqMonthStart(w) + offsetOf(offsets, w);
    for (var k = w + 1; k <= mi; k++) {
      var want = uqMonthStart(k) + offsetOf(offsets, k);
      s = Math.max(s + 29, Math.min(s + 30, want));
    }
    adjCache[key] = s;
    return s;
  }
  function monthLength(mi, offsets) { return monthStart(mi + 1, offsets) - monthStart(mi, offsets); }

  /** Hijri date of a day number honouring offsets. */
  function hijriAt(dn, offsets) {
    var h = uqHijri(dn);
    if (!offsetsSig(offsets)) return { hy: h.hy, hm: h.hm, hd: h.hd };
    var mi = mIndex(h.hy, h.hm);
    for (var k = mi + 1; k >= mi - 2; k--) {
      var s = monthStart(k, offsets);
      if (dn >= s) { var m = mFromIndex(k); return { hy: m.hy, hm: m.hm, hd: dn - s + 1 }; }
    }
    return { hy: h.hy, hm: h.hm, hd: h.hd };
  }

  /* ------------------------------------------------------------------ *
   * Seasons — Meeus, Astronomical Algorithms ch. 27 (with periodic terms)
   * ------------------------------------------------------------------ */
  var PER = [ // [A, B, C]
    [485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112],
    [156, 73.14, 45036.886], [136, 171.52, 22518.443], [77, 222.54, 65928.934], [74, 296.72, 3034.906],
    [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
    [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328],
    [17, 288.79, 4562.452], [16, 198.04, 62894.029], [14, 199.76, 31436.921], [12, 95.39, 14577.848],
    [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074]
  ];
  // Mean JDE0 for years 1000–3000 (Table 27.B): March eq, June sol, Sept eq, Dec sol.
  var MEAN = [
    [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057],
    [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.00030],
    [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078],
    [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032]
  ];
  function rad(d) { return d * Math.PI / 180; }
  /** JDE (dynamical time) of event k (0=Mar,1=Jun,2=Sep,3=Dec) in year y. */
  function seasonJDE(y, k) {
    var Y = (y - 2000) / 1000, c = MEAN[k];
    var jde0 = c[0] + c[1] * Y + c[2] * Y * Y + c[3] * Y * Y * Y + c[4] * Y * Y * Y * Y;
    var T = (jde0 - 2451545.0) / 36525;
    var W = 35999.373 * T - 2.47;
    var dl = 1 + 0.0334 * Math.cos(rad(W)) + 0.0007 * Math.cos(rad(2 * W));
    var S = 0;
    for (var i = 0; i < PER.length; i++) S += PER[i][0] * Math.cos(rad(PER[i][1] + PER[i][2] * T));
    return jde0 + 0.00001 * S / dl;
  }
  /** ΔT = TD − UT in seconds (Espenak & Meeus polynomials, good 1986–2150). */
  function deltaT(y) {
    var t;
    if (y < 2005) { t = y - 2000; return 63.86 + 0.3345 * t - 0.060374 * t * t + 0.0017275 * t * t * t; }
    if (y < 2050) { t = y - 2000; return 62.92 + 0.32217 * t + 0.005589 * t * t; }
    t = (y - 1820) / 100; return -20 + 32 * t * t - 0.5628 * (2150 - y);
  }
  var seasonCache = {};
  /** Riyadh (UTC+3) calendar dates of the four season starts of Gregorian year gYear. */
  function seasonsFor(gYear) {
    if (seasonCache[gYear]) return seasonCache[gYear];
    var names = ['spring', 'summer', 'autumn', 'winter'], out = {};
    for (var k = 0; k < 4; k++) {
      var jdUT = seasonJDE(gYear, k) - deltaT(gYear) / 86400;
      var msUTC = (jdUT - 2440587.5) * DAY_MS;
      var riyadh = new Date(msUTC + 3 * 3600000);
      out[names[k]] = riyadh.getUTCFullYear() + '-' + pad(riyadh.getUTCMonth() + 1) + '-' + pad(riyadh.getUTCDate());
      out[names[k] + 'Time'] = new Date(msUTC).toISOString(); // exact instant (UTC)
    }
    seasonCache[gYear] = out;
    return out;
  }
  /** Season of a day number + whether it is the start day. */
  function seasonOf(dn) {
    var y = ymdFromDn(dn).y, cur = seasonsFor(y), prev = seasonsFor(y - 1);
    var list = [
      ['winter', dnFromIso(prev.winter)], ['spring', dnFromIso(cur.spring)], ['summer', dnFromIso(cur.summer)],
      ['autumn', dnFromIso(cur.autumn)], ['winter', dnFromIso(cur.winter)]
    ];
    var s = list[0];
    for (var i = 0; i < list.length; i++) if (dn >= list[i][1]) s = list[i];
    return { season: s[0], seasonStart: dn === s[1] };
  }

  /* ------------------------------------------------------------------ *
   * Names & digits
   * ------------------------------------------------------------------ */
  var names = {
    h: {
      ar: ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'],
      arAlt: ['المحرّم', 'صفر', 'ربيع الأوّل', 'ربيع الثاني', 'جمادى الأولى', 'جمادى الثانية', 'رجب', 'شعبان', 'رمضان', 'شوّال', 'ذو القِعدة', 'ذو الحِجّة'],
      en: ['Muharram', 'Safar', 'Rabia I', 'Rabia II', 'Jumada I', 'Jumada II', 'Rajab', 'Shaban', 'Ramadhan', 'Shawwal', 'Thul-Qidah', 'Thul-Hijjah'],
      enAlt: ['Muharram', 'Safar', 'Rabi al-Awwal', 'Rabi al-Thani', 'Jumada al-Ula', 'Jumada al-Akhirah', 'Rajab', "Sha'ban", 'Ramadan', 'Shawwal', "Dhu al-Qa'dah", 'Dhu al-Hijjah']
    },
    g: {
      ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
      arLevant: ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'],
      arMaghreb: ['جانفي', 'فيفري', 'مارس', 'أفريل', 'ماي', 'جوان', 'جويلية', 'أوت', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
      en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      enLong: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
    },
    wd: {
      ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
      en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    }
  };
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  /** Render a number/string with Arabic-Indic ('arab') or Latin ('latn') digits. */
  function digits(n, style) {
    var s = String(n);
    if (style !== 'arab') return s;
    return s.replace(/[0-9]/g, function (c) { return AR_DIGITS[+c]; });
  }

  /* ------------------------------------------------------------------ *
   * Built-in fallback data (used for any field missing from opts.data)
   * School ranges for 1447 were read off the reference PDF. Eid holidays are
   * left to eidRules (which reproduce the PDF exactly for 1447 and follow
   * user month offsets).
   * ------------------------------------------------------------------ */
  var FALLBACK = {
    fixed: [
      { month: 2, day: 22, key: 'founding', ar: 'يوم التأسيس', en: 'Founding Day' },
      { month: 3, day: 11, key: 'flag', ar: 'يوم العلم', en: 'Flag Day' },
      { month: 9, day: 23, key: 'national', ar: 'اليوم الوطني', en: 'National Day' }
    ],
    hijriEvents: [
      { hm: 1, hd: 1, key: 'hijriNewYear', ar: 'رأس السنة الهجرية', en: 'Islamic New Year' },
      { hm: 1, hd: 10, key: 'ashura', ar: 'عاشوراء', en: 'Ashura' },
      { hm: 9, hd: 1, key: 'ramadanStart', ar: 'بداية رمضان', en: 'Ramadan begins' },
      { hm: 10, hd: 1, key: 'eidFitr', ar: 'عيد الفطر', en: 'Eid al-Fitr' },
      { hm: 12, hd: 8, key: 'tarwiyah', ar: 'يوم التروية', en: 'Day of Tarwiyah' },
      { hm: 12, hd: 9, key: 'arafah', ar: 'يوم عرفة', en: 'Day of Arafah' },
      { hm: 12, hd: 10, key: 'eidAdha', ar: 'عيد الأضحى', en: 'Eid al-Adha' }
    ],
    // Hijri [month, day] inclusive ranges, as seen in the PDF (1447):
    // Fitr: 26 Ramadan → 5 Shawwal; Adha: 7 → 15 Dhul-Hijjah.
    eidRules: {
      fitr: { fromHijri: [9, 26], toHijri: [10, 5], ar: 'إجازة عيد الفطر', en: 'Eid al-Fitr holiday' },
      adha: { fromHijri: [12, 7], toHijri: [12, 15], ar: 'إجازة عيد الأضحى', en: 'Eid al-Adha holiday' }
    },
    schoolCalendars: {
      '1447': {
        label: '1447',
        terms: [],
        holidays: [
          { start: '2025-06-26', end: '2025-08-23', ar: 'الإجازة الصيفية', en: 'Summer vacation', kind: 'school' },
          { start: '2025-10-12', end: '2025-10-12', ar: 'إجازة نهاية أسبوع مطولة', en: 'Long weekend', kind: 'school' },
          { start: '2025-11-23', end: '2025-11-27', ar: 'إجازة الخريف', en: 'Autumn break', kind: 'school' },
          { start: '2025-12-11', end: '2025-12-11', ar: 'إجازة نهاية أسبوع مطولة', en: 'Long weekend', kind: 'school' },
          { start: '2025-12-14', end: '2025-12-14', ar: 'إجازة نهاية أسبوع مطولة', en: 'Long weekend', kind: 'school' },
          { start: '2026-01-11', end: '2026-01-15', ar: 'إجازة منتصف العام', en: 'Mid-year break', kind: 'school' },
          { start: '2026-03-08', end: '2026-03-12', ar: 'إجازة ما قبل عيد الفطر', en: 'Pre-Eid break', kind: 'school' },
          { start: '2026-03-25', end: '2026-03-26', ar: 'إجازة مدارس', en: 'School break', kind: 'school' }
        ]
      }
    },
    // Explicit salary dates ("YYYY-MM" -> iso) that beat the rule.
    salaryOverrides: {}
  };

  function pickData(d) {
    d = d || {};
    var out = {};
    ['fixed', 'hijriEvents', 'eidRules', 'schoolCalendars', 'salaryOverrides'].forEach(function (k) {
      out[k] = (d[k] !== undefined && d[k] !== null) ? d[k] : FALLBACK[k];
    });
    // If caller supplies school calendars, still keep built-in years they don't cover.
    if (d.schoolCalendars) {
      out.schoolCalendars = {};
      Object.keys(FALLBACK.schoolCalendars).forEach(function (y) { out.schoolCalendars[y] = FALLBACK.schoolCalendars[y]; });
      Object.keys(d.schoolCalendars).forEach(function (y) { out.schoolCalendars[y] = d.schoolCalendars[y]; });
    }
    // data.js stores payday overrides under salary.overrides
    if (!d.salaryOverrides && d.salary && d.salary.overrides) out.salaryOverrides = d.salary.overrides;
    return out;
  }

  /* ------------------------------------------------------------------ *
   * Range collectors for a [fromDn, toDn] window
   * ------------------------------------------------------------------ */
  function hijriToDn(hy, hm, hd, offsets) { return monthStart(mIndex(hy, hm), offsets) + hd - 1; }

  /** Eid & school ranges: [{s,e,kind,ar,en}] */
  function collectHolidays(data, fromDn, toDn, offsets) {
    var res = [], coveredEid = {}; // hijri year -> true when data has explicit eid ranges
    Object.keys(data.schoolCalendars || {}).forEach(function (y) {
      var cal = data.schoolCalendars[y] || {};
      (cal.holidays || []).forEach(function (h) {
        var r = { s: dnFromIso(h.start), e: dnFromIso(h.end || h.start), kind: h.kind === 'eid' ? 'eid' : 'school', ar: h.ar, en: h.en };
        res.push(r);
        if (r.kind === 'eid') coveredEid[uqHijri(r.s).hy] = coveredEid[uqHijri(r.e).hy] = true;
      });
    });
    // Rule-based eid for Hijri years without explicit eid data.
    var rules = data.eidRules || {};
    var hy0 = uqHijri(fromDn).hy - 1, hy1 = uqHijri(toDn).hy + 1;
    for (var hy = hy0; hy <= hy1; hy++) {
      if (coveredEid[hy]) continue;
      ['fitr', 'adha'].forEach(function (k) {
        var r = rules[k];
        if (!r || !r.fromHijri || !r.toHijri) return;
        var s = hijriToDn(hy, r.fromHijri[0], r.fromHijri[1], offsets);
        var e = hijriToDn(hy, r.toHijri[0], r.toHijri[1], offsets);
        res.push({ s: s, e: e, kind: 'eid', ar: r.ar || (k === 'fitr' ? 'إجازة عيد الفطر' : 'إجازة عيد الأضحى'), en: r.en || (k === 'fitr' ? 'Eid al-Fitr holiday' : 'Eid al-Adha holiday'), rule: true });
      });
    }
    return res.filter(function (r) { return r.e >= fromDn && r.s <= toDn; });
  }

  function isWeekend(dn, weekend) { return weekend.indexOf(weekdayOf(dn)) >= 0; }

  /**
   * Salary day for Gregorian month (y,m):
   *  1) explicit override from data.salaryOverrides["YYYY-MM"];
   *  2) day `salaryDay` (clamped to month length);
   *  3) if it falls inside an Eid holiday → first day of that holiday
   *     (PDF: 27 May 2026 → Sun 24 May 2026, the first Eid-holiday day);
   *  4) if on a weekend: go back one day if the previous day is a working day
   *     (Fri→Thu), otherwise forward to the next working day (Sat→Sun).
   */
  function salaryFor(y, m, opts, data, holidays) {
    var key = y + '-' + pad(m);
    var ov = data.salaryOverrides && data.salaryOverrides[key];
    if (ov) return dnFromIso(ov.date || ov); // data.js stores {date, note, source}
    var weekend = opts.weekend;
    var dn = dnFromYMD(y, m, Math.min(opts.salaryDay, gDaysInMonth(y, m)));
    for (var i = 0; i < holidays.length; i++) {
      var h = holidays[i];
      if (h.kind === 'eid' && dn >= h.s && dn <= h.e) { dn = h.s; break; }
    }
    if (isWeekend(dn, weekend)) {
      if (!isWeekend(dn - 1, weekend)) dn -= 1;
      else { var k = 0; while (isWeekend(dn, weekend) && k++ < 7) dn += 1; }
    }
    return dn;
  }

  /* ------------------------------------------------------------------ *
   * buildYear
   * ------------------------------------------------------------------ */
  function normOpts(opts) {
    opts = opts || {};
    return {
      mode: opts.mode === 'gregorian' ? 'gregorian' : 'hijri',
      monthOffsets: opts.monthOffsets || {},
      salaryDay: opts.salaryDay || 27,
      weekend: Array.isArray(opts.weekend) ? opts.weekend : [5, 6],
      data: opts.data || (typeof window !== 'undefined' ? window.CAL_DATA : undefined),
      today: opts.today // optional iso override (tests)
    };
  }

  function buildYear(year, opts) {
    var o = normOpts(opts), data = pickData(o.data), offs = o.monthOffsets;
    year = parseInt(year, 10);
    // 1) month skeletons: [startDn, length]
    var sk = [];
    for (var m = 1; m <= 12; m++) {
      if (o.mode === 'hijri') {
        var mi = mIndex(year, m);
        sk.push({ s: monthStart(mi, offs), len: monthLength(mi, offs) });
      } else sk.push({ s: dnFromYMD(year, m, 1), len: gDaysInMonth(year, m) });
    }
    var fromDn = sk[0].s, toDn = sk[11].s + sk[11].len - 1;
    var todayDn = o.today ? dnFromIso(o.today) : toDn0(today());

    // 2) per-window lookups
    var holidays = collectHolidays(data, fromDn - 40, toDn + 40, offs);
    var salary = {};
    var g0 = ymdFromDn(fromDn), g1 = ymdFromDn(toDn);
    for (var gi = g0.y * 12 + g0.m - 1; gi <= g1.y * 12 + g1.m - 1; gi++) {
      salary[salaryFor(Math.floor(gi / 12), gi % 12 + 1, o, data, holidays)] = true;
    }
    var fixed = data.fixed || [], hEv = data.hijriEvents || [];
    var terms = [];
    Object.keys(data.schoolCalendars || {}).forEach(function (y) {
      ((data.schoolCalendars[y] || {}).terms || []).forEach(function (t) { terms.push(t); });
    });
    var TAGS = { national: 1, founding: 1, flag: 1 };
    var SEASON_LBL = { spring: ['بداية الربيع', 'Spring begins'], summer: ['بداية الصيف', 'Summer begins'], autumn: ['بداية الخريف', 'Autumn begins'], winter: ['بداية الشتاء', 'Winter begins'] };

    // 3) months & days
    var months = sk.map(function (k, idx) {
      var mNo = idx + 1, days = [], spans = [], seen = {};
      for (var i = 0; i < k.len; i++) {
        var dn = k.s + i, g = ymdFromDn(dn), h = hijriAt(dn, offs), wd = weekdayOf(dn);
        var sec = o.mode === 'hijri' ? { d: g.d, m: g.m, y: g.y } : { d: h.hd, m: h.hm, y: h.hy };
        var sk2 = sec.y + '-' + sec.m;
        if (!seen[sk2]) { seen[sk2] = 1; spans.push({ cal: o.mode === 'hijri' ? 'g' : 'h', month: sec.m, year: sec.y, parity: sec.m % 2 === 0 ? 1 : 0 }); }
        var tags = [], events = [];
        if (isWeekend(dn, o.weekend)) tags.push('weekend');
        for (var j = 0; j < holidays.length; j++) {
          var hol = holidays[j];
          if (dn >= hol.s && dn <= hol.e) {
            if (tags.indexOf(hol.kind) < 0) tags.push(hol.kind);
            if (dn === hol.s) events.push({ key: hol.kind + 'HolidayStart', ar: hol.ar, en: hol.en });
          }
        }
        if (salary[dn]) { tags.push('salary'); events.push({ key: 'salary', ar: 'صرف الرواتب', en: 'Payday' }); }
        fixed.forEach(function (f) {
          if (f.month === g.m && f.day === g.d) {
            if (TAGS[f.key] && tags.indexOf(f.key) < 0) tags.push(f.key);
            events.push({ key: f.key, ar: f.ar, en: f.en });
          }
        });
        hEv.forEach(function (e) { if (e.hm === h.hm && e.hd === h.hd) events.push({ key: e.key, ar: e.ar, en: e.en }); });
        terms.forEach(function (t) {
          if (t.start && dnFromIso(t.start) === dn) events.push({ key: 'termStart', ar: 'بداية ' + (t.label || 'الفصل الدراسي'), en: 'Term start' + (t.labelEn ? ': ' + t.labelEn : '') });
          if (t.end && dnFromIso(t.end) === dn) events.push({ key: 'termEnd', ar: 'نهاية ' + (t.label || 'الفصل الدراسي'), en: 'Term end' + (t.labelEn ? ': ' + t.labelEn : '') });
        });
        var se = seasonOf(dn);
        if (se.seasonStart) events.push({ key: se.season + 'Start', ar: SEASON_LBL[se.season][0], en: SEASON_LBL[se.season][1] });
        if (dn === todayDn) tags.push('today');
        days.push({
          d: i + 1, sd: sec.d, sm: sec.m, sy: sec.y,
          iso: isoFromDn(dn), hy: h.hy, hm: h.hm, hd: h.hd, gy: g.y, gm: g.m, gd: g.d,
          weekday: wd, secParity: sec.m % 2 === 0 ? 1 : 0,
          tags: tags, tag: dominantTag(tags),
          season: se.season, seasonStart: se.seasonStart, events: events
        });
      }
      return {
        index: mNo, year: year, nameKey: (o.mode === 'hijri' ? 'h' : 'g') + mNo,
        startWeekday: weekdayOf(k.s), length: k.len, spans: spans, days: days
      };
    });

    var fy = o.mode === 'hijri' ? ymdFromDn(fromDn).y : uqHijri(fromDn).hy;
    var ly = o.mode === 'hijri' ? ymdFromDn(toDn).y : hijriAt(toDn, offs).hy;
    return { mode: o.mode, year: year, label: fy === ly ? String(fy) : fy + '-' + ly, months: months };
  }

  /**
   * Colour precedence (matches the PDF): national/founding/flag > salary >
   * weekend > eid > school. Returns null when the cell is plain.
   */
  var PRECEDENCE = ['national', 'founding', 'flag', 'salary', 'weekend', 'eid', 'school'];
  function dominantTag(tags) {
    for (var i = 0; i < PRECEDENCE.length; i++) if (tags.indexOf(PRECEDENCE[i]) >= 0) return PRECEDENCE[i];
    return null;
  }

  /* ------------------------------------------------------------------ *
   * Small public helpers
   * ------------------------------------------------------------------ */
  function toDn0(iso) { return dnFromIso(iso); }
  /** Local (device) date as ISO string. */
  function today() {
    var t = new Date();
    return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate());
  }
  /** Hijri date of a Date / ISO string / day number. opts.monthOffsets honoured. */
  function hijriOf(date, opts) {
    var h = hijriAt(toDn(date), opts && opts.monthOffsets);
    return { hy: h.hy, hm: h.hm, hd: h.hd };
  }
  /** Gregorian ISO date of a Hijri date (honours opts.monthOffsets). */
  function gregOf(hy, hm, hd, opts) { return isoFromDn(hijriToDn(hy, hm, hd || 1, opts && opts.monthOffsets)); }
  /** Start ISO and length of a Hijri month (honours offsets). */
  function hijriMonth(hy, hm, opts) {
    var mi = mIndex(hy, hm), off = opts && opts.monthOffsets;
    return { start: isoFromDn(monthStart(mi, off)), length: monthLength(mi, off) };
  }

  return {
    buildYear: buildYear,
    hijriOf: hijriOf,
    gregOf: gregOf,
    hijriMonth: hijriMonth,
    today: today,
    seasonsFor: seasonsFor,
    names: names,
    digits: digits,
    fallbackData: FALLBACK,
    usingUmmAlQura: !!uqFmt,
    _internal: { dnFromIso: dnFromIso, isoFromDn: isoFromDn, weekdayOf: weekdayOf, seasonJDE: seasonJDE, dominantTag: dominantTag }
  };
});
