import re
ui=open('ui.html',encoding='utf-8').read()
for name in ('engine.js','data.js'):
    code=open(name,encoding='utf-8').read().replace('</script','<\\/script')
    pat=re.compile(r'<script\s+src=["\']'+re.escape(name)+r'["\'][^>]*>\s*</script>')
    assert pat.search(ui), name
    ui=pat.sub(lambda m:'<script>\n'+code+'\n</script>',ui,count=1)
meta='<meta name="claude:search" content="Interactive Hijri and Gregorian calendar based on the official Umm al-Qura calculation. Years scroll continuously, each with weekends, Saudi holidays, school breaks, Eid holidays, salary days and seasons colored, plus a swipeable month view on phones and an upcoming-events list. Settings change language, numerals, month names, week start and month adjustments. Also known as a Saudi calendar, Hijri calendar or year planner.">'
if 'claude:search' not in ui:
    ui=ui.replace('<title>التقويم الهجري والميلادي</title>','<title>التقويم الهجري والميلادي</title>\n'+meta,1)
open('index.html','w',encoding='utf-8').write(ui)
print(len(ui))
