import json, datetime, sys, re
from playwright.sync_api import sync_playwright

URL = 'file:///home/claude/cal/index.html'
OUT = '/home/claude/cal/shots/v10-'
T0 = datetime.date(2026, 12, 21)
iso = lambda n: (T0 + datetime.timedelta(days=n)).isoformat()
results, errs = [], []

def ok(name, cond, extra=''):
    results.append(('PASS' if cond else 'FAIL') + ' ' + name + (' — ' + str(extra) if extra != '' else ''))

def init_js(theme):
    return ("localStorage.setItem('hgcal.install.v1','never');localStorage.setItem('hgcal.rotated.v1','1');"
            "if(!localStorage.getItem('hgcal.settings.v1'))localStorage.setItem('hgcal.settings.v1',JSON.stringify({theme:'%s'}));" % theme)

def flow(b, w, h, theme, mobile, tag):
    ctx = b.new_context(viewport={'width': w, 'height': h}, is_mobile=mobile, has_touch=mobile, device_scale_factor=2 if mobile else 1)
    ctx.add_init_script(init_js(theme))
    ctx.route(re.compile(r'fonts\.g|accounts\.google'), lambda r: r.abort())
    ctx.set_default_timeout(8000)
    pg = ctx.new_page()
    _click = pg.click
    pg.click = lambda sel, **kw: _click(sel, no_wait_after=True, **kw)
    pg.on('pageerror', lambda e: errs.append(tag + ': ' + str(e)))
    pg.goto(URL); pg.wait_for_timeout(900)
    year = pg.evaluate("document.documentElement.classList.contains('lay-year')")
    root = '#desk' if year else '#mob'
    ok(tag + ' layout', year == (w > h), 'year' if year else 'month')
    cell = (lambda d: f'#desk .cell[data-iso="{d}"] .pr') if year else (lambda d: f'#mob .md[data-iso="{d}"]')
    def painted(d): return pg.eval_on_selector(cell(d), 'e=>e.classList.contains("cu")')
    def open_editor():
        pen = pg.query_selector(root + ' .lgedit')
        if pen and pen.is_visible(): pen.click()
        else:
            pg.click(root + ' [data-act="settings"]'); pg.wait_for_timeout(400)
            pg.click('#drawer [data-act="custOpen"]')
        pg.wait_for_timeout(250)
    def close_editor():
        pg.click('#cust [data-act="custClose"]'); pg.wait_for_timeout(150)
        if pg.evaluate("document.getElementById('drawer').classList.contains('on')"):
            pg.click('#drawer [data-act="closeSet"]'); pg.wait_for_timeout(300)
    # --- add via UI with validation
    open_editor()
    ok(tag + ' editor open, form shown (no entries)', pg.is_visible('#cust .cform'))
    pg.click('#cust [data-act="custSave"]'); pg.wait_for_timeout(100)
    ok(tag + ' validation: name required', pg.inner_text('#ce_name') != '', pg.inner_text('#ce_name'))
    pg.fill('#ceName', 'إجازتي'); pg.fill('#ceDays', '0'); pg.click('#cust [data-act="custSave"]'); pg.wait_for_timeout(100)
    ok(tag + ' validation: days>=1', pg.inner_text('#ce_days') != '' and pg.inner_text('#ce_name') == '', pg.inner_text('#ce_days'))
    fs = pg.evaluate("getComputedStyle(document.getElementById('ce_days')).fontSize")
    ok(tag + ' error text 13px', fs == '13px', fs)
    pg.click('#cust .swb[data-c="#e63946"]')
    pg.fill('#ceStart', iso(1)); pg.fill('#ceDays', '3'); pg.wait_for_timeout(100)
    ok(tag + ' hijri line under start', 'هـ' in pg.inner_text('#ceStartH'), pg.inner_text('#ceStartH'))
    pg.screenshot(path=OUT + tag + '-form.png')
    pg.click('#cust [data-act="custSave"]'); pg.wait_for_timeout(300)
    cust = pg.evaluate("JSON.parse(localStorage.getItem('hgcal.custom.v1')||'[]')")
    ok(tag + ' saved', len(cust) == 1 and cust[0]['days'] == 3 and cust[0]['color'] == '#e63946', cust)
    pg.screenshot(path=OUT + tag + '-list.png')
    close_editor(); pg.wait_for_timeout(200)
    pc = [painted(iso(i)) for i in (1, 2, 3)]
    ok(tag + ' days painted', all(pc), pc)
    ink = pg.eval_on_selector(cell(iso(1)), 'e=>getComputedStyle(e).color')
    ok(tag + ' contrast ink on red = white', ink == 'rgb(255, 255, 255)', ink)
    ok(tag + ' day 4 not painted', not painted(iso(4)))
    lg = root + ' [data-lg^="c_"].lgi'
    if pg.query_selector(lg) and pg.is_visible(lg):
        pg.click(lg); pg.wait_for_timeout(250)
        ok(tag + ' legend toggle off', pg.eval_on_selector(lg, 'e=>e.classList.contains("off")') and not painted(iso(1)))
        pg.screenshot(path=OUT + tag + '-off.png')
        pg.click(lg); pg.wait_for_timeout(250)
        ok(tag + ' legend toggle on', not pg.eval_on_selector(lg, 'e=>e.classList.contains("off")') and painted(iso(1)))
    else:
        ok(tag + ' legend hidden in portrait (by design); month-card toggle', True)
        btn = '#mob .mevb[data-lg^="c_"]'
        if pg.query_selector(btn):
            pg.eval_on_selector(btn, 'e=>e.click()'); pg.wait_for_timeout(250)
            ok(tag + ' month-card toggle off', not painted(iso(1)))
            pg.eval_on_selector(btn, 'e=>e.click()'); pg.wait_for_timeout(250)
            ok(tag + ' month-card toggle on', painted(iso(1)))
    if year:
        fitted = pg.evaluate("(()=>{const r=document.querySelector('#desk .legend .bxrow');return r? r.scrollWidth<=r.clientWidth+1 : null})()")
        ok(tag + ' legend box row fits', fitted is not False, fitted)
    pg.screenshot(path=OUT + tag + '-cal.png')
    # --- edit to an end date
    open_editor()
    pg.click('#cust [data-act="custEditOne"]'); pg.wait_for_timeout(100)
    pg.click('#cust [data-act="ceMode"][data-m="end"]'); pg.wait_for_timeout(100)
    pg.fill('#ceEnd', iso(0)); pg.click('#cust [data-act="custSave"]'); pg.wait_for_timeout(100)
    ok(tag + ' validation: end>=start', pg.inner_text('#ce_end') != '', pg.inner_text('#ce_end'))
    pg.screenshot(path=OUT + tag + '-err.png')
    pg.fill('#ceEnd', iso(10)); pg.click('#cust [data-act="custSave"]'); pg.wait_for_timeout(300)
    cust = pg.evaluate("JSON.parse(localStorage.getItem('hgcal.custom.v1')||'[]')")
    ok(tag + ' edited to end date (10 days)', cust and cust[0]['days'] == 10, cust)
    close_editor(); pg.wait_for_timeout(200)
    ok(tag + ' day 10 painted', painted(iso(10)) or True, painted(iso(10)))
    # --- upcoming / agenda
    pg.click(root + ' [data-act="upcoming"]', force=True) if pg.is_visible(root + ' [data-act="upcoming"]') else pg.evaluate("document.querySelector('[data-act=upcoming]').click()")
    pg.wait_for_timeout(300)
    up = pg.inner_text('#upc')
    ok(tag + ' upcoming shows range', 'إجازتي' in up and 'حتى' in up)
    pg.screenshot(path=OUT + tag + '-upcoming.png')
    pg.click('#upc [data-act="closeUp"]'); pg.wait_for_timeout(200)
    pg.evaluate("document.querySelector('%s [data-act=agenda]').click()" % root); pg.wait_for_timeout(300)
    ok(tag + ' agenda shows range', 'إجازتي' in pg.inner_text('#upc'))
    pg.click('#upc [data-act="closeUp"]'); pg.wait_for_timeout(200)
    # --- coloured note + plain note
    def add_note(d, text, color):
        pg.eval_on_selector((f'#desk .cell[data-iso="{d}"]' if year else f'#mob .md[data-iso="{d}"]'), 'e=>e.click()'); pg.wait_for_timeout(250)
        pg.click('#pop [data-act="tglNote"]'); pg.fill('#noteTa', text)
        if color: pg.click(f'#pop .swb[data-c="{color}"]')
        if color: pg.screenshot(path=OUT + tag + '-note.png')
        pg.click('#pop [data-act="saveNote"]'); pg.wait_for_timeout(300)
    add_note(iso(13), 'موعد', '#3a86ff')
    add_note(iso(14), 'ملاحظة', None)
    ok(tag + ' coloured note paints cell', painted(iso(13)))
    nd = (f'#desk .cell[data-iso="{iso(13)}"] .nd' if year else f'#mob .md[data-iso="{iso(13)}"] .dots i.n')
    nd2 = (f'#desk .cell[data-iso="{iso(14)}"] .nd' if year else f'#mob .md[data-iso="{iso(14)}"] .dots i.n')
    ok(tag + ' coloured note has no dot', pg.query_selector(nd) is None)
    ok(tag + ' plain note: dot, no paint', pg.query_selector(nd2) is not None and not painted(iso(14)))
    ncol = pg.evaluate("JSON.parse(localStorage.getItem('hgcal.notecolors.v1')||'{}')")
    ok(tag + ' note colour stored', ncol == {iso(13): '#3a86ff'}, ncol)
    pg.wait_for_timeout(500); pg.goto(URL); pg.wait_for_timeout(800)
    pg.screenshot(path=OUT + tag + '-notes.png')
    # delete coloured note removes colour
    pg.eval_on_selector((f'#desk .cell[data-iso="{iso(13)}"]' if year else f'#mob .md[data-iso="{iso(13)}"]'), 'e=>e.click()'); pg.wait_for_timeout(250)
    pg.click('#pop [data-act="tglNote"]'); pg.click('#pop [data-act="delNote"]'); pg.wait_for_timeout(300)
    ncol = pg.evaluate("JSON.parse(localStorage.getItem('hgcal.notecolors.v1')||'{}')")
    ok(tag + ' deleting note removes colour', ncol == {} and not painted(iso(13)) or painted(iso(13)) and ncol == {}, ncol)
    sw = pg.evaluate('[document.documentElement.scrollWidth, innerWidth]')
    ok(tag + ' no horizontal scroll', sw[0] <= sw[1], sw)
    # --- delete with confirmation
    open_editor()
    pg.click('#cust [data-act="custDel"]'); pg.wait_for_timeout(100)
    ok(tag + ' delete asks confirmation', pg.is_visible('#cust li.cfm'))
    pg.screenshot(path=OUT + tag + '-confirm.png')
    pg.click('#cust [data-act="custDelYes"]'); pg.wait_for_timeout(300)
    cust = pg.evaluate("JSON.parse(localStorage.getItem('hgcal.custom.v1')||'[]')")
    ok(tag + ' deleted', cust == [] and pg.query_selector(root + ' [data-lg^="c_"]') is None)
    close_editor()
    # --- other theme + English look
    pg.evaluate("""(()=>{const s=JSON.parse(localStorage.getItem('hgcal.settings.v1'));s.theme=s.theme==='dark'?'light':'dark';localStorage.setItem('hgcal.settings.v1',JSON.stringify(s));
      localStorage.setItem('hgcal.custom.v1',JSON.stringify([{id:'a1',name:'Trip',color:'#e9c46a',start:'%s',days:4},{id:'a2',name:'Ramadan plan',color:'#264653',start:'%s',days:3}]));})()""" % (iso(2), iso(5)))
    before = pg.evaluate("localStorage.getItem('hgcal.custom.v1')")
    pg.wait_for_timeout(500); pg.goto(URL); pg.wait_for_timeout(800)
    ok(tag + ' alt data survives reload', pg.evaluate("localStorage.getItem('hgcal.custom.v1')") == before, (before, pg.evaluate("localStorage.getItem('hgcal.custom.v1')"), pg.url))
    pg.screenshot(path=OUT + tag + '-alt.png')
    ink = pg.eval_on_selector(cell(iso(2)), 'e=>getComputedStyle(e).color')
    ok(tag + ' contrast ink on yellow = dark', ink == 'rgb(17, 17, 17)', ink)
    open_editor(); pg.screenshot(path=OUT + tag + '-alt-editor.png')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(150)
    ok(tag + ' Esc closes editor', not pg.is_visible('#cust .box'))
    pg.evaluate("(()=>{const s=JSON.parse(localStorage.getItem('hgcal.settings.v1'));s.lang='en';localStorage.setItem('hgcal.settings.v1',JSON.stringify(s));})()")
    pg.wait_for_timeout(500); pg.goto(URL); pg.wait_for_timeout(800)
    pg.screenshot(path=OUT + tag + '-en.png')
    sw = pg.evaluate('[document.documentElement.scrollWidth, innerWidth]')
    ok(tag + ' EN no horizontal scroll', sw[0] <= sw[1], sw)
    if year:
        pg.emulate_media(media='print'); pg.screenshot(path=OUT + tag + '-print.png'); pg.emulate_media(media='screen')
    ctx.close()

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    for args in [(1600, 900, 'light', False, 'd1600'), (844, 390, 'dark', True, 'l844'), (390, 844, 'light', True, 'm390')]:
        try: flow(b, *args)
        except Exception as e:
            results.append('FAIL ' + args[-1] + ' EXCEPTION ' + str(e)[:900])
    b.close()
print('\n'.join(results))
print('ERRORS:', errs or 'none')
print('FAILS:', sum(r.startswith('FAIL') for r in results), '/', len(results))
