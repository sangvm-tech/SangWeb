import { createHash } from 'node:crypto'
import vm from 'node:vm'
import {DatabaseSync} from 'node:sqlite'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
// Run legacy isolation tests with a distinct owner fixture for each simulated office.
// Separate hosted tests exercise unauthorized users against a single fixed owner.
const source=readFileSync('dist/server/index.js','utf8').replace('export default {','var app={')
const fixtures=new Map()
function fixture(who){
 if(!fixtures.has(who)){
  const hash=createHash('sha256').update(who||'owner').digest('hex')
  const ctx=vm.createContext({console,URL,URLSearchParams,crypto,structuredClone,Response,Headers,Request,TextEncoder,atob,setTimeout,
    fetch:(...args)=>globalThis.fetch(...args),AbortSignal,AbortController,clearTimeout})
  vm.runInContext(source.replace(/const lab17Owner="[^"]+"/,'const lab17Owner="'+hash+'"'),ctx)
  fixtures.set(who,ctx.app)
 }
 return fixtures.get(who)
}
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_workspace.sql','utf8'))
db.exec(readFileSync('drizzle/0001_agency17.sql','utf8'))
db.exec(readFileSync('drizzle/0002_team.sql','utf8'))
db.exec(readFileSync('drizzle/0003_staff.sql','utf8'))
db.exec(readFileSync('drizzle/0004_engineering.sql','utf8'))
db.exec(readFileSync('drizzle/0005_menu_permissions.sql','utf8'))
db.exec(readFileSync('drizzle/0006_site_releases.sql','utf8'))
const DB={prepare(sql){
 const q=db.prepare(sql)
 return {bind(...p){this.p=p;return this},all(){return {results:q.all(...this.p)}},first(){return q.get(...this.p||[])},run(){return {meta:q.run(...this.p)}}}
}}
async function call(path,data,who='owner'){
 const headers={'x-nep':'1','Content-Type':'application/json'}
 if(who)headers['oai-authenticated-user-id']=who
 const r=await fixture(who).fetch(new Request('https://example.test/'+path,{headers,method:data?'POST':'GET',body:data?JSON.stringify(data):undefined}),{DB})
 return r
}
assert.equal((await call('api/state',null,'')).status,401)
assert.equal((await call('runner/poll',{})).status,403)
assert.equal((await call('api/jobs',{},'')).status,401)
for(const name of ['','app.js','team.js','campus.js','campus.css','icons.js','style.css','assignment-motion.js','staff-motion.js','local-weather.js','weather.js','office.js','media.js','three.min.js'])assert.equal((await call(name)).status,200)
const initial=await (await call('api/state')).json()
assert.equal(initial.projects.filter(x=>!x.park).length,7)
assert.equal((await call('api/state',initial)).status,200)
assert.equal((await call('api/state',initial)).status,409)
assert.equal((await (await call('api/state',null,'other')).json()).rev,0)
const j=await (await call('api/jobs',{person:'0',brief:'QA',project:'Test',projectId:'',departments:[],notes:'',extra:[]})).json()
assert.ok(j.id)
assert.equal((await call('api/stop',{id:j.id},'other')).status,404)
for(const t of ['stop','retry','stop','delete'])assert.equal((await call('api/'+t,{id:j.id})).status,200)
assert.deepEqual(await (await call('api/jobs')).json(),[])
console.log('Verified assets, protected endpoints, state revisions, isolation and job lifecycle')
const landing = await (await call('',undefined,'')).text()
const office = await (await call('')).text()
for (const html of [landing, office, await (await call('app.js')).text()]) {
  assert.match(html,/SANG LAB OS/)
  assert.doesNotMatch(html,/Nếp Studio/i)
}
assert.match(office,/<h1>Khu tự trị<\/h1>/)
assert.doesNotMatch(office,/Văn phòng AI/)
assert.match(office,/id="weatherButton"/)
assert.match(office,/id="deskToggle"[^>]*>Về đúng chỗ/)
assert.match(office,/id="weatherToggle"[^>]*>Tắt thời tiết/)
const topBar=office.slice(office.indexOf('id="mapTop"'),office.indexOf('id="scene"'))
assert.match(topBar,/Khu tự trị[\s\S]+id="floors"[\s\S]+id="weatherPicker"/)
const bottomBar=office.slice(office.indexOf('id="tools"'),office.indexOf('<aside id="panel"'))
assert.match(bottomBar,/id="motion"[\s\S]+id="deskToggle"[\s\S]+id="weatherToggle"[\s\S]+id="all"/)
assert.ok(office.indexOf('src="local-weather.js"')<office.indexOf('src="weather.js"'))
assert.ok(office.indexOf('src="weather.js"')<office.indexOf('src="office.js"'))
assert.match(office,/id="brand"[^>]*><img src="\/sang-lab-os.svg"/)
for(const name of ['sang-lab-os.svg','sang-icon.svg']){
 const response=await call(name)
 assert.equal(response.headers.get('content-type'),'image/svg+xml')
 assert.match(await response.text(),/<title>SANG LAB OS<\/title>/)
}
const manifest=await (await call('manifest.webmanifest')).json()
assert.equal(manifest.name,'SANG LAB OS')
for(const [name,width] of [['apple-touch-icon.png',180],['favicon.png',32],...manifest.icons.map(x=>[x.src.substring(1),parseInt(x.sizes)])]){
 const response=await call(name)
 assert.equal(response.headers.get('content-type'),'image/png')
 const png=Buffer.from(await response.arrayBuffer())
 assert.equal(png.readUInt32BE(16),width)
 assert.equal(png.readUInt32BE(20),width)
}
console.log('Verified SANG LAB OS name and artwork, sign-in, mobile and browser icon sizes')

for(const path of ['api/weather','api/places']){
 assert.equal((await call(path,{},'')).status,401)
 assert.equal((await call(path,{})).status,400)
}
assert.equal((await call('api/weather',{lat:91,lon:120})).status,400)
assert.equal((await call('api/weather',{lat:12,lon:'1&foo'})).status,400)
const realFetch=globalThis.fetch
try{
 globalThis.fetch=async(url,options)=>{
  const target=new URL(url)
  assert.equal(options.headers,undefined)
  if(target.hostname==='geocoding-api.open-meteo.com'){
   assert.equal(target.searchParams.get('name'),'Hà Nội')
   return Response.json({results:[{name:'Hà Nội',country:'Việt Nam',latitude:21.0245,longitude:105.84117,timezone:'Asia/Ho_Chi_Minh'}]})
  }
  assert.equal(target.hostname,'api.open-meteo.com')
  assert.equal(target.searchParams.get('latitude'),'21.02')
  assert.equal(target.searchParams.get('longitude'),'105.84')
  assert.equal(target.searchParams.get('timeformat'),'unixtime')
  return Response.json({current:{temperature_2m:26.5,time:1234,is_day:0,weather_code:61},timezone:'Asia/Ho_Chi_Minh',daily:{sunrise:[100],sunset:[1000]}})
 }
 const result=await (await call('api/places',{query:'Hà Nội'})).json()
 assert.equal(result.places[0].lat,21.02)
 const weather=await (await call('api/weather',{lat:21.02468,lon:105.84102})).json()
 assert.equal(weather.day,false)
 assert.equal(weather.temp,26.5)
 assert.equal(weather.code,61)
 globalThis.fetch=async()=>new Response(null,{status:503})
 assert.equal((await call('api/weather',{lat:21,lon:105})).status,503)
}finally{globalThis.fetch=realFetch}
console.log('Verified private forecast and city lookup, coarse coordinates, input validation and unavailable service')
db.exec('SAVEPOINT meeting_test')
await (await import('./test-meeting-chat.mjs')).testMeetingChat(call,DB)
db.exec('ROLLBACK TO meeting_test; RELEASE meeting_test')
await (await import('./test-chat.mjs')).testChat(call,db,DB)
await import('./test-motion.mjs')
for(const name of ['glass.css','commons.js','meetings.js']){
 const resource=await call(name)
 assert.equal(resource.status,200)
 assert.match(office,new RegExp(name))
 assert.equal((await call(name,null,'')).status,401)
}
const release=(await (await call('api/ready')).json()).release
assert.match(release,/^[a-f0-9]{16}$/)
await (await import('./test-versions.mjs')).testReleases(call,release)
assert.ok(office.includes('data-release="'+release+'"'))
assert.equal(new URL(manifest.start_url,'https://example.test').pathname,'/')
assert.equal(manifest.start_url,'/?live=1&source=app')
assert.equal(manifest.display,'standalone')
assert.match((await call('')).headers.get('Cache-Control'),/no-store/)
await import('./test-studio.mjs')
const dispatchProject=async(owner,person='0',projectId='design')=>{
 const r=await call('api/jobs',{person,projectId,project:'Test',brief:'Test project',extra:[],departments:[],notes:''},owner)
 assert.equal(r.status,201)
 return r.json()
}
const first=await dispatchProject('room-test')
assert.equal(first.meetingRoom,2)
assert.equal((await dispatchProject('room-test','4')).meetingRoom,undefined)
assert.equal((await dispatchProject('room-test','0','')).meetingRoom,undefined)
assert.equal((await dispatchProject('someone-else')).meetingRoom,2)
const second=await dispatchProject('room-test')
assert.equal(second.meetingRoom,3)
assert.equal((await dispatchProject('room-test')).meetingRoom,2)
for(const action of ['stop','retry'])assert.equal((await call('api/'+action,{id:second.id},'room-test')).status,200)
const reload=await (await call('api/jobs',undefined,'room-test')).json()
assert.equal(reload.find(j=>j.id===second.id).meetingRoom,3)
console.log('Verified room A/B rotation, account isolation, direct assignments, general jobs and retry stability')
await import('./test-campus.mjs')
await import('./test-team.mjs')
await import('./test-engineering.mjs')
await import('./test-menus.mjs')
const {testMobile}=await import('./test-mobile.mjs')
await testMobile(call)
