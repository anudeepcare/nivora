"""Run with Python Playwright against a LOCAL development preview with fixtures enabled.
Example: AURYN_ENABLE_PREVIEW=true npx next dev --hostname 127.0.0.1 -p 3720
Then: python3 scripts/review-responsive.py [output directory]
No real account, external requests, messages, saves, sign-ins or production actions.
"""
from pathlib import Path
import sys,os,json,re
from playwright.sync_api import sync_playwright, expect

target = 'http://127.0.0.1:'+str(int(os.environ.get('REVIEW_PORT','3720')))
out = Path(sys.argv[1] if len(sys.argv)>1 else 'review-output')
out.mkdir(exist_ok=True,parents=True)
results,errors = [],[]
screens = [(390,844,'light'),(320,640,'dark'),(768,1024,'light'),(1180,820,'dark')]
paths = ['/','/login','/sample','/pricing','/contact']+['/preview/'+x for x in (
    'overview','research/APP','discover','watchlist','portfolio','alerts','settings',
    'compare','options','trading','research-lab','monthly-plan','help','methodology',
    'research/AAPL','research/IREN','research/ASTS','research/MSFT','research/NVDA')]
if os.environ.get('QUICK'):
    paths = ['/','/login','/preview/overview','/preview/research/APP','/preview/alerts','/preview/discover']
if os.environ.get('REVIEW_RESEARCH'):
    paths = ['/preview/research/APP']
if os.environ.get('REVIEW_WIDTH'):
    screens = [s for s in screens if str(s[0])==os.environ['REVIEW_WIDTH']]
assert screens

def capture(page,name,screen,save=True):
    record = page.evaluate(r"""() => {
      const d=document.documentElement, t=document.body.innerText
      const clipped=[...document.querySelectorAll('td,th,button,summary,h1,h2')].filter(e=>!e.classList.contains('sr-only') && e.clientWidth && e.scrollWidth>e.clientWidth+3 &&
         ['hidden','clip'].includes(getComputedStyle(e).overflowX) && getComputedStyle(e).textOverflow!='ellipsis').map(e=>e.innerText.slice(0,60))
      return {width:d.clientWidth,overflow:d.scrollWidth-d.clientWidth,height:d.scrollHeight,clipped,
        text:t.slice(0,225),theme:d.dataset.theme||'default',
        bad:!t.trim()||/application error|unhandled runtime error|that view is not available|NaN%|\$NaN|\[object Object\]/i.test(t)}
    }""")
    results.append(dict(screen=screen,name=name,**record))
    print(screen[0],name,record['overflow'],record['clipped'][:2],record['text'][:50].replace('\n',' '),flush=True)
    if record['bad'] or record['overflow']>2: errors.append([screen[0],name,'empty, runtime error or overflow'])
    if save: page.screenshot(path=str(out/f'{screen[0]}-{name}.png'),animations='disabled')

def review(b,screen):
    w,h,theme=screen
    c=b.new_context(viewport={'width':w,'height':h},color_scheme=theme,is_mobile=w<900,has_touch=w<900,service_workers='block',reduced_motion='reduce')
    c.add_init_script(f"localStorage.setItem('auryn-product-theme','{theme}')")
    c.route('**/*', lambda route: route.continue_() if route.request.url.startswith(target+'/') and route.request.method in ['GET','HEAD'] else route.abort())
    page=c.new_page()
    page.set_default_timeout(45000)
    page.on('pageerror',lambda e:errors.append([w,page.url,str(e)[:230]]))
    for path in paths:
        name=path.strip('/').replace('preview/','').replace('/','-') or 'public'
        try:
            resp=page.goto(target+path,wait_until='load',timeout=480000)
            assert resp and resp.ok, str(resp.status)
            page.wait_for_function("document.body.innerText.trim().length>30",timeout=18000)
            if '/research/' in path:
                page.locator('[data-research-nav="primary"]').wait_for(state='visible')
            page.wait_for_timeout(600)
            if '/research/' in path:
                expect(page.locator('.research-loading')).to_have_count(0,timeout=60000)
                if w<=390:
                    expect(page.locator('button[aria-label="Quote details"]:visible')).to_have_count(1,timeout=60000)
                expect(page.locator('[data-research-nav="primary"]')).to_be_visible(timeout=60000)
            capture(page,name,screen)
            if path!='/preview/research/APP': continue
            toggle=page.locator('button[aria-label="Quote details"]:visible')
            if w<=390:
                assert toggle.count() and toggle.get_attribute('aria-expanded')=='false', 'Missing or initially expanded quote control'
                toggle.click()
                expect(toggle).to_have_attribute('aria-expanded','true',timeout=30000)
                capture(page,'expanded',screen)
                toggle.click()
                expect(toggle).to_have_attribute('aria-expanded','false',timeout=30000)
            nav=page.locator('[data-research-nav="primary"]')
            nav.wait_for(state='visible')
            pick=nav.locator('select[aria-label="Research section"]')
            if pick.is_visible():
                sections=pick.locator('option').all_text_contents()
            else:
                sections=[btn.get_attribute('data-section') for btn in nav.locator('button[data-section]:visible').all()]
            assert len(sections)>1, str(sections)
            for i,section in enumerate(sections):
                if pick.is_visible():
                    pick.select_option(label=section)
                else:
                    nav.locator(f'button[data-section="{section}"]:visible').first.click()
                if pick.is_visible():
                    expect(pick).to_have_value(section,timeout=25000)
                else:
                    expect(nav.locator(f'button[data-section="{section}"]:visible').first).to_have_attribute('aria-current','page',timeout=25000)
                page.wait_for_timeout(300)
                loaders=page.locator('main [role="status"]:visible').filter(has_text=re.compile('^(Loading |Opening )'))
                expect(loaders).to_have_count(0,timeout=60000)
                page.wait_for_timeout(350)
                key=f'lens-{i}-'+re.sub(r'[^a-zA-Z0-9]','',section)
                capture(page,key,screen)
                if w==390:
                    for summary in page.locator('main details>summary:visible').all()[:3]:
                        if not summary.is_visible() or summary.evaluate('(el)=>el.parentElement.open'):continue
                        summary.click(timeout=15000)
                        page.wait_for_timeout(155)
                        capture(page,key+'-detail',screen,False)
                        if summary.is_visible(): summary.click(timeout=15000)
        except Exception as ex:
            print('ISSUE',name,str(ex)[:165],flush=True)
            errors.append([w,path,str(ex)[:225]])
        finally:
            # Keep non-research routes and failures in the saved record as well.
            (out/'check.json').write_text(json.dumps({'results':results,'errors':errors},indent=2))
    c.close()

with sync_playwright() as p:
    b=p.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM'),args=['--disable-background-networking','--disable-component-update'])
    for screen in screens:review(b,screen)
    b.close()
print(f'{len(results)} states, {len(errors)} issues',errors[:8])
sys.exit(1 if errors else 0)
