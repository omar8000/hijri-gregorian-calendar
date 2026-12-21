import asyncio, json, subprocess
from playwright.async_api import async_playwright
from pypdf import PdfReader
URL='file:///home/claude/cal/index.html'
OUT='/home/claude/cal/shots/'
CUST=[{"id":"t1","name":"رحلة العائلة","color":"#8338ec","start":"2026-12-24","days":5}]
NOTES={"2026-12-30":"اجتماع مهم","2027-01-05":"موعد"}
NCOL={"2026-12-30":"#2a9d8f"}
def init(settings):
    return ("localStorage.setItem('hgcal.install.v1','never');localStorage.setItem('hgcal.rotated.v1','1');"
      f"localStorage.setItem('hgcal.settings.v1',{json.dumps(json.dumps(settings))});"
      f"localStorage.setItem('hgcal.custom.v1',{json.dumps(json.dumps(CUST))});"
      f"localStorage.setItem('hgcal.notes.v1',{json.dumps(json.dumps(NOTES))});"
      f"localStorage.setItem('hgcal.notecolors.v1',{json.dumps(json.dumps(NCOL))});")
CASES=[
 ('d1600-dark',1600,900,False,{'theme':'dark'}),
 ('l844-dark',844,390,True,{'theme':'dark'}),
 ('p390-light',390,844,True,{'theme':'light'}),
 ('en-greg-1366',1366,768,False,{'lang':'en','numH':'latn','mode':'gregorian','theme':'light'}),
 ('cont-dark-1600',1600,900,False,{'theme':'dark','oneYear':False}),
 ('p390-dark-cont',390,844,True,{'theme':'dark','oneYear':False}),
]
async def main():
    errs=[]; res=[]
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for name,w,h,mob,st in CASES:
            ctx=await b.new_context(viewport={'width':w,'height':h},is_mobile=mob,has_touch=mob,device_scale_factor=2 if mob else 1)
            await ctx.add_init_script(init(st))
            await ctx.route('**/*', lambda r: r.abort() if r.request.url.startswith('http') else r.continue_())
            pg=await ctx.new_page()
            pg.on('pageerror',lambda e,n=name: errs.append(n+': '+str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(1200)
            before=await pg.evaluate("[document.documentElement.getAttribute('data-theme'),document.documentElement.className,document.querySelector('meta[name=theme-color]').content,scrollY]")
            # open preview via visible print button (or settings shortcut)
            btn=pg.locator('[data-act="print"]:visible')
            if await btn.count(): await btn.first.click()
            else:
                await pg.evaluate("document.querySelector('[data-act=settings]:not(.ovf)')?.click() || document.querySelectorAll('[data-act=settings]')[1]?.click()")
                await pg.wait_for_timeout(400)
                await pg.locator('.scut[data-act="print"], [data-act="print"]:visible').first.click()
            await pg.wait_for_timeout(500)
            info=await pg.evaluate("""(()=>{const s=document.getElementById('psheet');const r=document.querySelector('.pvpage').getBoundingClientRect();
              return {theme:document.documentElement.getAttribute('data-theme'),cls:document.documentElement.className,W:s.offsetWidth,H:s.offsetHeight,
              tr:s.style.transform,page:[r.width,r.height],months:s.querySelectorAll('.mlabel').length,cust:s.querySelectorAll('.cu').length,lgc:s.querySelectorAll('.lgi.cust').length}})()""")
            await pg.screenshot(path=OUT+f'v11-{name}-preview.png')
            pdf=OUT+f'v11-{name}.pdf'
            await pg.pdf(path=pdf,format='A4',landscape=True,print_background=True,prefer_css_page_size=True)
            # close & check restore
            await pg.keyboard.press('Escape'); await pg.wait_for_timeout(200)
            after=await pg.evaluate("[document.documentElement.getAttribute('data-theme'),document.documentElement.className,document.querySelector('meta[name=theme-color]').content,scrollY]")
            # Ctrl+P path without preview
            pdf2=OUT+f'v11-{name}-direct.pdf'
            await pg.pdf(path=pdf2,format='A4',landscape=True,print_background=True,prefer_css_page_size=True)
            after2=await pg.evaluate("[document.documentElement.getAttribute('data-theme'),document.documentElement.className]")
            for f in (pdf,pdf2):
                r=PdfReader(f); mb=r.pages[0].mediabox
                res.append((f.split('/')[-1],len(r.pages),round(float(mb.width)),round(float(mb.height))))
                subprocess.run(['pdftoppm','-png','-r','80','-singlefile',f,f[:-4]])
            print(name,'before',before,'\n   preview',info,'\n   after',after,'\n   afterDirect',after2)
            await ctx.close()
        await b.close()
    for r in res: print(r)
    print('ERRORS',errs)
asyncio.run(main())
