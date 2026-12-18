from playwright.sync_api import sync_playwright
from pathlib import Path
import os
root=Path(__file__).resolve().parent.parent
(root/'artifacts').mkdir(exist_ok=True)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('CHROME_EXE') or None,headless=True)
 for name,w,h,touch in [('desktop',480,980,False),('mobile',393,852,True),('narrow',360,800,True),('wide',768,1024,True)]:
  context=b.new_context(viewport={'width':w,'height':h},has_touch=touch,is_mobile=touch,locale='zh-CN')
  page=context.new_page()
  errors=[]
  page.on('pageerror',lambda e:errors.append(e.message))
  if not touch:page.add_init_script("window.sub2={platform:'win32',demo:true,invoke:async()=>false}")
  page.goto((root/'dist/index.html').as_uri())
  page.wait_for_selector('#app[data-ready=true]',timeout=5000)
  assert page.locator('article').count()==3
  def shot(n):
   page.screenshot(path=root/('artifacts/'+n+'.png'))
  shot(name)
  over=page.evaluate("""()=>Array.from(document.querySelectorAll('.mini,.metric,.lead,.cardstats,.readout,.costline,.money,#title,.totals,#strip,#cards,.metric strong')).filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>[e.className,e.clientWidth,e.scrollWidth])""")
  print(name,'overflows',over,'cards',page.locator('article').first.bounding_box(),flush=True)
  assert not over, over
  if page.locator('#period').is_visible():
   page.locator('#period').click()
   page.locator('dialog [data-act=range-60]').click()
  else: page.locator('#ranges [data-duration="60"]').click()
  assert page.locator('#ranges [data-duration="60"]').get_attribute('aria-pressed')=='true'
  page.locator('#manage').click()
  page.locator('.switch').last.click()
  assert page.locator('article').count()==2
  if name=='mobile':shot('sites')
  page.locator('dialog [data-act=dismiss]').first.click()
  page.locator('#tools [data-act=add]').click()
  if name=='mobile':shot('add')
  assert page.locator('#key').is_disabled()
  page.locator('dialog [data-act=dismiss]').first.click()
  page.locator('#usage').click()
  page.locator('[data-act=privacy]').first.click()
  assert '••••' in page.locator('#summary').inner_text()
  assert not errors,errors
  context.close()
 # Local recording bridge for the normal UI. No actual HTTP, vault or account.
 context=b.new_context(viewport={'width':480,'height':980},locale='zh-CN')
 p=context.new_page()
 page_errors=[]
 p.on("pageerror",lambda e:page_errors.append(e.message))
 p.add_init_script("""(()=>{
 let rows=[]
 const frame={at:Date.now(),minutes:5,users:401,available:23,rpm:200,tpm:4500000,today:52.34,total:123.45,tokens:3000000,cpu:30,ram:33,sla:99.1,ttft:400,e429:2,e529:1,authFailed:false,issues:[]}
 window.sub2={platform:'win32',demo:false,async invoke(op,v={}){
  if(op==='window')return false
  if(op==='poll'||op==='test')return {...frame,minutes:v.minutes||5}
  if(op==='save')rows=[{name:v.name,id:'a1',enabled:true,url:v.url,color:v.color,interval:v.interval,per:v.per}]
  if(op==='toggle')rows=rows.map(x=>({...x,enabled:v.enabled}))
  if(op==='remove')rows=[]
  return [...rows]
 }}
 })()""")
 p.goto((root/'dist/index.html').as_uri())
 p.wait_for_selector('#app[data-ready=true]')
 assert p.get_by_text('连接第一个站点').is_visible()
 p.screenshot(path=root/'artifacts/first-launch.png')
 p.locator('#tools [data-act=add]').click()
 p.locator('#name').fill('测试站')
 p.locator('#url').fill('https://demo.invalid')
 p.screenshot(path=root/'artifacts/add-desktop.png')
 p.locator('#key').fill('not-a-real-credential')
 p.locator('[data-act=test]').click()
 p.get_by_text('已连接 · 并发 401 · 可用 23').wait_for()
 p.locator('[data-act=save]').click()
 p.wait_for_selector('article')
 p.locator('#minimum').get_by_text('21', exact=True).wait_for(timeout=4000)
 assert p.locator('#allAccounts').inner_text()=='23'
 p.locator('#manage').click()
 p.locator('.switch').click()
 assert p.locator('article').count()==0
 p.locator('.switch').click()
 assert p.locator('article').count()==1
 p.locator('[data-act=edit]').click()
 assert p.locator('#key').input_value()==''
 p.locator('[data-act=remove]').click()
 p.locator('[data-act=confirm]').click()
 assert p.locator('article').count()==0
 assert not page_errors,page_errors
 print('PASS isolated UI: empty, add, test, save, 401/20=21, pause, resume, edit, remove')
 context.close()
 b.close()
