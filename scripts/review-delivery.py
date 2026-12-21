"""Runs an isolated interactive email/push UI check. No provider, account, or server."""
from pathlib import Path
import os,subprocess,tempfile
from playwright.sync_api import sync_playwright

with tempfile.TemporaryDirectory() as d, sync_playwright() as p:
    html=Path(d)/'delivery.html'
    subprocess.run(['node','scripts/review-delivery.mjs',str(html)],check=True)
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM'))
    page=b.new_page(viewport={'width':320,'height':760})
    page.set_default_timeout(15000)
    page.on('pageerror',lambda e: print('Page error',e,flush=True))
    page.route("http**",lambda r:r.abort())
    page.goto(html.as_uri())
    page.locator('.panel>summary').click()
    def check():
        for width in (320,390,768,1100):
            page.set_viewport_size({'width':width,'height':800})
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    def button(name): return page.get_by_role('button',name=name,exact=True)
    check()
    page.get_by_text('Email alerts',exact=False).first.click()
    assert button('Test email').count()==0
    assert button('Enable on this device').is_disabled()
    page.locator('.schedule>summary').click()
    page.get_by_role('checkbox',name='Quiet hours').check()
    check()
    button('Save preferences').click()
    page.once('dialog',lambda d:d.dismiss())
    button('Test email').click()
    assert len(page.evaluate("inspectTests()"))==1
    page.once('dialog',lambda d:d.accept())
    button('Test email').click()
    page.get_by_text('Test queued.',exact=False).wait_for()
    button('Enable on this device').click()
    page.once('dialog',lambda d:d.accept())
    page.get_by_role('button',name='Send test to').click()
    page.locator('fieldset').last.get_by_text('Test queued.',exact=False).wait_for()
    check()
    records=page.evaluate("inspectTests()")
    assert [r['op'] for r in records]==['settings','test','register','test'], records
    assert records[1]['channel']=='email' and records[3]['channel']=='web' and records[3]['id']=='browser'
    print('Delivery settings, quiet hours, disabled test, cancel, confirmation, email and web payloads passed at four widths')
    def variant(name):
        page.goto('about:blank')
        page.goto(html.as_uri()+'#'+name)
        page.locator('.panel>summary').click()
        automatic.wait_for()

    def checkbox(name): return page.get_by_role('checkbox', name=name)
    automatic=checkbox('Automatic checks')
    email=checkbox('Email alerts')
    moves=checkbox('Holding moves')
    brief=checkbox('Daily portfolio email')
    save=button('Save preferences')
    variant('default')
    for theme in ('light','dark'):
        page.evaluate("t=>document.documentElement.dataset.theme=t",theme)
        check()
        for width in (320,390,768,1100):
            page.set_viewport_size({'width':width,'height':800})
            assert page.evaluate("Array.from(document.querySelectorAll('label')).filter(e=>e.clientWidth).every(e=>e.scrollWidth<=e.clientWidth+1 && e.getBoundingClientRect().height>=44)")
    assert moves.is_disabled() and brief.is_disabled()
    assert not moves.is_checked() and not brief.is_checked()
    automatic.check()
    assert moves.is_enabled() and brief.is_disabled()
    moves.check()
    email.check()
    assert brief.is_enabled() and not brief.is_checked()
    brief.focus()
    page.keyboard.press('Space')
    assert brief.is_checked()
    page.locator('.schedule>summary').click()
    checkbox('8 AM briefing').check()
    page.get_by_role('spinbutton',name='Portfolio drop').fill('7.5')
    check()
    save.click()
    def submitted(): return page.evaluate('inspectTests().at(-1).settings')
    both=submitted()
    assert both['holdingMoves'] and both['portfolioBrief'] and both['digest']
    assert both['portfolioDrop']==7.5 and not both['preview']
    email.uncheck()
    assert not brief.is_checked() and brief.is_disabled() and moves.is_checked()
    button('Cancel').click()
    assert brief.is_checked() and moves.is_checked()
    email.uncheck()
    save.click()
    assert submitted()==dict(both,email=False,portfolioBrief=False)
    email.check()
    assert not brief.is_checked()
    brief.check()
    schedule = page.locator('.schedule>summary')
    if not page.get_by_role('spinbutton',name='Portfolio drop').is_visible(): schedule.click()
    page.get_by_role('spinbutton',name='Portfolio drop').fill('101')
    automatic.uncheck()
    assert not moves.is_checked() and not brief.is_checked()
    automatic.check()
    assert page.get_by_role('spinbutton',name='Portfolio drop').input_value()=='7.5'
    assert not moves.is_checked() and not brief.is_checked()
    automatic.uncheck()
    save.click()
    assert submitted()==dict(both,automatic=False,holdingMoves=False,portfolioBrief=False)

    variant('legacy')
    assert not moves.count() and not brief.count()
    automatic.check()
    save.click()
    assert 'holdingMoves' not in submitted() and 'portfolioBrief' not in submitted()
    variant('partial')
    assert moves.is_visible() and not brief.count()
    variant('no-access')
    assert not moves.count() and not brief.count()
    page.locator('.schedule>summary').click()
    assert not page.get_by_role('spinbutton',name='Portfolio drop').count()
    email.uncheck()
    save.click()
    assert not submitted()['holdingMoves'] and not submitted()['portfolioBrief']
    variant('email-down')
    automatic.check()
    assert moves.is_enabled() and email.is_disabled() and brief.is_disabled()
    variant('automatic-down')
    email.check()
    assert automatic.is_disabled() and moves.is_disabled() and brief.is_disabled()
    print('Portfolio opt-ins, prerequisites, opt-out, legacy responses, access, keyboard and light/dark layout passed')
    for key in ('preset','denied'):
        variant(key)
        assert not page.evaluate('inspectTests()')
        button('Enable portfolio alerts').click()
        page.wait_for_function("inspectTests().some(x=>x.op==='settings')")
        batch=page.evaluate('inspectTests()')
        saves=[x['settings'] for x in batch if x['op']=='settings']
        assert len(saves)==1
        prefs=saves[0]
        assert prefs['dailyEmailOnly'] and prefs['dailyMovePush'] and prefs['holdingMoves'] and prefs['portfolioBrief']
        assert prefs['automatic'] and prefs['email'] and not prefs['preview']
        assert len([x for x in page.evaluate('inspectTests()') if x['op']=='register'])==int(key=='preset')
        check()
    print('One-tap portfolio consent and declined push fallback passed')
    b.close()
