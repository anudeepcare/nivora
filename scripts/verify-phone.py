"""Specific phone regressions from the AURYN review. Uses loopback preview only.

Simulate insets and a reduced visual viewport. No native browser chrome, remote
provider data, owner session or actual login are required.
"""
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:' + str(int(os.getenv('PORT', 3000)))
OUT = Path(os.getenv('AUDIT_DIR', 'responsive-results'))
OUT.mkdir(parents=True, exist_ok=True)
WIDTHS = (402, 320, 375, 430)
HEADER = '[data-phone-header], main.mp-auth > header, .product[data-shell] > header'
results = []
fixture = subprocess.check_output(['node', 'scripts/atlas-handbook.mjs'], text=True)


def visit(path, selector):
    page.goto(BASE + path, timeout=90000, wait_until='load')
    page.locator(selector).first.wait_for()
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(820)
    page.locator(selector).first.wait_for()


def record(name, checks, *, crop=False):
    metrics = page.evaluate("""() => {
      const errors=[], sizes={};
      const get=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
      const box=e=>e.getBoundingClientRect(), style=e=>getComputedStyle(e);
      const ok=(passed,why)=>{if(!passed) errors.push(why)};
      const fits=e=>e.clientWidth+1>=e.scrollWidth && e.clientHeight+1>=e.scrollHeight;
      const mid=e=>box(e).top+box(e).height/2;
      const padded=e=>Math.min(parseFloat(style(e).paddingLeft),parseFloat(style(e).paddingRight))>=10;
      const dock=get('nav[aria-label="Mobile navigation"]');
      const header=get('[data-phone-header], main.mp-auth > header, .product[data-shell] > header');
      ok(document.documentElement.scrollWidth<=innerWidth+1, 'page width');
      """ + checks + """
      return {errors, sizes}
    }""")
    results.append(dict(view=name, width=width, theme=mode, **metrics))
    if metrics['errors']:
        print(name, width, mode, metrics['errors'])
    if os.getenv('CAPTURE') and (width == 402 or metrics['errors']):
        opts = {'clip': dict(x=0, y=0, width=width, height=470)} if crop else {}
        page.screenshot(path=str(OUT / f'Phone-{name}-{width}-{mode}.png'), **opts)


def focus(selector):
    page.locator(selector).first.evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
    page.wait_for_timeout(160)


