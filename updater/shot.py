import sys,json
from playwright.sync_api import sync_playwright
url,prefix=sys.argv[1],sys.argv[2]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for name,ctx in (('phone',dict(**p.devices['iPhone 13'])),('desktop',dict(viewport={'width':1360,'height':900}))):
        c=b.new_context(**ctx); pg=c.new_page(); errs=[]
        pg.on('pageerror',lambda e:errs.append(str(e))); pg.on('console',lambda m:m.type=='error' and errs.append(m.text))
        pg.goto(url,wait_until='networkidle'); pg.wait_for_timeout(5000)
        t=lambda s:pg.text_content(s)
        print(name,json.dumps({k:t('#'+k) for k in ['usd','sol','pct','mode','livetxt','pnl-sol','day-sol']}|{'tl':len(pg.query_selector_all('.tl-item')),'sg':len(pg.query_selector_all('.sg')),'chart':bool(pg.query_selector('#chart svg')),'overflowX':pg.evaluate('document.documentElement.scrollWidth>document.documentElement.clientWidth'),'errs':errs}))
        pg.screenshot(path=f'{prefix}-{name}.png',full_page=True); c.close()
    b.close()
