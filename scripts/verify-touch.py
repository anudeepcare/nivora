"""Touch checks on the local AURYN preview. See verify-responsive.py for setup."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

url = 'http://127.0.0.1:' + str(int(os.getenv('PORT', '3196'))) + '/preview/'
out = Path(os.getenv('AUDIT_DIR', 'responsive-results'))
out.mkdir(exist_ok=True, parents=True)
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv('AURYN_CHROMIUM_PATH'),
                                args=['--disable-dev-shm-usage'])
    page = browser.new_page(is_mobile=True, has_touch=True, viewport={'width':402,'height':874})
    page.add_init_script("localStorage.setItem('auryn-product-theme','system')")
    page.set_default_timeout(15000)
    faults = []
    page.on('pageerror', lambda err: faults.append(str(err)))
    cdp = page.context.new_cdp_session(page)
    cdp.send('Emulation.setSafeAreaInsetsOverride', {'insets':{'top':62,'bottom':34}})
    def capture(name, target=None):
        if target:
            target.evaluate('e=>e.scrollIntoView({block:"center",behavior:"instant"})')
        for mode in ('light','dark'):
            page.emulate_media(color_scheme=mode)
            page.wait_for_function("m=>document.documentElement.dataset.theme===m",arg=mode)
            page.wait_for_timeout(320)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"),name
            if name == 'TodayMarkets':
                contrast = page.locator('[data-today-summary]:visible').evaluate('''panel => {
                    const rgb = value => value.match(/[0-9.]+/g).map(Number);
                    const bg = rgb(getComputedStyle(panel).backgroundColor);
                    if (bg[3] === 0) return 0;
                    const lum = c => c.slice(0,3).reduce((v,n,i) => {
                        const x = n/255;
                        return v+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
                    },.05);
                    const ratios = [...panel.querySelectorAll('h2,span,dt a,dd b,dd small')].map(el => {
                        const r = lum(rgb(getComputedStyle(el).color))/lum(bg);
                        return Math.max(r,1/r);
                    });
                    return ratios.length ? Math.min(...ratios) : 0;
                }''')
                assert contrast >= 4.5, (mode,contrast)
            page.screenshot(path=str(out/(name+'402'+mode+'.png')))
        print(name, 'ok',flush=True)
    page.goto(url+'overview',timeout=90000)
    group=page.locator('[aria-label="Briefing view"]')
    for label in ['Following','Markets','More','News']:
        control=group.get_by_role('button',name=label,exact=True)
        control.tap()
        expect(control).to_have_attribute('aria-pressed','true')
        capture('Today'+label)
    page.goto(url+'research/APP',timeout=90000)
    expect(page.locator('[data-company-mast]').first).to_be_visible()
    picker=page.locator('select[aria-label="Research section"]')
    page.wait_for_timeout(1100)
    picker.select_option(label='Pace')
    page.locator("[data-active-lens=Pace]").wait_for()
    page.wait_for_timeout(600)
    month=page.locator('[aria-label="Monthly Pace readings"]:visible button').first
    month.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
    page.wait_for_timeout(300)
    month.tap()
    expect(month).to_have_attribute('aria-pressed','true')
    capture('MonthTap',month)
    zone=page.locator('[aria-label="Pace historical evidence"]:visible').first
    expect(zone).to_be_visible()
    capture('Zone',zone)
    picker.select_option(label='Events')
    calendar=page.locator('[aria-label="Company events calendar"]:visible')
    day=calendar.locator('button[aria-label*="supplied events"]:enabled').first
    day.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
    page.wait_for_timeout(300)
    day.tap()
    expect(day).to_have_attribute('aria-pressed','true')
    capture('DayTap',calendar)
    picker.select_option(label='Options')
    detail=page.locator('[aria-label="Contract activity list"] details:visible').first
    detail.locator('summary').tap()
    expect(detail.locator('p')).to_be_visible()
    capture('ContractTap',detail)
    assert not faults, faults
    browser.close()