toolbar = """
  const brand=header.querySelector('img');
  ok(style(header).position==='sticky' && Math.abs(box(header).top)<1,'toolbar scroll position');
  ok(style(header).backdropFilter==='none' && style(header).filter==='none','toolbar filter');
  ok(!style(header).backgroundColor.startsWith('rgba'),'opaque background');
  ok(box(brand).top===72 && box(brand).left===16 && box(brand).width===32,'brand alignment');
  ok(header.contains(document.elementFromPoint(30,84)), 'logo covered');
  ok(box(header).width===innerWidth && box(header).height===115,'header dimensions');
  sizes.logoTop=box(brand).top; sizes.toolbarHeight=box(header).height;
"""
watch = """
  const ul=get('ul[aria-label^="Followed companies"]');
  ok(style(ul).overflowY==='visible' && ul.scrollHeight<=ul.clientHeight+1,'nested list scroll');
  sizes.listHeight=ul.clientHeight;
  const move=all('[aria-label="Filter by price movement"] button').filter(e=>e.clientWidth);
  ok(move.length===3 && move.every(e=>fits(e)&&box(e).height>=44),'movement buttons');
  ok(Math.abs(box(move[0]).width-box(move[2]).width)<2,'unbalanced moves');
  for (const li of ul.children) {
    const at=s=>li.querySelector(s), name=at('[data-watch-company] small'), zone=at('[data-watch-zone]');
    const ctx=at('[data-watch-context]'), evidence=at('[data-watch-evidence]'), remove=at('button.icon-button');
    ok(fits(name)&&fits(zone)&&fits(ctx)&&fits(li),'clipped row '+name.textContent);
    ok(box(name).right<=box(at('[data-watch-price]')).left+1,'name and quote overlap');
    ok(Math.abs(mid(ctx)-mid(zone))<2 && box(ctx).right<=box(zone).left+1,'context and Pace');
    ok(Math.abs(box(evidence).left-box(at('[data-watch-company]')).left)<1,'evidence inset');
    ok(box(evidence).right<=box(remove).left+1 && box(remove).height>=44,'row actions');
  }
"""
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('AURYN_CHROMIUM_PATH'), args=['--disable-dev-shm-usage'])
    for width in WIDTHS:
        for mode in ('light', 'dark'):
            page = browser.new_page(viewport={'width': width, 'height': 874}, is_mobile=True,
                                    has_touch=True, reduced_motion='reduce', color_scheme=mode)
            page.set_default_timeout(14000)
            page.add_init_script("""localStorage.setItem('auryn-product-theme','system');
                Object.defineProperty(navigator, 'standalone', {value:true})""")
            cdp = page.context.new_cdp_session(page)
            cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets':{'top':62, 'bottom':34}})
            visit('/', '[data-phone-header=home]')
            record('Home', toolbar)
            page.evaluate("scrollTo({top:1300,behavior:'instant'})")
            page.wait_for_timeout(130)
            record('HomeScroll', toolbar + "ok(scrollY>1000,'did not scroll past hero');")
            page.locator('[data-phone-header] button[aria-controls="public-explore"]').first.click()
            page.locator('#public-explore').wait_for()
            record('Explore', """
              const menu=get('#public-explore');
              ok(box(menu).top>=105 && box(menu).bottom<=innerHeight-34,'menu safe area');
              ok(menu.scrollWidth<=menu.clientWidth+1, 'menu width');
            """)
            visit('/login', 'main.mp-auth > header')
            record('Login', toolbar + """
              const submit=get('button.mp-form-submit');
              ok(fits(submit)&&box(submit).height>=44&&parseFloat(style(submit).columnGap)>=8,'submit spacing');
              const rule=get('.mp-form-divider'), label=get('.mp-form-divider span');
              if (rule && label) ok(Math.abs(box(rule).left+box(rule).width/2-box(label).left-box(label).width/2)<2,'email divider');
            """)
            visit('/preview/watchlist', '[data-watch-company]')
            record('Watchlist', toolbar + watch)
            # Deliberately stress text wrapping, without changing stored data or issuing writes.
            page.evaluate("""()=>{
              const li=document.querySelector('ul[aria-label^="Followed companies"] li');
              li.querySelector('[data-watch-company] small').textContent='Cerebras Systems Inc. Class A Common Stock';
              li.querySelector('[data-watch-context]').textContent='For new purchases';
              li.querySelector('[data-watch-zone] > span > span').textContent='Wait before buying';
            }""")
            record('LongLabelFixture', watch)
            focus('ul[aria-label^="Followed companies"] li:last-child')
            record('WatchEnd', """
              const last=get('ul[aria-label^="Followed companies"] li:last-child button.icon-button');
              ok(box(last).bottom<=box(dock).top && box(last).top>=box(header).bottom,'final action clipped');
            """)
            page.keyboard.press('Control+k')
            dialog = page.locator('dialog[data-auryn-dialog=search]')
            dialog.wait_for()
            dialog.locator('input').first.fill('App')
            page.evaluate("""()=>{
              for(const [k,value] of Object.entries({height:470, offsetTop:0}))
                Object.defineProperty(visualViewport,k,{configurable:true,value});
              visualViewport.dispatchEvent(new Event('resize'));
            }""")
            page.wait_for_timeout(500)
            record('Search', """
              const dialog=get('dialog[data-auryn-dialog=search]'), shortcuts=all('.command-shortcuts a');
              sizes.bottom=box(dialog).bottom; sizes.top=box(dialog).top;
              ok(box(dialog).bottom<=470 && box(dialog).top>=62,'keyboard or inset overlap');
              ok(shortcuts.length===4 && shortcuts.every(e=>fits(e)&&box(e).height>=44),'shortcut targets');
              ok(shortcuts.length===4 && Math.abs(mid(shortcuts[2])-mid(shortcuts[3]))<1,'orphan shortcut');
              ok(box(dialog.querySelector('input')).bottom<470,'hidden input');
              ok(dialog.scrollWidth<=dialog.clientWidth+1,'search width');
            """, crop=True)
            page.evaluate("""()=>{delete visualViewport.height;delete visualViewport.offsetTop;
                  visualViewport.dispatchEvent(new Event('resize'))}""")
            page.keyboard.press('Escape')
            visit('/preview/settings', '[data-atlas=account]')
            record('Settings', """
              const account=get('[data-atlas=account]'), section=get('.settings-signals');
              ok(padded(account)&&padded(section),'account or section inset');
              ok(box(section.querySelector('label')).left-box(section).left>=10,'row inset');
              ok(Math.abs(mid(account.querySelector('a'))-mid(account.querySelector('button')))<1,'account actions');
              ok(Math.abs(mid(get('.settings-back'))-mid(get('.settings-page-toolbar h1')))<3,'heading alignment');
            """)
            # Isolate the actual controls and their module CSS from privileged content.
            page.evaluate("""html=>{
              document.querySelector('main#content').innerHTML=
                '<section data-plaid-page="owner"><section class="root" aria-labelledby="owner-handbook-title"><h2 id="owner-handbook-title">Owner handbook</h2>'+html+'</section></section>'
            }""", fixture)
            page.add_style_tag(path='components/OwnerHandbook.module.css')
            page.locator('[data-reference-toggle]').click()
            record('HandbookFixture', """
              const label=get('[data-reference-toggle]'), cb=label.querySelector('input');
              ok(cb.checked && style(label).display==='flex' && box(label).height>=44,'reference toggle');
              ok(Math.abs(mid(cb)-mid(label))<2 && fits(label),'checkbox alignment');
              ok(fits(get('[data-handbook-tools]')),'controls overflow');
            """)
            visit('/preview/research/MSFT', 'select[aria-label="Research section"]')
            picker=page.locator('select[aria-label="Research section"]')
            picker.select_option(label='Technicals')
            focus('[data-atlas=signals]')
            record('Technicals', toolbar + """
              const groups=all('[data-atlas=signals] > section');
              ok(groups.length>=2,'missing groups');
              for (const group of groups) {
                const infos=Array.from(group.querySelectorAll('dt button')).map(b=>box(b).left);
                ok(infos.length>0 && Math.max(...infos)-Math.min(...infos)<1.5,'help column '+group.querySelector('h3').innerText);
                ok(group.scrollWidth<=group.clientWidth+1,'technical group width');
              }
            """)
            picker.select_option(label='Indicators')
            page.locator('[data-study-picker]').wait_for()
            page.locator('#professional-risk').wait_for()
            focus('[data-atlas=conversation]')
            record('Indicators', """
              const groups=all('[data-atlas=conversation] > section');
              ok(groups.length===2 && groups.every(e=>padded(e)&&fits(e)),'conversation inset');
              ok(!get('nav[aria-label="Advanced sections"]').offsetWidth,'duplicate nav');
              const picker=get('[data-study-picker]');
              ok(picker.options.length===5&&box(picker).height>=44,'study picker');
              const rows=all('[data-atlas=risk] article');
              ok(rows.length>=6 && rows.every(e=>padded(e)&&fits(e)), 'risk rows');
            """)
            focus('.desk-secondary-metrics[data-atlas=risk]')
            record('Recovery', """
              const rows=all('.desk-secondary-metrics[data-atlas=risk] > article');
              ok(rows.length>=6 && rows.every(e=>box(e.querySelector('span')).left-box(e).left>=10),'recovery inset');
            """)
            for study in ('history','market','expectations','position','risk'):
                page.locator('[data-study-picker]').select_option(study)
                page.locator('#professional-'+study).wait_for()
                record('Study-'+study, """
                  const active=get('[data-study-picker]').value;
                  ok(all('.depth-advanced > section').filter(e=>e.offsetWidth).length===1,'duplicate study '+active);
                """)
            page.close()
            print(width, mode, 'checked')
    browser.close()

(OUT / 'phone.json').write_text(json.dumps(results,indent=2))
failures = [r for r in results if r['errors']]
print(len(results), 'phone checks,', len(failures), 'failed.')
raise SystemExit(bool(failures))
