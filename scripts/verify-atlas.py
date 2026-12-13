"""Atlas regression tests. Use the loopback-only preview described in verify-responsive.py.

CDP simulates display insets. This checks application layout, not native iOS status icons.
No access tokens, live market requests, purchases or sign-in submissions are needed.
"""
import json
import subprocess
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = 'http://127.0.0.1:' + str(int(os.getenv('PORT', '3196')))
OUT = Path(os.getenv('AUDIT_DIR', 'responsive-results'))
OUT.mkdir(parents=True, exist_ok=True)
VIEWS = {
    'Home': '/', 'Login': '/login', 'Signup': '/login?mode=signup',
    'Reset': '/login?mode=reset', 'Plans': '/pricing',
    'App': '/preview/overview', 'Settings': '/preview/settings',
    'Member': '/preview/plans', 'Market': '/preview/options',
    'Wealth': '/preview/portfolio', 'Saved': '/preview/discover',
    'Company': '/preview/research/APP',
}
HEADER = '[data-phone-header], main.mp-auth > header, .product[data-shell] > header'
probe = """(el, [top, bottom, mode, view]) => {
  const errors = [], root = document.documentElement;
  const box = e => e.getBoundingClientRect();
  const visible = e => !!e.getClientRects().length;
  const check = (ok,msg) => { if (!ok) errors.push(msg); };
  const equal = (v,target,label) => check(Math.abs(v-target)<1.1,label+' '+v+' expected '+target);
  const bar = box(el), logo = box(el.querySelector('img'));
  const color = mode==='light' ? 'rgb(247, 247, 245)' : 'rgb(8, 13, 24)';
  const meta = [...document.querySelectorAll('meta[name="theme-color"]')];
  const code = mode==='light' ? '#f7f7f5' : '#080d18';
  check(root.dataset.pwa==='true','standalone initialization');
  check(document.querySelector('meta[name=viewport]').content.includes('viewport-fit=cover'),'viewport');
  check(meta.length>0 && meta.every(m=>m.content.toLowerCase()===code),'theme metadata');
  check(getComputedStyle(el).backgroundColor===color,'header color '+getComputedStyle(el).backgroundColor);
  check(getComputedStyle(root).backgroundColor===color,'root color '+getComputedStyle(root).backgroundColor);
  equal(bar.top,0,'origin'); equal(bar.width,innerWidth,'toolbar width');
  equal(bar.height,53+top,'toolbar height'); equal(logo.top,top+10,'logo top');
  equal(logo.left,16,'logo left'); equal(logo.width,32,'logo width'); equal(logo.height,32,'logo height');
  check(root.scrollWidth<=innerWidth+1,'page overflow');
  const dock = document.querySelector('nav[aria-label="Mobile navigation"]');
  if (view==='App' || el.closest('.product')) {
    check(!!dock && visible(dock),'missing bottom navigation');
    if (dock) {
      equal(box(dock).bottom,innerHeight,'dock position');
      const items = [...dock.querySelectorAll('a')].filter(visible);
      check(items.length===5,'dock count');
      items.forEach(a=>check(box(a).bottom <= innerHeight-bottom+1 &&
          box(a).height>=44 && a.scrollWidth<=a.clientWidth+1,'dock target '+a.innerText));
    }
  }
  if (view==='Wealth') {
    const cells = [...document.querySelectorAll('[data-summary-metric]')].filter(visible);
    check(cells.length>=4,'summary cells');
    if (cells.length>=4) {
      equal(box(cells[0].querySelector('strong')).left,box(cells[2].querySelector('strong')).left,'wealth grid');
      equal(box(cells[2]).top, box(cells[3]).top,'cash row');
      check(cells.every(c=>c.scrollWidth<=c.clientWidth+1),'wealth overflow');
    }
    const rows = [...document.querySelectorAll('[data-holding-actions]')].filter(visible);
    check(rows.length>=2,'holding fixture');
    for(const row of rows) {
      const [a,b] = [...row.querySelectorAll('button')].map(box);
      if (row.querySelector('[aria-label$=" cash"]')) {
        check(!b && a.height>=44,'single Edit balance target');
        equal(a.width,box(row).width,'cash button width');
      } else {
        equal(a.width,b.width,'action widths'); equal(a.top,b.top,'action alignment');
        check(a.height>=44 && b.height>=44 && b.left-a.right>=8,'touch spacing');
      }
      check(a.top-box(row).top>=10 && box(row).bottom-a.bottom>=10,'action padding');
    }
  }
  if (view==='Market') {
    const [a,b,c,d] = [...document.querySelectorAll('[aria-label="Examples for condition one"] button')].map(box);
    equal(a.top,b.top,'preset row'); equal(c.top,d.top,'preset row');
    equal(a.left,c.left,'preset column'); equal(b.left,d.left,'preset column');
    check(a.bottom<c.top && a.right<b.left && a.height>=44,'preset spacing');
  }
  if (view==='Member') {
    const rail = document.querySelector('.plan-account-row > div');
    check(rail && box(rail).height<120,'excess space under plan');
  }
  return {height:bar.height,logoTop:logo.y,errors};
}"""

