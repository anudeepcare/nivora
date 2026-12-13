"""With the preview server running, use the same env vars as verify-responsive.py.
Test actual grid geometry, comparison math, and mobile interactions on the APP fixture.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(os.getenv("AUDIT_DIR", "responsive-results"))
OUT.mkdir(parents=True, exist_ok=True)
WIDTHS = (320, 375, 402, 430, 768, 849, 850, 860, 861, 1024, 1440, 2048)
URL = "http://127.0.0.1:%d/preview/research/APP" % int(os.getenv("PORT", "3196"))
AUDIT = r"""(grid, view) => {
  const errors=[], values=[];
  const check=(ok,reason)=>{if(!ok) errors.push(reason)};
  const near=(a,b)=>Math.abs(a-b)<2;
  const box=e=>e.getBoundingClientRect();
  const number=e=>parseFloat(e.textContent.replace(/[$,%]/g,'').replace('−','-'));
  const cells=[...grid.children], first=box(cells[0]);
  const fits=e=>box(e).left>=-1 && box(e).right<=innerWidth+1 && e.scrollWidth<=e.clientWidth+1;
  check(fits(grid)&&document.documentElement.scrollWidth<=innerWidth+1,'overflow');
  const marker=document.querySelector('[data-close-track] i');
  check(marker && box(marker).width>0 && fits(marker.closest('summary')),'closing range');
  if (view==='Options') {
    const cols=innerWidth<=860 ? 2 : 4;
    check(cells.length===4,'snapshot count');
    cells.forEach((e,i)=>{
      check(fits(e)&&near(first.width,box(e).width),'metric width '+i);
      check(near(box(e).top,first.top)===(i<cols),'metric row '+i);
      check(near(box(e).left,box(cells[i%cols]).left),'metric alignment '+i);
    });
    return {errors,values};
  }
  const expected=['bear','base','bull'];
  const ref=number(grid.parentElement.querySelector('[data-price-key] b'));
  check(cells.length===3,'case count');
  check(new Set(cells.map(e=>getComputedStyle(e).backgroundImage)).size===3,'missing case color');
  const prices=cells.map(e=>number(e.querySelector('strong')));
  const max=Math.max(ref,...prices);
  const y=box(grid.querySelector('strong')).y;
  cells.forEach((e,i)=>{
    const price=e.querySelector('strong'), bar=e.querySelector('[data-value-bar]');
    const gap=e.querySelector('[data-gap]'), value=prices[i];
    check(e.dataset.outcome===expected[i] && e.innerText.toLowerCase().includes(expected[i]),'label '+i);
    check(fits(e)&&near(first.width,box(e).width)&&near(first.top,box(e).top),'column '+i);
    check(near(y,box(price).y)&&box(price).height<=parseFloat(getComputedStyle(price).lineHeight)+1,'wrapped price '+i);
    check(near(box(bar.querySelector('i')).width,box(bar).width*value/max),'bar scale '+i);
    check(near(box(bar.querySelector('b')).left-box(bar).left,box(bar).width*ref/max),'reference '+i);
    check(Math.abs(number(gap)-100*(value/ref-1))<.11,'signed change '+i);
    values.push([value,number(gap)]);
  });
  if(view==='Atlas'){
    const stage=grid.closest('[data-stock-overview]'), panels=[...stage.children].map(box);
    check(panels.length===5,'panel count');
    if(innerWidth>=850){
      check(near(panels[0].top,panels[1].top)&&near(panels[1].right,box(stage).right),'top width');
      check(panels.slice(2).every(b=>near(b.top,panels[2].top)&&near(b.width,panels[2].width))
        && near(panels[4].right,box(stage).right),'three lower panels must fill the row');
    } else {
      check(panels.every((b,i)=>near(b.width,panels[0].width)&&(!i||b.top>=panels[i-1].bottom-1)),'mobile stack');
    }
  }
  return {errors,values};
}"""
results=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("AURYN_CHROMIUM_PATH"),
                              args=["--disable-dev-shm-usage"])
    page=browser.new_page(reduced_motion="reduce", has_touch=True, viewport={"width":402,"height":874})
    page.add_init_script("localStorage.setItem('auryn-product-theme','system')")
    page.set_default_timeout(15000)
    page.goto(URL,timeout=90000)
    baseline={}
    for name,selector in [
        ("Atlas","[data-outcomes] [data-trio]"),
        ("Scenarios",'[aria-label="Selected AURYN valuation model"] [data-trio]'),
        ("Options","[data-quote-metrics]"),
    ]:
        grid=page.locator(selector+":visible").first
        grid.wait_for()
        for width in WIDTHS:
            page.set_viewport_size({"width":width,"height":874 if width<768 else 1000})
            for theme in ("light","dark"):
                page.emulate_media(color_scheme=theme)
                page.wait_for_function("m=>document.documentElement.dataset.theme===m",arg=theme)
                page.evaluate("()=>document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))")
                item=grid.evaluate(AUDIT,name)
                if name=="Atlas":
                    baseline[width,theme]=item["values"]
                if name=="Scenarios" and baseline[width,theme]!=item["values"]:
                    item["errors"].append("Atlas disagrees with model")
                results.append(dict(view=name,width=width,theme=theme,**item))
                if item["errors"]:
                    print(results[-1],flush=True)
                if os.getenv("CAPTURE") and width in (320,402,1440):
                    grid.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
                    page.screenshot(path=str(OUT/f"{name}{theme}{width}.png"))
        page.set_viewport_size({"width":402,"height":874})
        if name=="Atlas":
            info=page.locator("[data-quote-context] summary:visible").first
            info.tap()
            page.locator("[data-quote-context][open] p").filter(has_text="diamond").wait_for()
            info.tap()
            grid.locator("button[data-outcome=base]").tap()
        if name=="Scenarios":
            page.locator(".sensitivity summary").first.tap()
            slider=page.locator(".sensitivity input[type=range]:visible").first
            value=page.locator(".sensitivity-values:visible").first
            start=value.inner_text()
            slider.press("ArrowRight")
            assert slider.input_value()=="1" and value.inner_text()!=start
            page.locator(".sensitivity button:visible").first.tap()
            assert slider.input_value()=="0" and value.inner_text()==start
            page.locator('select[aria-label="Research section"]').select_option(label="Options")
    browser.close()
(OUT/"comparisons.json").write_text(json.dumps(results,indent=2))
bad=sum(bool(item["errors"]) for item in results)
print(f"{len(results)} comparison views, {bad} failed. Quote, Atlas link, price slider and reset exercised.")
raise SystemExit(int(bad>0))
