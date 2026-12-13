"""Exercise the interactive mobile and desktop layouts on the local preview."""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright, expect

OUT = Path(os.getenv('AUDIT_DIR', 'responsive-results'))
OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://127.0.0.1:%d' % int(os.getenv('PORT', '3000'))
results = []
routes = {
    '/preview/settings': '.settings-section-links a',
    '/pricing': 'section[data-plan]',
    '/preview/plans': 'section[data-plan]',
    '/preview/research/MSFT': 'details[data-quote-context]',
    '/login': '.mp-social-button',
    '/': '[data-compact-footer]',
}


def record(name, selectors):
    errors = page.evaluate("""selector => {
      const errors = [], visible = [...document.querySelectorAll(selector)].filter(e => e.getClientRects().length);
      if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('page width');
      if (!visible.length) errors.push('missing ' + selector);
      for (let i=0;i<visible.length;i++) {
        const e = visible[i], r = e.getBoundingClientRect();
        if (r.left < -1 || r.right > innerWidth + 1 || (e.clientWidth && e.scrollWidth > e.clientWidth+1))
          errors.push('clipped '+e.innerText.slice(0,32));
        for (let j=0;j<i;j++){
          const other = visible[j], b = other.getBoundingClientRect();
          if (!e.contains(other) && !other.contains(e) && Math.min(r.right,b.right)>Math.max(r.left,b.left)+1
            && Math.min(r.bottom,b.bottom)>Math.max(r.top,b.top)+1) errors.push('overlap '+e.innerText.slice(0,32));
        }
      }
      return errors;
    }""", selectors)
    results.append(dict(view=name, width=width, theme=mode, errors=errors))
    if errors:
        print(results[-1], flush=True)


def disclosure(element):
    button = element.locator(':scope > summary')
    button.click()
    expect(element).to_have_attribute('open', '')
    expect(element.locator(':scope > :nth-child(2)')).to_be_visible()
    button.click()
    expect(element).not_to_have_attribute('open', '')


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('AURYN_CHROMIUM_PATH'), args=['--disable-dev-shm-usage'])
    page = browser.new_page(reduced_motion='reduce', has_touch=True)
    page.set_default_timeout(8000)
    page.add_init_script("localStorage.setItem('auryn-product-theme','system')")
    session = page.context.new_cdp_session(page)
    for path, selector in routes.items():
        page.goto(BASE+path, timeout=90000)
        items = page.locator(selector)
        items.first.wait_for()
        page.evaluate('document.fonts.ready')
        page.wait_for_timeout(600)
        for width in (320, 375, 402, 430, 701, 768, 1024, 1101, 1440, 2048):
            page.set_viewport_size({'width':width, 'height':874 if width < 768 else 1080})
            session.send('Emulation.setSafeAreaInsetsOverride', {'insets':{'top':62 if width<768 else 0, 'bottom':34 if width<768 else 0}})
            for mode in ('light','dark'):
                page.emulate_media(color_scheme=mode)
                page.wait_for_function('m=>document.documentElement.dataset.theme===m', arg=mode)
                page.evaluate('()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))')
                if path.endswith('settings'):
                    expect(items).to_have_count(6)
                    active = page.locator('.workspace-settings-groups > section[id]:visible')
                    for item in items.all():
                        target = item.get_attribute('href')[1:]
                        item.click()
                        expect(item).to_have_attribute('aria-current','location')
                        expect(active).to_have_count(1)
                        expect(active).to_have_attribute('id', target)
                        assert page.url.endswith('#'+target)
                        record(target, selector+', .workspace-settings-groups > section[id]')
                        if os.getenv('CAPTURE') and width == 402:
                            page.evaluate("document.querySelector('main#content').scrollTo(0,0)")
                            page.screenshot(path=str(OUT/f'{target}-{mode}.png'))
                elif path in ('/pricing','/preview/plans'):
                    expect(items).to_have_count(2)
                    for plan in items.all():
                        disclosure(plan.locator('details.tier-extras'))
                    record(path, selector+', .tier-highlights, .tier-extras')
                elif path.endswith('MSFT'):
                    expect(items.locator('[data-close-track] i')).to_be_visible()
                    ratio = items.locator('[data-off-high] strong').inner_text()
                    assert ratio.endswith('%')
                    disclosure(items)
                    # Fill optional field when absent in the local sample. Never sent to a provider.
                    items.evaluate("""e=>{
                      if(!e.querySelector('[data-cap]')){
                        const s=document.createElement('span');
                        s.dataset.cap=''; s.dataset.test=''; s.innerHTML='<span>Market cap</span><strong>$148.6B</strong>';
                        e.querySelector('[data-reveal]').before(s);
                      }
                    }""")
                    # The caret occupies the reserved end of the band. Check the actual text and track against it.
                    record('stock strip', selector+' > summary > span:not([data-history-band]), [data-history-band] > *')
                    items.evaluate("e=>e.querySelector('[data-cap][data-test]')?.remove()")
                elif path == '/login':
                    expect(items).to_have_count(2)
                    assert items.first.evaluate("b=>new Set([...b.querySelectorAll('svg path')].map(p=>p.getAttribute('fill'))).size") == 4
                    expect(items.last.locator('svg')).to_be_visible()
                    expect(page.get_by_label('Email address', exact=True).first).to_be_visible()
                    record('login', selector+', input[type=email], input[type=password]')
                else:
                    if mode=='dark':
                        assert page.locator('[data-demo-action]').evaluate("b=>getComputedStyle(b).color==='rgb(13, 32, 50)'")
                    expect(items.locator('details')).to_have_count(0)
                    expect(page.locator('.public-route-map')).to_have_count(0)
                    for url in ['/terms','/privacy','/risk','/help','/pricing']:
                        expect(items.locator('a[href^="'+url+'"]')).to_be_visible()
                    record('public footer',selector+' nav > *')
        print('checked', path, flush=True)
    browser.close()
(OUT/'focus.json').write_text(json.dumps(results,indent=2))
bad = sum(bool(item['errors']) for item in results)
print(len(results), 'interface checks,', bad, 'failed')
raise SystemExit(bool(bad))
