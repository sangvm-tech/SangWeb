import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const read=file=>readFileSync('web/'+file,'utf8')
export async function testMobile(call){
 const get=async(path,mime)=>{
  const res=await call(path,undefined,'')
  assert.equal(res.status,200,path)
  assert.ok(res.headers.get('content-type').startsWith(mime),path)
  return res
 }
 const manifest=await (await get('manifest.webmanifest','application/manifest+json')).json()
 assert.equal(manifest.id,'/')
 assert.equal(manifest.scope,'/')
 assert.equal(manifest.display,'standalone')
 assert.ok(manifest.start_url.startsWith('/?live=1'))
 for(const icon of manifest.icons)await get(icon.src.slice(1),'image/png')
 for(const path of ['app','app?os=ios','app?os=android','app/']){
  const response=await get(path,'text/html')
  const markup=await response.text()
  assert.match(markup,/id="steps-ios"/)
  assert.match(markup,/id="steps-android"/)
  assert.match(markup,/src="\/install-code.svg"/)
  assert.match(response.headers.get('content-security-policy'),/worker-src 'self'; manifest-src 'self'/)
 }
 for (const path of [manifest.start_url,'/staff',...manifest.shortcuts.map(x=>x.url)]){
  const markup=await (await get(path.slice(1),'text/html')).text()
  assert.match(markup,/id="staffLogin"/)
  assert.match(markup,/href="\/manifest.webmanifest"/)
  assert.match(markup,/href="\/app"/)
  assert.match(markup,/src="\/mobile.js"/)
  assert.doesNotMatch(markup,/data-visit=|id="sidebar"/)
 }
 await get('apple-touch-icon.png','image/png')
 for(const file of ['mobile.css','install.css'])await get(file,'text/css')
 await get('mobile.js','text/javascript')
 const svg=await (await get('install-code.svg','image/svg+xml')).text()
 assert.match(svg,/xmlns="http:\/\/www.w3.org\/2000\/svg"/)
 const sw=await (await get('sw.js','text/javascript')).text()
 assert.doesNotMatch(sw,/__RELEASE__|caches\.|indexedDB/)
 const events={}
 const origin='https://example.test'
 const self={location:{origin},addEventListener:(n,fn)=>events[n]=fn}
 const fakeFetch=async()=>{throw Error('offline')}
 vm.runInNewContext(sw,{self,URL,Response,fetch:fakeFetch})
 function route(p,mode='navigate',method='GET'){
  let response
  events.fetch({request:{method,url:new URL(p,origin).href,mode},respondWith:v=>response=v})
  return response
 }
 const fallback=await route('/hub?live=1')
 assert.equal(fallback.status,503)
 assert.match(await fallback.text(),/Chưa có kết nối/)
 assert.equal(fallback.headers.get('cache-control'),'no-store')
 for(const p of ['/api/state','/v1/state','/member-api/view?view=projects','/eng-api/state','/staff-api/login','/callback','https://another.test/app']){
  assert.equal(route(p),undefined)
 }
 assert.equal(route('/team','cors'),undefined)
 assert.equal(route('/team','navigate','POST'),undefined)
 const installer=read('mobile.js')
 for (const [ua,query,ios] of [['iPhone','',true],['Android','',false],['Android','?os=ios',true],['Macintosh','?os=android',false]]){
  const nodes={},listeners={},storage=new Map([['demo','1']])
  const node=id=>nodes[id]||=( {hidden:false,setAttribute(k,v){this[k]=v},removeAttribute(k){delete this[k]}} )
  const listener=(k,v)=>listeners[k]=v
  const env={URL,URLSearchParams,location:{origin,search:query,href:origin+'/app'+query},navigator:{userAgent:ua},
   window:{addEventListener:listener,matchMedia:()=>({matches:false})},
   document:{getElementById:node,addEventListener:listener,documentElement:{hasAttribute:()=>true}},
   sessionStorage:{removeItem:key=>storage.delete(key)},history:{replaceState(){}}}
  vm.runInNewContext(installer,env)
  listeners.DOMContentLoaded()
  assert.equal(nodes['steps-ios'].hidden,!ios)
  assert.equal(nodes['steps-android'].hidden,ios)
  nodes['tab-ios'].onclick()
  assert.equal(nodes['steps-android'].hidden,true)
  assert.equal(storage.get('demo'),'1')
  let requested=false
  listeners.beforeinstallprompt({preventDefault(){},async prompt(){requested=true},userChoice:Promise.resolve({outcome:'accepted'})})
  await nodes.installNow.onclick()
  assert.equal(requested,true)
  listeners.appinstalled()
  assert.match(nodes.installNote.textContent,/Đã cài/)
  env.location={origin,href:origin+manifest.start_url,search:new URL(origin+manifest.start_url).search}
  vm.runInNewContext(installer,env)
  assert.equal(storage.has('demo'),false)
 }
 console.log('Verified mobile assets, signed-out access, platform selection, live launch, install prompt and network-only handling')
}
