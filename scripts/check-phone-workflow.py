"""Run alongside the local preview server described in verify-responsive.py."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

base = 'http://127.0.0.1:' + str(int(os.getenv('PORT', '3196')))
out = Path(os.getenv('AUDIT_DIR', 'responsive-results'))
out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('AURYN_CHROMIUM_PATH') or None)
    page = browser.new_page(is_mobile=True, has_touch=True, reduced_motion='reduce')
    page.add_init_script("Object.defineProperty(navigator,'standalone',{get:()=>true})")
    for width in (320, 402):
        page.set_viewport_size(dict(width=width, height=874))
        for route, ready in [('overview','.approved-home'),('research','[data-saved-companies]'),
                             ('options','#stock-screener-title'),('watchlist','[data-watch-company]'),
                             ('portfolio','[aria-label="Portfolio summary"]'),('research/MSFT','[data-company-mast]')]:
            page.goto(base+'/preview/'+route,wait_until='domcontentloaded',timeout=180000)
            page.locator(ready).first.wait_for()
            page.evaluate("document.fonts.ready.then(()=>true)")
            def capture(label):
                page.screenshot(path=str(out/f"{width}-{label}.png"))
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), (width,label)
            capture(route.replace('/','-'))
            dock = page.locator('[aria-label="Mobile navigation"] a')
            sizes = dock.evaluate_all('links=>links.map(a=>a.offsetWidth)')
            assert len(sizes)==5 and min(sizes)>=44 and max(sizes)-min(sizes)<=1, sizes
            if route=='options':
                choice = page.locator('[aria-label="Examples for condition one"] button').nth(1)
                choice.click()
                assert choice.get_attribute('aria-pressed')=='true'
                capture('filter')
            if route=='watchlist':
                toggle = page.locator('button[aria-controls^="watch-evidence-"]:visible').first
                toggle.click()
                assert toggle.get_attribute('aria-expanded')=='true'
                capture('condition')
                toggle.click()
            if route=='portfolio':
                item = page.locator('[data-position-detail]').first
                item.locator('summary').click()
                item.locator('[data-holding-actions]').wait_for()
                capture('position-expanded')
                item.locator('summary').click()
                capture('position-list')
                rows = page.locator('summary').filter(has_text=r'Portfolio X-ray')
                rows.first.wait_for()
                heights = []
                for title in ('Portfolio X-ray','All holdings scenario','About these values'):
                    button = page.locator('summary').filter(has_text=title).first
                    heights.append(button.bounding_box()['height'])
                    button.click()
                    assert button.evaluate('e=>e.parentElement.open')
                    capture(title.split()[0])
                    button.click()
                assert min(heights)>=44 and len(set(heights))==1, heights
            if route=='research/MSFT':
                nav = page.locator('[data-research-nav="primary"]')
                for button in nav.locator('button[data-section]').all():
                    button.click()
                    nav.locator('button[aria-current="page"]').filter(has_text=button.inner_text()).wait_for()
                    page.locator('[data-research-section]:visible [role=status]').filter(has_text='Opening').first.wait_for(state='hidden')
                    capture(button.inner_text().strip())
                nav.locator('button[aria-controls="ask-auryn"]').click()
                page.locator('#ask-auryn[open]').wait_for()
                capture('Ask')
    browser.close()
