"""Local illustrative views. Launch the dev server as described in PREVIEW-LOCALLY.md."""
from pathlib import Path
import json
import os
from playwright.sync_api import sync_playwright, expect

OUT = Path(os.getenv("AUDIT_DIR", "responsive-results"))
OUT.mkdir(parents=True, exist_ok=True)
BASE = "http://127.0.0.1:%d/preview/" % int(os.getenv("PORT", "3196"))
checks = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("AURYN_CHROMIUM_PATH"))
    page = browser.new_page(reduced_motion="reduce", has_touch=True)
    page.add_init_script("localStorage.setItem('auryn-product-theme', 'system')")
    page.set_default_timeout(20000)
    faults = []
    page.on('pageerror', lambda error: faults.append(str(error)))
    for route, target in [
        ("overview", "[data-session-change]"),
        ("discover", "[data-screen-guide]"),
        ("portfolio", "[data-asset-mix]"),
        ("watchlist", "[data-watch-tools]"),
        ("research", "main h1"),
    ]:
        page.set_viewport_size({"width":402,"height":874})
        page.goto(BASE+route, timeout=90000)
        page.locator(target+":visible").first.wait_for()
        for width in (320, 402, 768, 1024, 1440):
            page.set_viewport_size({"width":width,"height":874 if width<768 else 1000})
            for theme in ("light", "dark"):
                page.emulate_media(color_scheme=theme)
                page.wait_for_function("m=>document.documentElement.dataset.theme===m",arg=theme)
                page.evaluate("()=>document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))")
                errors=page.evaluate(r"""([route, selector])=>{
                  const errors=[];
                  const list=s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length);
                  const box=e=>e.getBoundingClientRect();
                  const near=(a,b)=>Math.abs(a-b)<1.5;
                  const check=(ok,key)=>{if(!ok)errors.push(key)};
                  const all=list(selector);
                  check(all.length>0,'missing view');
                  for (const e of all) check(box(e).left>=-1 && box(e).right<=innerWidth+1 && e.scrollWidth<=e.clientWidth+1,'clipping');
                  if(route==='overview'){
                    check(all.length===3,'three movers');
                    const changes=all.map(el=>parseFloat(el.parentElement.innerText));
                    const max=Math.max(...changes.map(Math.abs));
                    all.forEach((e,i)=>{
                      const mark=box(e.querySelector('i')), track=box(e);
                      check(near(changes[i]<0?mark.right:mark.left,track.left+track.width/2),'move origin');
                      check(near(mark.width,track.width*Math.abs(changes[i])/max/2),'move length');
                    });
                  }
                  if(route==='discover'){
                    const guide=list('[data-screen-guide] dl>div').map(box);
                    // The copy wraps as two full-width rows when two 138px cells cannot fit.
                    const panel=box(all[0].querySelector('dl'));
                    check(guide.length===2 && near(guide[0].width,guide[1].width),'guide width');
                    if (innerWidth===320) {
                      check(near(guide[0].width,panel.width-2) && near(guide[1].top,guide[0].bottom+1)
                        && near(guide[0].left,guide[1].left),'stacked guide');
                    } else {
                      check(near(guide[0].top,guide[1].top) && near(guide[0].right+1,guide[1].left)
                        && near(guide[0].bottom,guide[1].bottom),'guide columns');
                    }
                    check(list('[data-screen-guide] dl>div').every(e=>e.scrollWidth<=e.clientWidth+1),'clipped guide');
                  }
                  if(route==='portfolio'){
                    const vals=list('[data-asset-mix] b').map(e=>parseFloat(e.innerText));
                    const fill=all[0].querySelector('i');
                    check(vals.length===2&&Math.abs(vals[0]+vals[1]-100)<.11,'allocation total');
                    check(near(box(fill).width,box(fill.parentElement).width*vals[0]/100),'allocation length');
                  }
                  if(route==='watchlist'){
                    for(const label of ['All moves','All assets']){
                      check(list('main button[aria-pressed=true]').some(b=>b.textContent.replace(/\s+/g," ").trim().startsWith(label)),label);
                    }
                  }
                  if(route==='research'){
                    check(document.querySelector('main').innerText.includes('Saved companies'),'saved list');
                    check(list('main input, main [role=searchbox]').length>0,'search input');
                  }
                  return errors;
                }""",[route,target])
                errors.extend(faults)
                faults.clear()
                checks.append(dict(view=route,width=width,theme=theme,errors=errors))
                if errors:
                    print(checks[-1],flush=True)
                if os.getenv("CAPTURE") and width in (320,402,1440):
                    page.screenshot(path=str(OUT/f"{route}{theme}{width}.png"))
        if route=="watchlist":
            page.set_viewport_size({"width":402,"height":874})
            page.get_by_role("button", name="Stocks",exact=True).tap()
            selected=page.get_by_role("button", name="All assets",exact=True)
            expect(selected).to_have_attribute("aria-pressed","false")
            expect(page.get_by_role("button", name="All moves")).to_have_attribute("aria-pressed","true")
            selected.tap()
            expect(selected).to_have_attribute("aria-pressed","true")
    browser.close()
(OUT/"workspaces.json").write_text(json.dumps(checks,indent=2))
bad=sum(bool(item["errors"]) for item in checks)
print(f"{len(checks)} workspace checks, {bad} failed.")
raise SystemExit(int(bad>0))
