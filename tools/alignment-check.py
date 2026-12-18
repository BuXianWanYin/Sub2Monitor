"""Run after npm run build: python -B tools/alignment-check.py (Playwright + Chrome).

Only reads dist/index.html. Uses ephemeral Chromium storage and an in-memory
desktop bridge; no real profile, network, system clipboard or screenshots.
"""
import os
from pathlib import Path

from playwright.sync_api import sync_playwright


DIST = Path(__file__).resolve().parents[1] / "dist" / "index.html"
VIEWPORTS = [
    (516, 1163), (516, 837), (320, 800), (360, 830), (390, 870),
    (446, 910), (460, 950), (475, 910), (476, 910), (480, 910),
    (500, 960), (520, 850), (550, 880), (650, 920), (768, 940),
    (960, 824), (1160, 900),
]
BRIDGE = r"""(() => {
  const sites = ["S2","S4-华东中心-高峰值长名称","P1"].map((name,i)=>({
    id:'demo'+i,name,interval:60,per:20,color:['#00b779','#137fff','#9250f7'][i],
    url:'https://example.invalid',enabled:true,authMode:'key',authenticated:true
  }))
  window.sub2 = {platform:'win32', demo:false, async invoke(op, v={}) {
    if(op==='list')return sites
    if(op==='widget')return {open:false,mode:'vertical',ids:[],detached:[]}
    const i=sites.findIndex(s=>s.id===v.id)
    const at=Date.now()
    if(op==='alerts')return {items:[{
      code:i===0?529:429,at:at-2000*(i+1),id:'event'+i,
      account:['node-01','node-123-with-a-long-test-display-name',''][i]
    }],issue:'',authFailed:false}
    if(op!=='poll')return false
    return {at,minutes:v.minutes,authFailed:false,issues:[],
      users:[342,1019,0][i],rpm:[2160,3840,0][i],available:[178,126,0][i],
      cpu:[22,25,2][i],ram:[9,33,3][i],sla:[99.98,98.94,null][i],
      ttft:[7954,11938,null][i],e429:[8,15246,0][i],e529:[1,21,0][i],
      today:[44128.31,254293.74,13.57][i],total:[389804.31,632121.83,4198.90][i],
      tokens:[375120000000,138610000000,44100000][i],tpm:[54870000,61230000,0][i]
    }
  }}
})()"""

# Compare DOM anchors, not individual glyph bounds. All distances are CSS px.
MEASURE = r"""async () => {
  await document.fonts.ready
  await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done))))
  const cards=Array.from(document.querySelectorAll('#cards .pr-card'))
  const events=Array.from(document.querySelectorAll('#events .event'))
  const faults=[],delta={}
  const rect=e=>e.getBoundingClientRect()
  const pretty=values=>values.map(v=>Number(v.toFixed(2))).join(',')
  function anchor(rows,selector,optional=false){
    const boxes=rows.map(row=>row.querySelector(selector)).filter(e=>e&&e.offsetWidth).map(rect)
    if(boxes.length<(optional?2:rows.length)){
      faults.push(selector+' missing ('+boxes.length+'/'+rows.length+')')
      return
    }
    const x=boxes.map(r=>r.left)
    const d=Math.max(...x)-Math.min(...x)
    delta[selector]=Number(d.toFixed(2))
    if(d>1)faults.push(selector+' dx='+d.toFixed(2)+' ['+pretty(x)+']')
  }
  if(cards.length!==3)throw Error('expected 3 station cards')
  if(events.length<3||!events.some(e=>e.querySelector('.source').textContent.includes('华东中心')))
    throw Error('missing mixed-length alert sources')
  for(const key of ['users','rpm','available','cpu','ram','sla','ttft','today','total','tokens','tpm']){
    anchor(cards,'.pr-'+key)
    anchor(cards,'.pr-'+key+' .pr-value')
  }
  for(const name of ['.pr-min','.pr-plot','.pr-more','.pr-cpu .pr-ring','.pr-ram .pr-ring',
    '[data-code="429"]','[data-code="529"]'])anchor(cards,name)
  if(cards[0].querySelector('.pr-slash'))anchor(cards,'.pr-slash')
  if(cards[0].dataset.compact==='true'){
    const centers=['.pr-users','.pr-plot','.pr-rpm','.pr-available'].map(q=>{
      const r=rect(cards[0].querySelector(q));return r.y+r.height/2
    })
    if(Math.max(...centers)-Math.min(...centers)>1)
      faults.push('compact centers y=['+pretty(centers)+']')
  }
  for(const name of ['time','.source','.tag','.log-main'])anchor(events,name)
  anchor(events,'.copy',true)
  if(cards[2].querySelector('.pr-ttft .pr-value').textContent!=='—')
    faults.push('missing TTFT incorrectly converted to a number')
  const gaps=cards.slice(1).map((el,i)=>rect(el).top-rect(cards[i]).bottom)
  if(gaps.some(n=>Math.abs(n-6)>.1))faults.push('gaps='+pretty(gaps))
  const spans=new Set()
  for(const e of document.querySelectorAll('#cards,.pr-card,.pr-top,.pr-low,.pr-usage,.pr-chip,.pr-chips,#strip,#title,.feedbar,.event')){
    if(e.clientWidth&&e.scrollWidth>e.clientWidth+1)
      spans.add((e.id||e.className)+' overflow='+(e.scrollWidth-e.clientWidth))
  }
  return {delta,gaps:pretty(gaps),faults:faults.concat([...spans])}
}"""


def run():
    if not DIST.exists():
        raise SystemExit("Build the application first: npm run build")
    issues = []
    with sync_playwright() as pw:
        options = {"headless": True}
        if os.environ.get("CHROME_EXE"):
            options["executable_path"] = os.environ["CHROME_EXE"]
        elif os.name == "nt":
            options["channel"] = "chrome"
        browser = pw.chromium.launch(**options)
        page = browser.new_page(locale="zh-CN", offline=True, viewport={"width": 516, "height": 1163})
        page.on("pageerror", lambda e: issues.append(str(e)))
        page.set_default_timeout(5000)
        page.add_init_script(BRIDGE)
        page.goto(DIST.as_uri())
        page.locator('#app[data-ready=true] article').first.wait_for()
        if page.locator('#usage').get_attribute('aria-expanded') != 'true':
            page.locator('#usage').click()
        page.locator('#events .event').nth(2).wait_for(state='attached')
        for mode in ('prism', 'prism-compact'):
            page.set_viewport_size({"width": 516, "height": 1163})
            page.locator('#views').click()
            page.locator(f'[data-mode="{mode}"]').click()
            page.locator('[data-act="view-apply"]').click()
            page.locator('#cards.board-' + mode).wait_for()
            page.mouse.move(1, 1)
            for w, h in VIEWPORTS:
                page.set_viewport_size({"width": w, "height": h})
                r = page.evaluate(MEASURE)
                label = f'{mode} {w}x{h}'
                if w == 516:
                    print(label, 'gap=' + r['gaps'], 'max_dx=', max(r['delta'].values()),
                          ' '.join(f"{k}={v}" for k, v in r['delta'].items()
                                   if k in ['.pr-sla','.pr-ttft','.pr-total','.pr-tpm','.pr-tokens',
                                            '.pr-min','[data-code="529"]','.tag']))
                if r['faults']:
                    issues.append(label + ' ' + '; '.join(r['faults']))
        browser.close()
    if issues:
        raise SystemExit('\n'.join(issues))
    print(f'PASS: {len(VIEWPORTS)*2} layout checks, <=1px column drift; 6px gaps; no horizontal overflow')


if __name__ == '__main__':
    run()
