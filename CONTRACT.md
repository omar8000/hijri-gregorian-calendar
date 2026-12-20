# Hijri/Gregorian calendar web app — shared contract

Reference design: Hijri 1447 PDF (images at /home/claude/ref/ar-1.png, en-1.png, arzoomR-1.png).
Final product: ONE self-contained file /home/claude/cal/index.html (inline CSS+JS, no build step, no external libs except optional Google Fonts).
RTL Arabic by default, English optional.

## Files
- /home/claude/cal/engine.js      — pure calendar engine (no DOM). Exposes `window.CalEngine` (also `module.exports` for node tests).
- /home/claude/cal/data.js        — `window.CAL_DATA` = curated data (school calendar, holiday rules) researched from official sources.
- /home/claude/cal/ui.html        — UI shell (HTML+CSS+JS) that loads engine.js and data.js via <script src>. Integration inlines them later.
- /home/claude/cal/tests/         — node tests for engine.

## Calendar source
Umm al-Qura via `Intl.DateTimeFormat('en-u-ca-islamic-umalqura')` (verified: 1 Muharram 1447 = 2025-06-26, 1 Ramadan 1447 = 2026-02-18, 1 Shawwal = 2026-03-20, 1 Muharram 1448 = 2026-06-16).
Work in UTC-noon dates to avoid TZ bugs. Per-month user offsets (-2..+2 days) shift a Hijri month start (for moon-sighting corrections); later months follow.

## Engine API
```js
CalEngine.buildYear(year, opts) -> Year
// opts = { mode:'hijri'|'gregorian', monthOffsets:{ "1447-9": 1, ... }, salaryDay:27,
//          weekend:[5,6] /*0=Sun*/, data: CAL_DATA }
Year = {
  mode, year, label /* e.g. "2025-2026" for hijri mode, "1447-1448" for gregorian mode */,
  months: [ Month x12 ]
}
Month = {
  index /*1..12*/, year, nameKey /* e.g. 'h9' or 'g3' */,
  startWeekday /*0=Sun..6=Sat*/, length,
  spans: [ {cal:'g'|'h', month, year}, ... ]  // the secondary-calendar months this month overlaps (1-2, rarely 3)
  days: [ Day ]
}
Day = {
  d /*primary day number*/, sd /*secondary day number*/, sm, sy /*secondary month/year*/,
  iso:'YYYY-MM-DD' (gregorian), hy,hm,hd, gy,gm,gd, weekday,
  secParity: 0|1   // alternates each secondary month -> colors blue/red like the PDF
  tags: subset of ['weekend','school','eid','salary','national','founding','flag','today']
  season: 'winter'|'spring'|'summer'|'autumn', seasonStart: boolean,
  events: [ {key, ar, en} ]   // human-readable labels (Ramadan start, Arafah, Eid, Ashura, National Day, school term start...)
}
CalEngine.hijriOf(date) / CalEngine.gregOf(hy,hm,hd,opts) / CalEngine.today()
CalEngine.seasonsFor(gYear) -> {spring:iso, summer:iso, autumn:iso, winter:iso}  // Meeus equinox/solstice, Riyadh local date (UTC+3)
CalEngine.names = { h:{ar:[...12], arAlt:[...], en:[...]}, g:{ar:[...], arLevant:[...], arMaghreb:[...], en:[...]}, wd:{ar:[...7], en:[...7]} }
CalEngine.digits(n, style)  // style 'arab' (٠١٢) | 'latn'
```

## Rules observed in the PDF (must reproduce)
- Weekend Fri+Sat → 'weekend' (yellow).
- Salary: Gregorian day 27; if Friday → Thursday 26; if Saturday → Sunday 28 (gray). Saudi govt: verify; PDF confirms (Jun-27-2025 Fri→26, Dec-27-2025 Sat→28, Sep-27-2025 Sat→28, Feb-27-2026 Fri→26).
- Founding Day Feb 22 (dark red #8B2E2E), Flag Day Mar 11 (green), National Day Sep 23 (teal).
- Eid holidays (light blue #dbe7f3) and school holidays (peach #fcd9bf): from CAL_DATA when available for that year, else rule-based fallback.
- Season colored bar under each month row: summer red, autumn #f5c400, winter blue, spring green; changes at season start day.
- Secondary (Gregorian) day numbers alternate blue/red per Gregorian month; month label column shows both spanned months in matching colors.

## data.js shape
```js
window.CAL_DATA = {
  sources: [{title, url}],
  updated: 'YYYY-MM-DD',
  schoolCalendars: { "1447": { label, terms:[{start:iso,end:iso,label}], holidays:[{start:iso,end:iso,ar,en,kind:'school'|'eid'}] }, "1448": {...} },
  eidRules: { fitr:{fromHijri:[9,25or so], toHijri:[10,x]}, adha:{...} },  // fallback for years with no data
  fixed: [ {month:2, day:22, key:'founding', ar:'يوم التأسيس', en:'Founding Day'}, ... ],
  hijriEvents: [ {hm:1,hd:10,key:'ashura',ar:'عاشوراء',en:'Ashura'}, {hm:9,hd:1,...}, {hm:12,hd:9,'arafah'}, ... ]
}
```