def interact(page, name):
    if name == 'Home':
        menu = page.locator('[data-phone-header] button[aria-expanded]').first
        menu.tap()
        expect(page.locator('#public-explore')).to_be_visible()
        menu.tap()
        expect(menu).to_have_attribute('aria-expanded', 'false')
    if name == 'Login':
        for mode in ('light', 'dark'):
            page.locator('main.mp-auth > header button').first.tap()
            page.wait_for_function("m=>document.documentElement.dataset.theme===m", arg=mode)
            page.wait_for_timeout(300)
            check = page.locator(HEADER).evaluate(probe, [62, 34, mode, name])
            assert not check['errors'], check
    if name == 'Market':
        buttons = page.locator('[aria-label="Examples for condition one"] button')
        for i, (op, number) in enumerate([('GTE','10000000000'),('GTE','10'),('LTE','25'),('GTE','10')]):
            buttons.nth(i).tap()
            expect(buttons.nth(i)).to_have_attribute('aria-pressed', 'true')
            fields = page.locator('[data-atlas=stocks] fieldset').first
            expect(fields.locator('select').nth(1)).to_have_value(op)
            expect(fields.locator('input[type=number]')).to_have_value(number)
    if name == 'Wealth':
        control = page.locator('[data-holding-actions] button[aria-label^="Manage"]').first
        control.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
        control.tap()
        expect(page.locator('[aria-label="Recorded purchases"]')).to_be_visible()
        page.locator('[aria-label="Close purchases"]').tap()
        expect(page.locator('[aria-label="Recorded purchases"]')).not_to_be_visible()
    if name == 'Saved':
        saved = page.locator('[data-saved-picks] button').first
        symbols = page.locator('input[aria-label="Screen symbols"]')
        symbols.fill('')
        saved.tap()
        expect(symbols).to_have_value(saved.inner_text().strip())
        saved.tap()
        expect(symbols).to_have_value('')
    if name == 'Company':
        page.locator('select[aria-label="Research section"]').select_option(label='Indicators')
        filters = page.locator('[data-indicator-filters] button')
        series = page.locator('[data-series-board] [data-evidence-family]')
        for i, families in [(1,{'business'}),(2,{'market'}),(0,{'business','market'})]:
            filters.nth(i).tap()
            expect(filters.nth(i)).to_have_attribute('aria-pressed','true')
            assert set(series.evaluate_all('es=>es.map(e=>e.dataset.evidenceFamily)')) == families


