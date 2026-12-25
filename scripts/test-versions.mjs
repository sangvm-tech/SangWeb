import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import {DatabaseSync} from 'node:sqlite'

const read=path=>readFileSync(path,'utf8')
async function sequence(){
 const assign=vm.runInNewContext(read('worker/site-version.js')+'\nassignSiteVersion')
 const sql=new DatabaseSync(':memory:')
 sql.exec(read('drizzle/0006_site_releases.sql'))
 const db={prepare:q=>({bind:(...args)=>({first:async()=>sql.prepare(q).get(...args)})})}
 const first=await Promise.all(Array.from({length:8},()=>assign(db,'one',81)))
 assert.deepEqual([...new Set(first)],[82])
 assert.equal(await assign(db,'two',81),83)
 assert.equal(await assign(db,'one',83),82)
 assert.equal(await assign(db,'three',90),91)
 assert.equal(await assign(db,'four',81),92)
 assert.equal(sql.prepare('SELECT count(*) n FROM site_releases').get().n,4)
 sql.close()
}
function browser(){
 const first='1'.repeat(16),next='2'.repeat(16)
 let now=1e6, timeout, interval
 const listeners={},hint={},apply={},later={},bar={setAttribute(){},querySelector:q=>q==='span'?hint:apply,lastElementChild:later}
 const addEventListener=(name,fn)=>{listeners[name]=fn}
 const data={release:first,siteVersion:'82'}
 const changes={appended:0,reloaded:0,asked:0,reply:{release:next,version:83},allow:false}
 const storage=new Map()
 const context={
  window:{addEventListener},document:{addEventListener,documentElement:{dataset:data},querySelector:()=>null,
    querySelectorAll:()=>[],body:{append(){changes.appended++}},createElement:()=>bar},
  navigator:{onLine:true,serviceWorker:{addEventListener}},
  sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
  Date:{now:()=>now},setInterval(fn,n){interval=[fn,n]},setTimeout(fn,n){timeout=[fn,n]},clearTimeout(){timeout=null},
  fetch:async(path,options)=>{
   changes.request=[path,options.cache,options.credentials]
   return {ok:true,json:async()=>changes.reply}
  },
  location:{reload(){changes.reloaded++}},
  confirm(){changes.asked++;return changes.allow},
  // The 3D office has a function named mark. Only pending annotations protect edits.
  mark(){}
 }
 vm.runInNewContext(read('web/release.js'),context)
 assert.equal(context.SangRelease.label,'v82')
 assert.equal(interval[1],60000)
 return {listeners,changes,context,apply,later,hint,bar,first,storage,
   check:async()=>{now+=6000;await interval[0]()},
   finish:()=>{if(timeout){assert.equal(timeout[1],8000);now+=8000;timeout[0]()}}}
}
async function updateFlow(){
 const idle=browser()
 await idle.listeners.pageshow()
 assert.deepEqual(idle.changes.request,['/version.json','no-store','omit'])
 assert.match(idle.hint.textContent,/v83/)
 assert.equal(idle.context.SangRelease.label,'v82')
 idle.finish()
 assert.equal(idle.changes.reloaded,1)
 const typing=browser()
 await typing.check()
 typing.listeners.input()
 typing.finish()
 assert.equal(typing.changes.reloaded,0)
 typing.apply.onclick()
 assert.equal(typing.changes.asked,1)
 assert.equal(typing.changes.reloaded,0)
 typing.changes.allow=true
 typing.apply.onclick()
 assert.equal(typing.changes.reloaded,1)
 for(const field of ['recording','pendingWrites','saveError','busy']){
  const s=browser()
  s.context[field]=true
  await s.check()
  s.finish()
  s.apply.onclick()
  assert.equal(s.changes.reloaded,0,field)
 }
 const pause=browser()
 await pause.check()
 pause.later.onclick()
 await pause.check()
 pause.finish()
 assert.equal(pause.bar.hidden,true)
 assert.equal(pause.changes.reloaded,0)
 const same=browser()
 same.changes.reply={version:82,release:same.first}
 await same.check()
 assert.equal(same.changes.appended,0)
 const back=browser()
 await back.check()
 back.changes.reply={version:82,release:back.first}
 await back.check()
 back.finish()
 assert.equal(back.changes.reloaded,0)
 for(const protect of [
  s=>{s.context.document.hidden=true},
  s=>{s.context.navigator.onLine=false},
  s=>{s.context.mark={x:10}},
  s=>{s.storage.set('sang:lastReload','1000000')}
 ]){
  const s=browser()
  await s.check()
  protect(s)
  s.finish()
  assert.equal(s.changes.reloaded,0)
 }
}
export async function testReleases(call,release){
 await sequence()
 await updateFlow()
 const status=await call('version.json?version=1',null,'')
 assert.match(status.headers.get('Cache-Control'),/no-store/)
 const version=Number(process.env.SITES_LATEST_VERSION??22)+1
 assert.deepEqual(await status.json(),{version,release})
 assert.equal((await call('release.js',null,'')).status,200)
 for(const [path,user] of [['office','owner'],['hub','owner'],['team','owner'],['engineering','owner'],['member-hub.html','owner'],['',''],['app',''],['staff','']]){
  const response=await call(path,null,user)
  assert.equal(response.headers.get('X-Sang-Version'),String(version),path)
  const html=await response.text()
  assert.ok(html.includes('data-release="'+release+'"'),path)
  assert.ok(html.includes('data-site-version="'+version+'"'),path)
  assert.ok(html.includes(' · v'+version+'</title>'),path)
  assert.ok(html.includes('src="/release.js"'),path)
  assert.doesNotMatch(html,/\bv17\b/i,path)
  if(path==='office')assert.ok(html.includes('Quản lý<small data-app-version>v'+version+'</small>'))
  if(!user||path==='team')assert.ok(html.includes('data-app-version>v'+version+'</small>'))
 }
 console.log('Verified stable numbering, release badges, live updates, postponement, unsaved edits and offline safety')
}
