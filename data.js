/*
 * CAL_DATA — curated Saudi calendar data (school calendar, Eid holidays, fixed national days,
 * Hijri events, salary rule, live API references).
 *
 * Calendar basis: Umm al-Qura (Intl 'islamic-umalqura' / AlAdhan calendarMethod=UAQ).
 * All dates are ISO Gregorian 'YYYY-MM-DD', inclusive ranges (start..end), including adjacent Fri/Sat
 * when the official break includes them.
 *
 * schoolCalendars keys = the Hijri year the ACADEMIC year starts in, as the Ministry of Education
 * names it ("العام الدراسي 1447هـ" = Aug 2025 – Jun 2026). A Hijri-year view (e.g. 1447 = Jun 2025 – Jun 2026)
 * spans two academic years, so the engine should scan ALL schoolCalendars entries and match by date,
 * not only the entry with the same key.
 *
 * Overlap convention: when a 'school' and an 'eid' range overlap (e.g. 1447 Eid al-Fitr), 'eid' should win
 * for colouring (matches the reference PDF: light-blue inside the peach block).
 *
 * confidence: 'high' = official / multiple consistent sources; 'medium' = reliable press only or inferred end date.
 */
(function () {
  var MOE_CAL = 'https://www.moe.gov.sa/ar/education/generaleducation/pages/academiccalendar.aspx';
  var MOE_CAL_EN = 'https://moe.gov.sa/en/education/generaleducation/pages/academiccalendar.aspx';
  var SABQ_2SEM = 'https://sabq.org/article/88W5Bkt';
  var GULF_2SEM = 'https://gulfnews.com/world/gulf/saudi/saudi-arabia-returns-to-two-semester-school-year-unveils-four-year-academic-roadmap-1.500223782';
  var SV_1447 = 'https://www.schoolvoice.com/en/blog/saudi-arabia-returns-to-two-semester-school-system-starting-1447-ah-2025-2026';
  var SHB_1447 = 'https://shbabbek.com/show/259351';
  var OKAZ_DEC = 'https://www.okaz.com.sa/local/na/2224777';
  var AJEL_1448 = 'https://ajel.sa/guide/school-calendar/holidays';
  var AJEL_EID_1448 = 'https://ajel.sa/guide/school-calendar/eid-holidays';
  var AJEL_SEM = 'https://ajel.sa/guide/school-calendar/semesters';
  var SABQ_1448 = 'https://sabq.org/mawaeed/school-calendar-1448';
  var OKAZ_1448X = 'https://www.okaz.com.sa/local/na/2271297';
  var MDARES = 'https://mdares.ai/sa-ar/calendar';
  var OKAZ_FITR = 'https://www.okaz.com.sa/local/na/2241353';
  var OKAZ_FITR_MOH = 'https://www.okaz.com.sa/local/na/2238668';
  var OKAZ_ADHA = 'https://www.okaz.com.sa/local/na/2249219';
  var CAPSULAA = 'https://www.capsulaa.sa/saudi-arabia-services/%D8%A8%D8%AF%D8%A7%D9%8A%D8%A9-%D8%A7%D9%84%D8%AF%D9%88%D8%A7%D9%85-%D8%A7%D9%84%D8%B1%D8%B3%D9%85%D9%8A-%D9%84%D9%84%D8%AF%D9%88%D8%A7%D8%A6%D8%B1-%D8%A7%D9%84%D8%AD%D9%83%D9%88%D9%85%D9%8A%D8%A9/';
  var GULF_FITR_PVT = 'https://gulfnews.com/world/gulf/saudi/saudi-arabia-announces-eid-al-fitr-holidays-for-private-and-non-profit-sectors-1.500462986';
  var AJEL_SALARY = 'https://ajel.sa/guide/salaries/payment-date';
  var MOF_PAYROLL = 'https://www.mof.gov.sa/mediacenter/Payroll/Pages/2026.aspx';
  var FLAG_MOE = 'https://moe.gov.sa/en/updates-and-media/updates/saudi-flag-day';
  var FLAG_HB = 'https://www.harpersbazaararabia.com/culture/is-saudi-flag-day-a-public-holiday';
  var FOUNDING_TAD = 'https://timeanddate.com/holidays/saudi-arabia/founding-day';
  var FOUNDING_BALADY = 'https://balady.gov.sa/ar/events/%D9%8A%D9%88%D9%85-%D8%A7%D9%84%D8%AA%D8%A3%D8%B3%D9%8A%D8%B3';
  var ALADHAN_DOC = 'https://aladhan.com/islamic-calendar-api';
  var ALADHAN_METHODS = 'https://api.aladhan.com/v1/islamicCalendar/methods';

  function H(start, end, ar, en, kind, src, extra) {
    var o = { start: start, end: end, ar: ar, en: en, kind: kind, source: src };
    if (extra) for (var k in extra) o[k] = extra[k];
    return o;
  }

  var CAL_DATA = {
    updated: '2026-12-20',
    calendarBasis: {
      ar: 'تقويم أم القرى',
      en: 'Umm al-Qura',
      note: 'Engine uses Intl.DateTimeFormat("en-u-ca-islamic-umalqura"). Official 1447 events (Ramadan start 2026-02-18, Eid al-Fitr 2026-03-20, Eid al-Adha 2026-05-27) matched Umm al-Qura. Moon sighting can shift Ramadan/Shawwal/Dhul-Hijjah by ±1 day: use monthOffsets.'
    },

    sources: [
      { title: 'وزارة التعليم — التقويم الدراسي (1447، 1448، بداية 1449)', url: MOE_CAL },
      { title: 'MOE — Academic Calendar (EN)', url: MOE_CAL_EN },
      { title: 'سبق — اعتماد فصلين دراسيين وإجازة منتصف عام مطولة (5 Aug 2025)', url: SABQ_2SEM },
      { title: 'Gulf News — Saudi returns to two-semester school year, 4-year roadmap', url: GULF_2SEM },
      { title: 'SchoolVoice — 1447 two-semester calendar dates', url: SV_1447 },
      { title: 'شباب بك — الإجازات المطولة 1447', url: SHB_1447 },
      { title: 'عكاظ — الإجازة المطولة الثانية للفصل الأول 1447 (الخميس–الأحد)', url: OKAZ_DEC },
      { title: 'عاجل — إجازات المدارس 1448 (بداية/نهاية/مدة)', url: AJEL_1448 },
      { title: 'عاجل — إجازات الأعياد للمدارس 1448', url: AJEL_EID_1448 },
      { title: 'عاجل — مواعيد الفصول الدراسية', url: AJEL_SEM },
      { title: 'سبق مواعيد — التقويم الدراسي 1448', url: SABQ_1448 },
      { title: 'عكاظ — الإجازات الإضافية 1448 حسب المناطق', url: OKAZ_1448X },
      { title: 'mdares.ai — التقويم الدراسي 1448', url: MDARES },
      { title: 'عكاظ — عودة موظفي الدولة بعد إجازة عيد الفطر 1447', url: OKAZ_FITR },
      { title: 'عكاظ — تعميم الصحة لإجازة عيد الفطر 1447 (بناءً على تعميم الموارد البشرية)', url: OKAZ_FITR_MOH },
      { title: 'عكاظ — إجازة عيد الأضحى 1447 (حكومي 11 يومًا، خاص 4 أيام)', url: OKAZ_ADHA },
      { title: 'كبسولة — دوام الجهات الحكومية بعد العيد 1447 والمادة 127 من اللائحة', url: CAPSULAA },
      { title: 'Gulf News — Eid al-Fitr 2026 private sector holiday (HRSD)', url: GULF_FITR_PVT },
      { title: 'عاجل — موعد صرف الرواتب (قاعدة 27 وجدول 2026)', url: AJEL_SALARY },
      { title: 'وزارة المالية — مواعيد صرف الرواتب 2026', url: MOF_PAYROLL },
      { title: 'MOE — Saudi Flag Day', url: FLAG_MOE },
      { title: "Harper's Bazaar Arabia — Is Saudi Flag Day a public holiday?", url: FLAG_HB },
      { title: 'بلدي — يوم التأسيس', url: FOUNDING_BALADY },
      { title: 'timeanddate — Founding Day', url: FOUNDING_TAD },
      { title: 'AlAdhan — Islamic Calendar API', url: ALADHAN_DOC },
      { title: 'AlAdhan — calendar methods (UAQ, HJCoSA, DIYANET, MATHEMATICAL)', url: ALADHAN_METHODS }
    ],

    liveApis: [
      {
        name: 'AlAdhan gToH',
        url: 'https://api.aladhan.com/v1/gToH/{DD-MM-YYYY}?calendarMethod=UAQ',
        purpose: 'Gregorian → Hijri for one day. Response: {code,status,data:{hijri:{date:"DD-MM-YYYY",day,weekday:{en,ar},month:{number,en,ar,days},year,designation,holidays[],adjustedHolidays[],method},gregorian:{date,day,weekday:{en},month:{number,en},year,...}}}',
        verified: 'Response shape confirmed 2026-12-20 (20-12-2026 → 11-07-1448, month.days=30, method UAQ).'
      },
      {
        name: 'AlAdhan hToG',
        url: 'https://api.aladhan.com/v1/hToG/{DD-MM-YYYY}?calendarMethod=UAQ',
        purpose: 'Hijri → Gregorian for one day (same response shape as gToH).'
      },
      {
        name: 'AlAdhan hToGCalendar',
        url: 'https://api.aladhan.com/v1/hToGCalendar/{hijriMonth}/{hijriYear}?calendarMethod=UAQ',
        purpose: 'Whole Hijri month as array of {hijri,gregorian} day objects — best for checking month start/length. Confirmed: 9/1448 → 08-02-2027 … 08-03-2027 (matches Intl Umm al-Qura).'
      },
      {
        name: 'AlAdhan gToHCalendar',
        url: 'https://api.aladhan.com/v1/gToHCalendar/{gregMonth}/{gregYear}?calendarMethod=UAQ',
        purpose: 'Whole Gregorian month with Hijri equivalents.'
      },
      {
        name: 'AlAdhan islamicHolidaysByHijriYear',
        url: 'https://api.aladhan.com/v1/islamicHolidaysByHijriYear/{hijriYear}?calendarMethod=UAQ',
        purpose: 'Islamic holy days (Ashura, Ramadan, Eids, Arafah…) for a Hijri year.'
      },
      {
        name: 'AlAdhan calendar methods',
        url: 'https://api.aladhan.com/v1/islamicCalendar/methods',
        purpose: 'Lists methods. UAQ = pure Umm al-Qura; HJCoSA = Umm al-Qura adjusted by Saudi Supreme Judicial Council sightings for Muharram, Ramadan, Shawwal, Dhul-Hijjah (best for "official announced" dates).'
      }
    ],
    liveApiNotes: 'AlAdhan is free/no key. CORS: AlAdhan is widely used directly from browsers (Access-Control-Allow-Origin:*), but this could NOT be re-verified from the research sandbox (host blocked) — treat live calls as optional enhancement with graceful fallback to Intl umalqura. Recommended use: fetch hToGCalendar with calendarMethod=HJCoSA for months 1/9/10/12 of the displayed year and derive monthOffsets when it differs from UAQ.',

    /* ---------------- School calendars (Ministry of Education, general education) ---------------- */
    /* Since 1447 the MoE returned to TWO semesters (Council of Ministers, 5 Aug 2025). */
    schoolCalendars: {
      '1446': {
        label: 'العام الدراسي 1446هـ (نهايته فقط) — 2024-2025',
        labelEn: 'Academic year 1446 (end only)',
        terms: [],
        holidays: [
          H('2025-06-27', '2025-08-23', 'إجازة نهاية العام الدراسي', 'End-of-year (summer) break', 'school', MOE_CAL,
            { confidence: 'high', note: 'Last school day Thu 2025-06-26 (1 Muharram 1447); 1447 year starts Sun 2025-08-24. Ref PDF also shades 2025-06-26.' })
        ]
      },

      '1447': {
        label: 'العام الدراسي 1447هـ — 2025-2026 (فصلان دراسيان)',
        labelEn: 'Academic year 1447 AH — 2025-2026 (two semesters)',
        semesters: 2,
        source: MOE_CAL,
        staffReturn: [
          { date: '2025-08-12', ar: 'عودة الإداريين والمشرفين', en: 'Admin staff & supervisors return', source: MOE_CAL },
          { date: '2025-08-17', ar: 'عودة المعلمين', en: 'Teachers return', source: MOE_CAL }
        ],
        terms: [
          { start: '2025-08-24', end: '2026-01-08', label: 'الفصل الدراسي الأول', labelEn: 'Semester 1', source: MOE_CAL, confidence: 'high' },
          { start: '2026-01-18', end: '2026-06-25', label: 'الفصل الدراسي الثاني', labelEn: 'Semester 2', source: MOE_CAL, confidence: 'high' }
        ],
        regionalNote: 'Makkah, Madinah, Jeddah, Taif: summer extended, classes started 8 Rabi I 1447 (2025-08-31).',
        holidays: [
          H('2025-09-23', '2025-09-23', 'إجازة اليوم الوطني', 'National Day holiday', 'school', MOE_CAL, { confidence: 'high', tag: 'national' }),
          H('2025-10-12', '2025-10-12', 'إجازة إضافية', 'Additional holiday', 'school', MOE_CAL, { confidence: 'high' }),
          H('2025-11-21', '2025-11-29', 'إجازة الخريف', 'Autumn break', 'school', SV_1447, { confidence: 'high', note: 'Start 30 Jumada I (MOE); end 8 Jumada II.' }),
          H('2025-12-11', '2025-12-14', 'إجازة مطولة (إضافية)', 'Long weekend (additional holiday)', 'school', OKAZ_DEC, { confidence: 'high', note: 'Thu–Sun, all regions. MOE lists start 20 Jumada II.' }),
          H('2026-01-09', '2026-01-17', 'إجازة منتصف العام الدراسي', 'Mid-year break', 'school', SV_1447, { confidence: 'high', note: '20–28 Rajab 1447.' }),
          H('2026-02-22', '2026-02-22', 'إجازة يوم التأسيس', 'Founding Day holiday', 'school', MOE_CAL, { confidence: 'high', tag: 'founding' }),
          H('2026-03-06', '2026-03-28', 'إجازة عيد الفطر (المدارس)', 'Eid al-Fitr break (schools)', 'school', SHB_1447, { confidence: 'high', note: '17 Ramadan – 9 Shawwal 1447; return Sun 2026-03-29. Includes Flag Day 11 Mar.' }),
          H('2026-05-22', '2026-06-01', 'إجازة عيد الأضحى (المدارس)', 'Eid al-Adha break (schools)', 'school', SV_1447, { confidence: 'high', note: '5–15 Dhul-Hijjah 1447; same as government.' }),
          H('2026-06-26', '2026-08-22', 'إجازة نهاية العام الدراسي', 'End-of-year (summer) break', 'school', MOE_CAL, { confidence: 'high', note: 'Last day Thu 2026-06-25 (10 Muharram 1448); 1448 starts 2026-08-23.' }),

          /* Government-sector Eid holidays (light blue in reference PDF) */
          H('2026-03-13', '2026-03-24', 'إجازة عيد الفطر (القطاع الحكومي)', 'Eid al-Fitr holiday (government)', 'eid', OKAZ_FITR_MOH,
            { confidence: 'high', sector: 'government', note: 'From end of work Thu 23 Ramadan (2026-03-12) to end of Tue 5 Shawwal; return Wed 2026-03-25 (per HRSD circular as relayed by MoH/Okaz).' }),
          H('2026-05-22', '2026-06-01', 'إجازة عيد الأضحى (القطاع الحكومي)', 'Eid al-Adha holiday (government)', 'eid', OKAZ_ADHA,
            { confidence: 'high', sector: 'government', note: 'From end of work Thu 4 Dhul-Hijjah (2026-05-21), 11 days; return Tue 16 Dhul-Hijjah (2026-06-02).' })
        ],
        privateSector: [
          H('2026-03-19', '2026-03-22', 'إجازة عيد الفطر (القطاع الخاص)', 'Eid al-Fitr holiday (private sector)', 'eid', GULF_FITR_PVT,
            { confidence: 'medium', note: 'From end of work Wed 29 Ramadan (2026-03-18), 4 days per Labour Law exec. regs art. 24; end date inferred.' }),
          H('2026-05-26', '2026-05-29', 'إجازة عيد الأضحى (القطاع الخاص)', 'Eid al-Adha holiday (private sector)', 'eid', OKAZ_ADHA,
            { confidence: 'medium', note: 'From 9 Dhul-Hijjah, 4 days.' })
        ]
      },

      '1448': {
        label: 'العام الدراسي 1448هـ — 2026-2027 (فصلان دراسيان)',
        labelEn: 'Academic year 1448 AH — 2026-2027 (two semesters)',
        semesters: 2,
        source: MOE_CAL,
        staffReturn: [
          { date: '2026-08-11', ar: 'عودة الإداريين والمشرفين', en: 'Admin staff & supervisors return', source: MOE_CAL },
          { date: '2026-08-16', ar: 'عودة المعلمين', en: 'Teachers return', source: MOE_CAL }
        ],
        terms: [
          { start: '2026-08-23', end: '2027-01-07', label: 'الفصل الدراسي الأول', labelEn: 'Semester 1', source: MOE_CAL, confidence: 'high', note: 'Mid-year break starts Fri 2027-01-08; Thu 2027-01-07 is an extra holiday in most regions, so last class day there is Wed 2027-01-06.' },
          { start: '2027-01-17', end: '2027-06-24', label: 'الفصل الدراسي الثاني', labelEn: 'Semester 2', source: MOE_CAL, confidence: 'high' }
        ],
        regionalNote: 'Extra holidays differ by region. Makkah, Madinah, Jeddah, Taif: only 2026-10-25. Taif started 2026-08-30.',
        holidays: [
          H('2026-09-23', '2026-09-26', 'إجازة اليوم الوطني', 'National Day holiday', 'school', AJEL_1448, { confidence: 'high', tag: 'national', note: '12–15 Rabi II 1448 (4 days).' }),
          H('2026-10-25', '2026-10-25', 'إجازة إضافية', 'Additional holiday', 'school', OKAZ_1448X, { confidence: 'high', regions: 'all' }),
          H('2026-11-20', '2026-11-28', 'إجازة الخريف', 'Autumn break', 'school', AJEL_1448, { confidence: 'high', note: '10–18 Jumada II 1448.' }),
          H('2026-11-29', '2026-11-29', 'إجازة إضافية', 'Additional holiday', 'school', OKAZ_1448X, { confidence: 'high', regions: 'most (not Makkah/Madinah/Jeddah/Taif)' }),
          H('2027-01-07', '2027-01-07', 'إجازة إضافية', 'Additional holiday', 'school', SABQ_1448, { confidence: 'high', regions: 'most (not Makkah/Madinah/Jeddah/Taif)' }),
          H('2027-01-08', '2027-01-16', 'إجازة منتصف العام الدراسي', 'Mid-year break', 'school', AJEL_1448, { confidence: 'high', note: '30 Rajab – 8 Shaban 1448.' }),
          H('2027-02-19', '2027-02-22', 'إجازة يوم التأسيس', 'Founding Day holiday', 'school', AJEL_1448, { confidence: 'high', tag: 'founding', note: '12–15 Ramadan 1448.' }),
          H('2027-02-26', '2027-03-13', 'إجازة عيد الفطر (المدارس)', 'Eid al-Fitr break (schools)', 'school', AJEL_EID_1448, { confidence: 'high', note: '19 Ramadan – 5 Shawwal 1448 (16 days); includes Flag Day 11 Mar.' }),
          H('2027-04-11', '2027-04-11', 'إجازة إضافية', 'Additional holiday', 'school', OKAZ_1448X, { confidence: 'high', regions: 'most (not Makkah/Madinah/Jeddah/Taif)' }),
          H('2027-05-07', '2027-05-22', 'إجازة عيد الأضحى (المدارس)', 'Eid al-Adha break (schools)', 'school', AJEL_EID_1448, { confidence: 'high', note: '1–16 Dhul-Hijjah 1448 (16 days). One page FAQ says ends 15 DhH.' }),
          H('2027-06-25', '2027-08-21', 'إجازة نهاية العام الدراسي', 'End-of-year (summer) break', 'school', MOE_CAL, { confidence: 'high', note: 'Last day Thu 2027-06-24 (19 Muharram 1449); 1449 starts 2027-08-22.' })
          /* Government Eid 1448 not yet announced → engine uses eidRules fallback. */
        ]
      },

      '1449': {
        label: 'العام الدراسي 1449هـ — 2027-2028',
        labelEn: 'Academic year 1449 AH — 2027-2028 (only start announced)',
        semesters: 2,
        source: MOE_CAL,
        partial: true,
        staffReturn: [
          { date: '2027-08-10', ar: 'عودة الإداريين والمشرفين', en: 'Admin staff & supervisors return', source: MOE_CAL },
          { date: '2027-08-15', ar: 'عودة المعلمين', en: 'Teachers return', source: MOE_CAL }
        ],
        terms: [
          { start: '2027-08-22', end: null, label: 'بداية العام الدراسي', labelEn: 'School year starts', source: MOE_CAL, confidence: 'high', note: '20 Rabi I 1449. Holidays not yet published in detail.' }
        ],
        holidays: []
      },

      '1450': {
        label: 'العام الدراسي 1450هـ — 2028-2029',
        labelEn: 'Academic year 1450 AH (start only, per 4-year roadmap)',
        partial: true,
        terms: [
          { start: '2028-08-20', end: null, label: 'بداية العام الدراسي', labelEn: 'School year starts', source: GULF_2SEM, confidence: 'medium', note: '29 Rabi I 1450 per roadmap; Gregorian computed from Umm al-Qura. Includes a dedicated spring break (dates not given).' }
        ],
        holidays: []
      }
    },

    /* ---------------- Fallback rules (years without data) ---------------- */
    eidRules: {
      /* Government / civil-service sector (exec. regs of the Civil Service HR system, art. 127; art. 128: a single
         working day between two holidays also becomes a holiday). 1447 check: Fitr 25 Ram=Sat 14 Mar → extended back to
         Fri 13 Mar … 5 Shawwal Tue 24 Mar ✔; Adha 5 DhH=Fri 22 May … 15 DhH Mon 1 Jun ✔. */
      fitr: { fromHijri: [9, 25], toHijri: [10, 5], extendToAdjacentWeekend: true, ar: 'إجازة عيد الفطر', en: 'Eid al-Fitr holiday', sector: 'government', source: CAPSULAA, confidence: 'medium' },
      adha: { fromHijri: [12, 5], toHijri: [12, 15], extendToAdjacentWeekend: true, ar: 'إجازة عيد الأضحى', en: 'Eid al-Adha holiday', sector: 'government', source: CAPSULAA, confidence: 'medium' },
      privateSector: {
        fitr: { fromHijri: [9, 30], days: 4, note: 'Starts day after 29 Ramadan (i.e. 30 Ramadan or 1 Shawwal); Labour Law exec. regs art. 24.', source: GULF_FITR_PVT },
        adha: { fromHijri: [12, 9], days: 4, note: 'Starts Day of Arafah.', source: OKAZ_ADHA },
        nationalDay: 1, foundingDay: 1
      }
    },

    /* Optional fallback for school breaks in years with no data (approximate pattern of 1447/1448). */
    schoolRules: {
      note: 'Approximation only — use when schoolCalendars has nothing for a date. Show as "تقديري / estimated".',
      eidFitrBreak: { fromHijri: [9, 19], toHijri: [10, 5], snapToWeekend: true },
      eidAdhaBreak: { fromHijri: [12, 1], toHijri: [12, 16], snapToWeekend: true },
      summerBreak: { from: 'day after last Thursday of June', to: 'Saturday before ~3rd-4th Sunday of August' }
    },

    /* ---------------- Salary (government) ---------------- */
    salary: {
      day: 27,
      rule: 'Gregorian 27th. If Friday → Thursday 26th; if Saturday → Sunday 28th. Ministry of Finance annual schedule can override (e.g. holidays).',
      ar: 'رواتب الموظفين', en: 'Government salaries',
      source: AJEL_SALARY,
      officialSchedule: MOF_PAYROLL,
      confidence: 'high',
      /* Exceptions from the MoF schedule (YYYY-MM → ISO date) */
      overrides: {
        '2026-05': { date: '2026-05-24', note: '27 May 2026 = Eid al-Adha (10 DhH); paid Sun 24 May. Ref PDF agrees.', source: AJEL_SALARY }
      },
      schedule2026: ['2026-01-27', '2026-02-26', '2026-03-26', '2026-04-27', '2026-05-24', '2026-06-28', '2026-07-27', '2026-08-27', '2026-09-27', '2026-10-27', '2026-11-26', '2026-12-27']
    },

    /* ---------------- Fixed Gregorian national days ---------------- */
    fixed: [
      { month: 2, day: 22, key: 'founding', ar: 'يوم التأسيس', en: 'Founding Day', holiday: true, since: 2022,
        note: 'Royal order Jan 2022; official public holiday (public & private).', source: FOUNDING_BALADY, source2: FOUNDING_TAD },
      { month: 3, day: 11, key: 'flag', ar: 'يوم العلم', en: 'Flag Day', holiday: false, since: 2023,
        note: 'Royal order 1 Mar 2023; commemorative day, not a public holiday.', source: FLAG_MOE, source2: FLAG_HB },
      { month: 9, day: 23, key: 'national', ar: 'اليوم الوطني', en: 'National Day', holiday: true,
        note: 'Official public holiday (1 day; schools sometimes get a longer break, e.g. 4 days in 1448).', source: MOE_CAL }
    ],

    /* ---------------- Hijri events (labels) ---------------- */
    hijriEvents: [
      { hm: 1, hd: 1, key: 'hijriNewYear', ar: 'رأس السنة الهجرية', en: 'Islamic New Year' },
      { hm: 1, hd: 10, key: 'ashura', ar: 'يوم عاشوراء', en: 'Ashura' },
      { hm: 9, hd: 1, key: 'ramadanStart', ar: 'بداية شهر رمضان', en: 'Start of Ramadan' },
      { hm: 10, hd: 1, key: 'eidFitr', ar: 'عيد الفطر', en: 'Eid al-Fitr' },
      { hm: 12, hd: 8, key: 'tarwiyah', ar: 'يوم التروية', en: 'Day of Tarwiyah (Hajj begins)' },
      { hm: 12, hd: 9, key: 'arafah', ar: 'يوم عرفة', en: 'Day of Arafah' },
      { hm: 12, hd: 10, key: 'eidAdha', ar: 'عيد الأضحى', en: 'Eid al-Adha' },
      { hm: 12, hd: 11, key: 'tashreeq1', ar: 'أول أيام التشريق', en: '1st Day of Tashreeq' },
      { hm: 12, hd: 12, key: 'tashreeq2', ar: 'ثاني أيام التشريق', en: '2nd Day of Tashreeq' },
      { hm: 12, hd: 13, key: 'tashreeq3', ar: 'ثالث أيام التشريق', en: '3rd Day of Tashreeq (Hajj ends)' }
    ]
  };

  if (typeof window !== 'undefined') window.CAL_DATA = CAL_DATA;
  if (typeof module !== 'undefined' && module.exports) module.exports = CAL_DATA;
})();