def check_ratios(page):
    # The sample APP response has no multiples. Attach an isolated section
    # rendered by the actual component with controlled inputs to the local DOM.
    page.locator('select[aria-label="Research section"]').select_option(label='Scenarios')
    container = page.locator('.value-studio')
    expect(container).to_be_visible()
    markup = subprocess.check_output(
        ['node', '--experimental-strip-types', 'scripts/atlas-ratios.mjs'], text=True)
    container.evaluate("""(el,html)=>{
        const fixture=document.createElement('template');
        fixture.innerHTML=html;
        const board=fixture.content.firstElementChild;
        board.dataset.fixture="ratios";
        board.querySelector('header span').textContent="Test data · Valuation multiples";
        el.replaceChildren(board);
    }""", markup)
    board = container.locator('[data-fixture=ratios]')
    expect(board.locator('article')).to_have_count(6)
    expect(board.locator('article strong')).to_have_text(
        ['30.2×','16.6×','15.2×','18.5×','19.5×','35.0×'])
    expect(board.locator('[data-ratio-guide] dd')).to_have_count(6)
    for w in (320,375,402,430,768,1024,1440):
        page.set_viewport_size({'width':w,'height':874 if w<768 else 1000})
        for mode in ('light','dark'):
            page.emulate_media(color_scheme=mode)
            page.wait_for_function('m=>document.documentElement.dataset.theme===m',arg=mode)
            page.wait_for_timeout(160)
            errors = board.evaluate("""(e,cols)=>{
                const cells=[...e.querySelectorAll('article')], issues=[];
                const box=c=>c.getBoundingClientRect();
                cells.forEach((c,i)=>{
                  const b=box(c), row=box(cells[i-i%cols]), col=box(cells[i%cols]);
                  if(Math.abs(b.top-row.top)>1 || Math.abs(b.left-col.left)>1 ||
                     Math.abs(b.width-row.width)>1 || c.scrollWidth>c.clientWidth+1)
                    issues.push('misaligned ratio '+i);
                  if(parseFloat(getComputedStyle(c).borderTopWidth)<1 ||
                     (i%cols && parseFloat(getComputedStyle(c).borderLeftWidth)<1))
                    issues.push('missing rule '+i);
                });
                if (box(cells[cols]).top<box(cells[0]).bottom-1 ||
                    box(cells[cols-1]).right>innerWidth) issues.push('wrong column count');
                return issues;
            }""", 2 if w<768 else 3)
            results.append(dict(view='Ratios (isolated fixture)',width=w,theme=mode,errors=errors))
            if errors:
                print(w, mode, errors)
            if os.getenv('CAPTURE') and w in (402,1440):
                board.screenshot(path=str(OUT/('Ratios'+mode+str(w)+'.png')))
    board.locator('summary').click()
    expect(board.locator('dd').first).to_be_visible()
    print('Ratios checked', flush=True)

results = []
faults = []
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('AURYN_CHROMIUM_PATH'),
                                args=['--disable-dev-shm-usage'])
    page = browser.new_page(is_mobile=True, has_touch=True, reduced_motion='reduce',
                            viewport={'width':402,'height':874})
    page.set_default_timeout(8000)
    page.add_init_script("""localStorage.setItem('auryn-product-theme','system');
                          Object.defineProperty(navigator,'standalone',{value:true});""")
    page.on('pageerror', lambda error: faults.append(str(error)))
    cdp = page.context.new_cdp_session(page)
    for name, path in VIEWS.items():
        page.goto(BASE+path,timeout=90000)
        page.locator(HEADER).first.wait_for()
        if path.startswith('/login'):
            page.locator('[data-auth-mode='+ (path.split('=')[-1] if '=' in path else 'login') +']').wait_for()
        page.wait_for_timeout(700)
        for width,top,bottom in [(320,0,0),(375,44,34),(430,59,34),(402,62,34)]:
            page.set_viewport_size({'width':width,'height':874})
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets':{'top':top,'bottom':bottom}})
            for theme in ('light','dark'):
                page.emulate_media(color_scheme=theme)
                page.wait_for_function('m=>document.documentElement.dataset.theme===m',arg=theme)
                page.wait_for_timeout(170)
                record = page.locator(HEADER).first.evaluate(probe, [top,bottom,theme,name])
                results.append(dict(view=name,width=width,theme=theme,top=top,bottom=bottom,**record))
                if record['errors']:
                    print(name,width,theme,record['errors'])
                if width==402 and os.getenv('CAPTURE'):
                    page.screenshot(path=str(OUT/(name+'Inset'+theme+'.png')))
        interact(page,name)
        print(name,'checked',flush=True)
        (OUT/'atlas.json').write_text(json.dumps(results,indent=2))
    check_ratios(page)
    (OUT/'atlas.json').write_text(json.dumps(results,indent=2))
    browser.close()
assert not faults, faults
assert not any(r['errors'] for r in results)
print(len(results),'cases passed')
