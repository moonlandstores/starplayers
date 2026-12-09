from playwright.sync_api import sync_playwright
from pathlib import Path
import json, urllib.request, base64
base='http://127.0.0.1:18765';out=Path(__file__).parent
# Offline browser fixture: browser networking is restricted in this environment.
# Bridge local test API directly and embed the exact same asset bytes and source.
root=out.parent
assets={p.name:'data:image/webp;base64,'+base64.b64encode(p.read_bytes()).decode() for p in (root/'frontend/public/images/chicken').glob('*.webp')}
source=(root/'frontend/src/games/chicken/chicken-scene.js').read_text().replace('export function mountChicken','function mountChicken').replace("'/images/chicken/'+name+'.webp'", "ASSETS[name+'.webp']")
for n,data in assets.items():
 if n in ('chicken-road-logo.webp','starplayers-loading-logo.webp'):source=source.replace('/images/chicken/'+n,data)
style=(root/'frontend/src/games/chicken/chicken.css').read_text()
def bridge(p,b=None):
 req=urllib.request.Request(base+'/api'+p,data=None if b is None else json.dumps(b).encode(),headers={'Content-Type':'application/json'})
 return json.loads(urllib.request.urlopen(req).read())
def launch(page):
 page.set_content('<meta name="viewport" content="width=device-width,initial-scale=1"><style>'+style+'</style><div id="app"></div>')
 page.evaluate("""()=>{Object.defineProperty(window,'localStorage',{value:{getItem:()=>null,setItem:()=>{}}});if(!crypto.randomUUID)crypto.randomUUID=()=> 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return (c==='x'?r:(r&3|8)).toString(16)});}""")
 page.add_script_tag(content='const ASSETS='+json.dumps(assets)+';'+source+";window.cleanup=mountChicken(document.querySelector('#app'),{api:(p,b)=>window.qaApi(p,b??null),onExit:()=>{}});")

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':900});errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.expose_function("qaApi",bridge);launch(page);page.locator('.cr-loading').wait_for(state='hidden');page.screenshot(path=str(out/'desktop-ready.png'))
 page.locator('[data-play]').click();page.locator('[data-go]').wait_for(state='visible');page.wait_for_function("document.querySelector('[data-go]') && !document.querySelector('[data-go]').disabled");assert page.locator('[data-balance]').inner_text()=='640';page.locator('[data-go]').click();page.wait_for_function("document.querySelector('[data-go]') && !document.querySelector('[data-go]').disabled");page.screenshot(path=str(out/'desktop-active.png'));page.locator('[data-finish]').click();page.locator('.cr-result').wait_for(state='visible');assert page.locator('[data-result-mult]').inner_text()=='1.07×';page.screenshot(path=str(out/'desktop-result.png'));page.locator('[data-reset]').click();page.wait_for_function("!document.querySelector('[data-play]').disabled");bridge('/qa/collision');page.locator('[data-play]').click();page.locator('.cr-result').wait_for(state='visible');assert page.locator('[data-result-title]').inner_text()=='COLLISION';page.screenshot(path=str(out/'desktop-collision.png'));page.locator('[data-reset]').click();page.wait_for_function("!document.querySelector('[data-play]').disabled");bridge('/qa/success');
 for width in [320,360,375,390,414,430]:
  page.set_viewport_size({'width':width,'height':844});page.wait_for_timeout(150);assert page.locator('[data-play]').is_visible();assert page.evaluate('document.querySelector(".cr-game").scrollWidth<=innerWidth');assert page.locator('[data-play]').bounding_box()['y']+page.locator('[data-play]').bounding_box()['height']<=844
  if width==390:page.screenshot(path=str(out/'mobile-ready.png'))
 page.set_viewport_size({'width':390,'height':844});page.locator('[data-play]').click();page.wait_for_function("document.querySelector('[data-go]') && !document.querySelector('[data-go]').disabled");page.locator('[data-go]').click();page.wait_for_function("document.querySelector('[data-go]') && !document.querySelector('[data-go]').disabled");page.screenshot(path=str(out/'mobile-active.png'));page.evaluate("window.cleanup()" );page.evaluate("()=>{window.cleanup=mountChicken(document.querySelector('#app'),{api:(p,b)=>window.qaApi(p,b??null),onExit:()=>{}});}");page.wait_for_function("document.querySelector('[data-go]') && !document.querySelector('[data-go]').disabled");assert page.locator('[data-finish]').is_visible();page.locator('[data-finish]').click();page.locator('.cr-result').wait_for(state='visible');assert not errors,errors
 print('Chromium: desktop start/GO/finish/reset, deterministic collision, mobile widths 320–430, reload/resume, zero page errors: PASS');b.close()
