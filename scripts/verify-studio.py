"""Interaction and motion checks for the local preview. No account or provider calls."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

out = Path(os.getenv("AUDIT_DIR", "responsive-results"))
out.mkdir(parents=True, exist_ok=True)
base = "http://127.0.0.1:" + os.getenv("PORT", "3000")
results = []


def load(path):
    page.goto(base + path, timeout=90000)
    page.evaluate("document.fonts.ready")
    page.wait_for_timeout(650)


def check(name, selector):
    page.wait_for_timeout(240)
    elements = page.locator(selector).evaluate_all("""els=>els.filter(e=>e.getClientRects().length).map(e=>{
      const r=e.getBoundingClientRect();
      return {label:e.tagName+' '+e.innerText.slice(0,24),left:r.left,right:r.right,
              overflow:e.scrollWidth-e.clientWidth, width:r.width}
    })""")
    assert elements, name
    errors = [e for e in elements if e['left'] < -1 or e['right'] > width+1
              or e['width'] < 1 or e['overflow'] > 2]
    if page.evaluate("document.documentElement.scrollWidth>innerWidth+1"):
        errors.append("page overflow")
    results.append(dict(view=name, width=width, theme=theme, motion=motion, errors=errors+faults))
    if errors or faults:
        print(results[-1], flush=True)
    faults.clear()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("AURYN_CHROMIUM_PATH"),
                                 args=['--disable-dev-shm-usage'])
    for width, theme, motion in [(320,"light","app"), (402,"dark","regular"),
                                  (768,"dark","system"), (1240,"light","regular")]:
        page = browser.new_page(viewport=dict(width=width,height=874), color_scheme=theme,
                                reduced_motion="reduce" if motion=="system" else "no-preference",
                                has_touch=width < 800, is_mobile=width < 800)
        page.set_default_timeout(12000)
        faults = []
        page.on("pageerror", lambda e: faults.append(str(e)))
        page.add_init_script("""
          localStorage.setItem('auryn-product-theme','system')
          localStorage.setItem('auryn-product-motion','%s')
          window.motionLog=[]
          addEventListener('animationstart',e=>motionLog.push(e.animationName))
          const start=Element.prototype.animate
          Element.prototype.animate=function(...args){
            if (['research-content','research-overview'].includes(this.id)) motionLog.push(this.id)
            return start.apply(this,args)
          }
        """ % ("reduce" if motion=="app" else "system"))
        load('/')
        toggle=page.locator('[aria-controls=public-explore]')
        if width<800:
            toggle.tap()
        else:
            toggle.click()
        expect(toggle).to_have_attribute("aria-expanded","true")
        menu=page.locator('#public-explore')
        menu.get_by_role("button",name="Guide",exact=True).click()
        expect(menu.locator('a[href="/track-record"]')).to_be_visible()
        check("Explore", "#public-explore button, #public-explore nav a")
        assert page.evaluate("motionLog.includes('studio-panel')") == (motion=="regular")
        page.keyboard.press('Escape')
        expect(toggle).to_be_focused()
        expect(menu).to_have_count(0)
        load('/help')
        page.get_by_role("button",name="Basics",exact=True).click()
        topic=page.locator('.document-sections details').first
        trigger=topic.locator('summary')
        initial=topic.bounding_box()['height']
        trigger.click()
        check("Help answer", ".document-sections details[open] p, [data-topics] button")
        expanded=topic.bounding_box()['height']
        assert expanded>initial
        trigger.click()
        page.wait_for_timeout(250)
        assert abs(topic.bounding_box()['height']-initial)<1
        # Chromium doesn't dispatch transitionrun for ::details-content. Measure
        # the element itself during a second open and close instead.
        if page.evaluate("CSS.supports('interpolate-size: allow-keywords') && CSS.supports('selector(details::details-content)')"):
            for opening in (True,False):
                heights=topic.evaluate("""(node,open)=>new Promise(resolve=>{
                  const frames=[], start=performance.now()
                  node.open=open
                  function sample(){
                    frames.push(node.getBoundingClientRect().height)
                    if(performance.now()-start>340)resolve(frames)
                    else requestAnimationFrame(sample)
                  }
                  sample()
                })""",opening)
                assert abs(heights[-1]-(expanded if opening else initial))<1
                assert any(initial+0.5<h<expanded-0.5 for h in heights)==(motion=="regular"),(width,opening,heights)
        page.get_by_role("button",name="All topics",exact=True).click()
        q=page.get_by_label('Find a topic')
        q.fill(' Pace ')
        expect(page.locator(".document-sections details[open]").first).to_be_visible()
        check("Help search", ".document-sections details[open]")
        page.get_by_role("button",name="Clear search").click()
        expect(q).to_have_value('')
        load('/login')
        page.get_by_role("button",name="Create an account").click()
        page.locator('.mp-auth-form details summary').first.click()
        expect(page.locator('#auryn-signup-name')).to_be_visible()
        check("Create account", ".mp-auth-panel, .mp-social-button, .mp-auth-form input:not([type=checkbox])")
        page.locator(".mp-switch-auth button").click()
        page.get_by_role("button",name="Forgot password?").click()
        expect(page.locator(".mp-auth[data-auth-mode=reset]")).to_be_visible()
        check("Reset", ".mp-auth-panel, input[type=email], .mp-form-submit")
        load('/preview/research/MSFT')
        picker=page.locator("select[aria-label='Research section']")
        page.locator('[data-metrics-sheet]').wait_for()
        check("Metrics", '[data-metrics-sheet], [aria-label="Company metric tape"] button')
        monthly = page.locator('[data-metrics-sheet] details:has([aria-label="Monthly Pace readings"])')
        expect(monthly).to_have_count(1)
        monthly.locator(':scope > summary').click()
        check("Monthly readings", '[aria-label="Monthly Pace readings"] button')
        monthly.locator(':scope > summary').click()
        page.evaluate("motionLog.length=0")
        for label,key in [('Technicals','Technicals'),('Events','News'),('Atlas','Snapshot'),('Technicals','Technicals')]:
            if width < 768 or picker.is_visible():
                picker.select_option(label=label)
            else:
                page.locator('[data-research-nav=primary] button[data-section='+key+']').click()
        expect(page.locator('#research-overview')).to_be_hidden()
        expect(page.locator('#research-content[data-desk=Technicals]')).to_be_visible()
        page.locator("[data-atlas=signals]").first.wait_for()
        check("Rapid switch", "[data-atlas=signals] section[data-tone], [data-atlas=levels]")
        assert page.evaluate("motionLog.includes('research-content')") == (motion=="regular")
        assert page.evaluate("document.querySelector('#research-content').getAnimations().length")==0
        assert page.evaluate("new URL(location.href).searchParams.get('tab')")== "Technicals"
        print(width,theme,motion,"checked",flush=True)
        page.close()
    browser.close()
(out/'studio.json').write_text(json.dumps(results,indent=2))
print(len(results),'interaction checks')
assert not any(r["errors"] for r in results)
