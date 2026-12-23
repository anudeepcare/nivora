"""Run with Python Playwright, after installing Chromium. Run from the repo root.
AURYN_ENABLE_PREVIEW=true npm run dev -- --hostname 127.0.0.1 --port 3196
python scripts/verify-responsive.py
Writes a local, machine-readable audit. Preview uses illustrative data only.
"""
import json, os, re, time
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:' + str(int(os.getenv('PORT', '3196')))
OUT = Path(os.getenv('AUDIT_DIR', 'responsive-results'))
OUT.mkdir(parents=True, exist_ok=True)
routes = re.findall(r'^        "(/[^"]*)",', Path('scripts/verify-edge-browser.mjs').read_text().split('for (const route of [')[1].split(']) {')[0], re.M)
assert len(routes) >= 30
sections = dict(Snapshot='Atlas', Financials='Business', Analysts='Analysts', Pace='Pace',
                Valuation='Scenarios', Technicals='Technicals', Thesis='Ownership',
                News='Events', Advanced='Indicators', Options='Options')
audit = r"""() => {
 const errors = [], root = document.documentElement, main = document.querySelector('main') || document.body;
 const visible = e=>e.getClientRects().length && e.clientWidth && getComputedStyle(e).visibility==='visible';
 if (root.scrollWidth>innerWidth+1 || main.scrollWidth>main.clientWidth+2) errors.push('page overflow');
 if (!main.innerText.trim() || /\b(NaN|Infinity)\b|Application error:|This page could not be found/.test(main.innerText)) errors.push('invalid content');
 const targets = '[data-company-mast], [data-watch-tools], [data-watch-price], [data-holding-row], [aria-label="Portfolio holdings"]>li, [data-levels] dl>div, [aria-label="Monthly Pace readings"] button, .technical-desk-groups dl>div, .coverage-grid .source-row, [aria-label="Contract activity list"] summary, [aria-label="Company metric tape"]>button';
 let seen=0;
 for (const e of main.querySelectorAll(targets)) {
  if (!visible(e)) continue;
  seen++;
  const b=e.getBoundingClientRect();
  if (b.left < -2 || b.right>innerWidth+2 || e.scrollWidth>e.clientWidth+2) errors.push('clipped '+e.innerText.slice(0,32));
 }
 for (const sel of ['[data-watch-price] strong','[aria-label="Position metrics"]>div:nth-child(2)','[aria-label="Position metrics"]>div:nth-child(3)','[data-levels] dd:first-of-type','[aria-label="Contract activity list"] summary strong']) {
  const edges=[...main.querySelectorAll(sel)].filter(visible).map(e=>e.getBoundingClientRect().right);
  if(edges.length>1 && Math.max(...edges)-Math.min(...edges)>2)errors.push('alignment '+sel);
 }
 for(const row of main.querySelectorAll('[data-watch-tools], [aria-label="Watchlist actions"], [aria-label="Position metrics"], [aria-label="Select context dataset"]')){
  const boxes=[...row.children].filter(visible).map(e=>e.getBoundingClientRect());
  if(boxes.some((a,i)=>boxes.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)))errors.push('overlapping controls');
 }
 return {errors,seen,title:main.querySelector('h1')?.innerText||document.title};
}"""
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('AURYN_CHROMIUM_PATH'),args=['--disable-dev-shm-usage'])
    def resize(width):
        page.set_viewport_size({'width':width,'height':874 if width<768 else 980})
    def scan(name):
        for w in (320,375,402,430,768,1024,1440,2048):
            resize(w)
            for mode in ('light','dark'):
                page.emulate_media(color_scheme=mode)
                page.wait_for_function("m=>document.documentElement.dataset.theme===m && document.documentElement.style.colorScheme===m",arg=mode)
                page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
                item=page.evaluate(audit)
                if page.evaluate('document.documentElement.dataset.theme')!=mode:
                    item['errors'].append('theme reset')
                item['errors']+=faults[:]
                faults.clear()
                results.append(dict(view=name,width=w,theme=mode,**item))
                if item['errors']:print(name,w,mode,item['errors'],flush=True)
                if os.getenv('CAPTURE') and w in (402,1440):
                    page.screenshot(path=str(OUT/(name.replace('/','_')+str(w)+mode+'.png')))
    for route in routes:
        name=route
        page=browser.new_page(reduced_motion='reduce')
        page.add_init_script("localStorage.setItem('auryn-product-theme','system')")
        page.set_default_timeout(8000)
        faults=[]
        page.on('pageerror', lambda e:faults.append(str(e)[:160]))

        try:
            resize(1440)
            response=page.goto(BASE+route,wait_until='domcontentloaded',timeout=90000)
            if not response.ok:raise ValueError(response.status)
            page.wait_for_load_state("load")
            ready = {
                "/preview/overview": ".approved-home",
                "/preview/watchlist": "[data-watch-company]",
                "/preview/portfolio": '[aria-label="Portfolio summary"]',
                "/preview/research": "[data-saved-companies]",
                "/preview/discover": "main h1"
            }
            if route in ready:
                page.locator(ready[route]).first.wait_for(state="visible",timeout=30000)
            page.wait_for_timeout(400)
            if route=='/preview/research/MSFT':
                page.locator('[data-company-mast]').first.wait_for(timeout=30000)
                for index,(key,label) in enumerate(sections.items()):
                    name=route+'/'+label
                    resize(1440)
                    if index in (1,2):
                        page.locator('[data-research-nav=secondary]').get_by_role('button', name=label, exact=True).click()
                    elif index:
                        page.locator('button[data-section='+key+']:visible').first.click()
                    page.locator('[data-research-section='+key+']').first.wait_for(state='attached')
                    page.wait_for_timeout(400)
                    scan(name)
                    if key=='Options':
                        contract=page.locator('[aria-label="Contract activity list"] summary:visible').first
                        if contract.count():
                            contract.click()
                            contract.locator('..').locator('p').wait_for()
                            contract.click()
                resize(402)
                picker=page.locator('select[aria-label="Research section"]')
                for option in ('Pace','Events','Options','Atlas'):
                    started=time.monotonic()
                    picker.select_option(label=option)
                    page.locator('[data-active-lens='+next(k for k,v in sections.items() if v==option)+']').wait_for()
                    print('Local section selection to DOM (ms)',option,round((time.monotonic()-started)*1000))
            else:
                scan(route)
                if route=='/preview/watchlist':
                    resize(402)
                    page.locator('#watch-order').select_option('magnitude')
                    rows=page.locator('[data-watch-price]:visible')
                    rows.first.wait_for(state='attached')
                    sizes=rows.evaluate_all("es=>es.map(e=>Number(e.dataset.magnitude))")
                    assert sizes==sorted(sizes,reverse=True) and sizes[0]>0, sizes
                    symbol=page.locator('[data-watch-company]:visible b').first.inner_text()
                    page.locator('#watch-query input').fill(symbol)
                    assert page.locator('[data-watch-company]:visible b').first.inner_text()==symbol
                    assert rows.first.evaluate('e=>Number(e.dataset.magnitude)')==sizes[0]
                    page.locator('#watch-query input').fill('')
                    toggle=page.locator('[data-watch-evidence] button:visible').first
                    toggle.click()
                    assert toggle.get_attribute('aria-expanded')=='true'
                    toggle.click()
                    assert toggle.get_attribute('aria-expanded')=='false'
                elif route=='/preview/portfolio':
                    resize(402)
                    page.locator('[aria-label="Position metrics"]:visible').first.wait_for()
                    assert page.locator('[aria-label="Position metrics"]:visible').first.locator('dt').count()==3
            print('checked',route,flush=True)
        except Exception as e:
            print('FAILED',name,str(e)[:150],flush=True)
            results.append({'view':name,'errors':[str(e)[:300]]})
        page.context.close()
        (OUT/'report.json').write_text(json.dumps(results,indent=2))
    browser.close()
failed=sum(bool(i['errors']) for i in results)
print(len(results),'checks,',failed,'failed')
raise SystemExit(bool(failed))
