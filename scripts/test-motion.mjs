// Test the real Three.js scene and animation clock without requiring a GPU.
import {readFileSync} from 'node:fs'
import {createContext,runInContext} from 'node:vm'
import assert from 'node:assert/strict'

const el={scene:{clientWidth:960,clientHeight:640,prepend(){}},labels:{children:[]},
 home:{hidden:false,classList:{contains:()=>false}},motion:{setAttribute(){}}}
for(const key of ['journey','traveler','tripIcon','tripCaption','tripAction','tripDetails','followTrip','endTrip']){
 el[key]={style:{},dataset:{},setAttribute(){}}
}
for(const key of ['deskToggle','weatherToggle']){
 el[key]={hidden:true,focus(){},setAttribute(k,v){this[k]=v}}
}
const events={},frames=new Map(),doc={hidden:false,addEventListener:(name,fn)=>events[name]=fn}
let skyFrames=0
function canvas(){
 const gradient={addColorStop(){}}
 const context={
  scale(){},setTransform(){},beginPath(){},arc(){},fill(){},stroke(){},
  lineTo(){},moveTo(){},quadraticCurveTo(){},ellipse(){},fillRect(){},
  createLinearGradient:()=>gradient,createRadialGradient:()=>gradient,drawImage(){skyFrames++}
 }
 return {getContext:()=>context}
}
doc.createElement=canvas
const storage=new Map([['sang-lab-os.weather','snow']])
let epoch=Date.UTC(2026,5,7,5),wake,locates=0,blocked=false,wmo=0,requests=0
const callbacks={}
const day=Date.UTC(2026,5,7)/1000
const sample=()=>({time:epoch/1000,day:true,code:wmo,temp:30.5,zone:'Asia/Ho_Chi_Minh',
 rise:[day-25*3600,day-3600,day+23*3600],set:[day-13*3600,day+11*3600,day+35*3600]})
const settle=()=>new Promise(resolve=>setImmediate(resolve))
const geo={getCurrentPosition(ok,bad){
 locates++
 if(blocked)return bad({code:1})
 ok({coords:{latitude:21.024586,longitude:105.84112}})
}}
async function api(path,input){
 if(path==='places')return {places:[{name:'Hà Nội',lat:21.02,lon:105.84,zone:'Asia/Ho_Chi_Minh'}]}
 assert.equal(path,'weather');requests++
 assert.equal(input.lat,21.02)
 assert.equal(input.lon,105.84)
 return sample()
}
for(const id of ['weatherReload','weatherLocate','cityQuery','citySearch','manualSky','weatherStatus','weatherPlace','weatherReading','sunHours'])el[id]={}
el.cityResults={replaceChildren(){this.option=null},append(node){this.option=node}}
el.mapTop={offsetHeight:90}
Object.assign(el,{
 map:{dataset:{},clientWidth:960,clientHeight:852},sky:canvas(),
 weatherPanel:{hidden:true,style:{}},weatherPicker:{addEventListener(){},contains:()=>false},
 weatherButton:{focus(){},setAttribute(){}},weatherChoices:{children:[],querySelector:()=>({focus(){}})}
})
let scene,camera,cv,chosen,selected,seq=0,viewChanged,settingChanged,roomsOnFloor=4
const ctx=createContext({
 $:key=>el[key],document:doc,devicePixelRatio:1,
 localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
 navigator:{geolocation:geo},window:{addEventListener:(k,f)=>callbacks[k]=f},api,
 Date:{now:()=>epoch},setTimeout:fn=>{wake=fn;return 1},clearTimeout:()=>{wake=null},
 requestAnimationFrame(fn){frames.set(++seq,fn);return seq},cancelAnimationFrame:id=>frames.delete(id),
 matchMedia:()=>({matches:false,addEventListener:(_,fn)=>settingChanged=fn}),
 ResizeObserver:class {observe(){}},IntersectionObserver:class {constructor(fn){viewChanged=fn}observe(){}},
 floor:0,rooms:()=>Array(roomsOnFloor).fill(null),roomTag:()=>'',selectRoom:i=>selected=i,choosePerson:id=>chosen=id,mark(){},
 states:{queued:'Chờ đến lượt',running:'Đang thực hiện',done:'Đã có báo cáo'}
})
for(const name of ['three.min','icons','assignment-motion','staff-motion','meetings','commons','local-weather','weather','companions','office']){
 runInContext(readFileSync('web/'+name+'.js','utf8'),ctx)
}
const T=ctx.THREE
T.WebGLRenderer=class {
 shadowMap={}
 domElement=cv={setPointerCapture(){}}
 setPixelRatio(){}
 setSize(w,h){Object.assign(cv,{clientWidth:w,clientHeight:h})}
 render(s,c){scene=s;camera=c;s.updateMatrixWorld()}
}

let now=0
function tick(dt=40){
 now+=dt
 assert.equal(frames.size,1,'only one loop should be active')
 const [key,fn]=frames.entries().next().value
 frames.delete(key)
 fn(now)
}
const office=ctx.createOffice()
office.rebuild()
await settle()
assert.equal(locates,1)
assert.equal(requests,1)
assert.match(el.weatherButton.innerHTML,/31°C/)
assert.match(el.weatherButton.innerHTML,/12:00/)
assert.match(el.sunHours.textContent,/06:00.*18:00/)
assert.equal(storage.has('sang-lab-os.weather.city'),false)
const panes=scene.children.find(m=>m.isInstancedMesh&&m.material.map)
const lamp=scene.children.find(m=>m.isDirectionalLight)
assert.equal(panes.count,8)
assert.ok(skyFrames>0)
assert.equal(el.map.dataset.sky,'sun')
for(const control of [el.deskToggle,el.weatherToggle]){
 assert.equal(control.hidden,false)
 assert.equal(control['aria-pressed'],'false')
}
const chooseWeather=sky=>el.weatherChoices.onclick({target:{closest:()=>({dataset:{sky}})}})
el.weatherButton.onclick()
assert.equal(el.weatherPanel.hidden,false)
events.pointerdown({})
assert.equal(el.weatherPanel.hidden,true)
el.motion.onclick()
for(const key of ['sun','cloud','rain','sunset','night','snow','off']){
 chooseWeather(key)
 assert.equal(frames.size,0)
 assert.equal(el.map.dataset.sky,key)
 assert.equal(el.sky.hidden,key==='off')
 assert.equal(panes.visible,key!=='off')
 assert.ok(Number.isFinite(lamp.intensity))
}
chooseWeather('rain')
assert.equal(lamp.intensity,1.06)
assert.equal(storage.get('sang-lab-os.weather.v2'),'rain')
el.weatherToggle.onclick()
assert.equal(el.map.dataset.sky,'off')
assert.equal(el.weatherPicker.hidden,true)
assert.equal(el.sky.hidden,true)
assert.equal(panes.visible,false)
assert.equal(el.weatherToggle['aria-pressed'],'true')
assert.match(el.weatherToggle.innerHTML,/Bật thời tiết/)
assert.equal(storage.get('sang-lab-os.weather.v2.previous'),'rain')
el.weatherToggle.onclick()
assert.equal(el.weatherPicker.hidden,false)
assert.equal(el.map.dataset.sky,'rain')
assert.equal(locates,1,'manual mode must not start live location on restore')
ctx.floor=1
office.rebuild()
assert.equal(el.map.dataset.sky,'rain')
ctx.floor=0
chooseWeather('live')
await settle()
office.rebuild()
el.motion.onclick()
const moving=()=>scene.children.filter(m=>m.userData.staff)
const snapshot=()=>moving().map(m=>Array.from(m.instanceMatrix.array))
const start=snapshot()
tick();tick()
assert.notDeepEqual(snapshot(),start)
for(const toggle of [
 on=>el.motion.onclick(),
 on=>settingChanged({matches:!on}),
 on=>{doc.hidden=!on;events.visibilitychange()},
 on=>viewChanged([{isIntersecting:on}]),
 on=>{el.home.hidden=!on;office.paint()}
]){
 const before=snapshot(),skyBefore=skyFrames
 toggle(false)
 assert.equal(frames.size,0)
 now+=50000
 toggle(true)
 tick()
 assert.equal(skyFrames,skyBefore)
 assert.deepEqual(snapshot(),before,'resume without teleporting')
 tick()
 assert.notDeepEqual(snapshot(),before)
}

const mat=new T.Matrix4()
function heads(){
 const spheres=moving()[1],found=new Map()
 spheres.userData.staff.forEach((id,i)=>{
  spheres.getMatrixAt(i,mat)
  if(!found.has(id))found.set(id,new T.Vector3().setFromMatrixPosition(mat))
 })
 return found
}
function tap(point){
 const projected=point.clone().project(camera),offsetX=(1+projected.x)*cv.clientWidth/2,offsetY=(1-projected.y)*cv.clientHeight/2
 const e={offsetX,offsetY,clientX:offsetX,pointerId:1}
 cv.onpointerdown(e);cv.onpointerup(e)
}
tap(heads().get(5));assert.equal(selected,1)
office.focus(1)
tap(heads().get(5));assert.equal(chosen,5)

// Measure the actual projected 3D scene on tall, wide and rotated displays.
const viewUnit=()=>cv.clientWidth/(camera.right-camera.left)
function checkBounds(turns){
 const point=new T.Vector3(),mat=new T.Matrix4()
 let minX=1,maxX=-1,minY=1,maxY=-1
 for(const m of scene.children.filter(x=>x.isInstancedMesh&&!x.material.map)){
  for(let i=0;i<m.count;i++){
   m.getMatrixAt(i,mat)
   for(let k=0;k<8;k++){
    point.set((k&1)-.5,((k>>1)&1)-.5,((k>>2)&1)-.5).applyMatrix4(mat).project(camera)
    minX=Math.min(minX,point.x);maxX=Math.max(maxX,point.x)
    minY=Math.min(minY,point.y);maxY=Math.max(maxY,point.y)
   }
  }
 }
 assert.ok(Math.max(-minX,maxX,-minY,maxY)<1,'all corners and staff inside canvas')
 // A reversed view also needs room for someone to walk up to the front door.
 const fill=Math.max(maxX-minX,maxY-minY)/2
 assert.ok(fill>(turns?.85:.93),'fill the viewport while retaining the walking area')
}
el.labels.children=Array.from({length:4},()=>({style:{},offsetWidth:120,offsetHeight:30}))
for(const [width,height] of [[320,230],[390,304],[430,355],[640,530],[820,485],[960,532],[1200,670],[1480,720]]){
 Object.assign(el.scene,{clientWidth:width,clientHeight:height})
 office.reset()
 const unit=viewUnit(),old=Math.min((width-16)/26.45,(height-14)/19.6)
 assert.ok(unit>old*1.15,'larger people on '+width+'px wide display')
 for(let i=0;i<4;i++){
  checkBounds(i)
  for(const label of el.labels.children){
   assert.ok(parseFloat(label.style.top)>=label.offsetHeight*.85)
   assert.ok(parseFloat(label.style.left)>=label.offsetWidth*.5)
   assert.ok(parseFloat(label.style.left)<=width-label.offsetWidth*.5)
  }
  office.turn()
 }
 office.focus(2)
 assert.ok(viewUnit()>unit*1.65)
 office.zoom(1.18);assert.ok(viewUnit()>unit*1.9)
 office.reset();assert.ok(Math.abs(viewUnit()-unit)<1e-6)
 console.log('Map '+width+'×'+height+' · staff scale +'+Math.round(100*(unit/old-1))+'%')
}
el.labels.children=[]
Object.assign(el.scene,{clientWidth:960,clientHeight:640})
office.reset();office.zoom(1.2);office.turn()

function verifyDesks(){
 const positions=heads()
 assert.equal(positions.size,roomsOnFloor*3,'visitors are removed')
 for(const [id,head] of positions){
  const desk=runInContext('officeLayout.station('+id+')',ctx)
  assert.equal(desk.level,ctx.floor)
  assert.ok(Math.hypot(head.x-desk.x,head.z-desk.z)<.2,'at own desk '+id)
  assert.ok(id===0?head.y>2:head.y<2&&head.y>1.7,'correct standing or sitting pose')
 }
 assert.equal(el.traveler.hidden,true)
}
el.deskToggle.onclick()
assert.match(el.deskToggle.innerHTML,/Bật di chuyển/)
assert.equal(el.deskToggle['aria-pressed'],'true')
assert.equal(storage.get('sang-lab-os.staff.still'),'true')
const fixed=snapshot(),skyBeforeHold=skyFrames
for(let i=0;i<12;i++)tick()
assert.deepEqual(snapshot(),fixed,'no idle gestures or blinking')
assert.ok(skyFrames>skyBeforeHold,'weather still moves')
for(let i=0;i<4;i++){
 ctx.floor=i;roomsOnFloor=i===3?1:4
 office.rebuild();verifyDesks()
}
ctx.floor=0;roomsOnFloor=4
office.rebuild()
assert.deepEqual(snapshot(),fixed,'no shift when changing levels')
const beforeOff=locates
el.weatherToggle.onclick()
assert.equal(frames.size,0,'fully static map sleeps')
assert.equal(el.motion.disabled,true)
assert.equal(wake,null)
callbacks.online();callbacks.pageshow()
await settle()
assert.equal(locates,beforeOff)
el.deskToggle.onclick()
assert.equal(el.motion.disabled,false)
assert.equal(el.map.dataset.sky,'off')
tick();tick()
assert.notDeepEqual(snapshot(),fixed)
assert.equal(el.sky.hidden,true)
el.weatherToggle.onclick()
await settle()
assert.equal(locates,beforeOff+1)
assert.equal(el.map.dataset.sky,'sun')
assert.equal(el.weatherToggle['aria-pressed'],'false')
assert.equal(storage.get('sang-lab-os.weather.v2'),'live')
console.log('Verified independent desk and sky controls, canonical seats, live and manual restore and suspended location updates')
for(let floor=0;floor<4;floor++){
 ctx.floor=floor
 roomsOnFloor=floor===3?1:4
 office.rebuild()
 assert.equal(moving().length,3)
 assert.equal(panes.count,roomsOnFloor*2)
 assert.equal(scene.children.filter(m=>m.isInstancedMesh&&!m.userData.cats).length,roomsOnFloor*3+4)
 const pets=scene.children.filter(m=>m.userData.cats)
 assert.equal(pets.length,3,'one instanced batch per cat geometry after switching floors')
 assert.equal(new Set(pets[0].userData.cats).size,roomsOnFloor)
 const initialCat=pets[0].instanceMatrix.array.slice()
 for(let i=0;i<35;i++)tick()
 assert.notDeepEqual(pets[0].instanceMatrix.array,initialCat)
 assert(pets.every(m=>m.instanceMatrix.array.every(Number.isFinite)))
 const initial=heads(),travel=new Map()
 assert.equal(initial.size,roomsOnFloor*3)
 for(let n=0;n<800;n++){
  tick()
  const positions=heads()
  for(const [id,p] of positions){
   assert.equal(Math.floor(id/12),floor)
   travel.set(id,Math.max(travel.get(id)||0,p.distanceTo(initial.get(id))))
   const room=Math.floor(id/3)%4
   assert.ok(Math.abs(p.x-(room%2-.5)*10)<3.52&&Math.abs(p.z-(Math.floor(room/2)-.5)*9.76)<2.64)
   for(const [other,q] of positions)if(other>id)assert.ok(p.distanceTo(q)>.94,'head clearance')
  }
 }
 for(const [id,d] of travel)assert.ok(d>1,'employee '+id+' stays in one place')
 for(const batch of snapshot())assert.ok(batch.every(Number.isFinite))
}
console.log('Verified walking, desk motion, 3 floors and an extra room, visibility, pause, picking and mesh cleanup')

// Several minutes of animation alone must not change the weather.
assert.equal(el.map.dataset.sky,'sun')
el.map.clientWidth=360;el.map.clientHeight=470
office.paint()
assert.equal(el.sky.width,360)
assert.equal(el.sky.height,470)
// Wall-clock refresh still works with animations disabled.
el.motion.onclick()
const before=requests
epoch+=14*60000;wake();await settle()
assert.equal(requests,before)
epoch+=60000;wmo=63;wake();await settle()
assert.equal(requests,before+1)
assert.equal(el.map.dataset.sky,'rain')
epoch=(day+11*3600)*1000;callbacks.pageshow();await settle()
assert.equal(el.map.dataset.sky,'night')
assert.equal(frames.size,0)
assert.match(el.weatherReading.textContent,/Trời mưa.*Ban đêm/)
assert.equal(lamp.intensity,1.84)
const check=(seconds,code=0)=>ctx.localSky({...sample(),time:seconds,code},seconds*1000)
assert.equal(check(day-3601).from,'night')
assert.equal(check(day-3600).from,'dawn')
assert.equal(check(day-1800).from,'sun')
assert.equal(check(day+11*3600-1).from,'sunset')
assert.equal(check(day+11*3600).from,'night')
assert.equal(check(day+12*3600,95).from,'rainNight')
assert.equal(check(day+12*3600,75).from,'snowNight')
assert.equal(check(day+12*3600,45).from,'fogNight')
assert.equal(check(day+12*3600,3).from,'cloudNight')
assert.equal(check(day+12*3600,3).to,'cloudNight')
assert.equal(check(day+23*3600).from,'dawn')
assert.equal(ctx.localSky({...sample(),rise:[null],set:[null],day:false},epoch).day,false)
assert.equal(ctx.localSky({...sample(),time:0},epoch).temp,'')
blocked=true
el.weatherLocate.onclick()
await settle()
assert.match(el.weatherStatus.textContent,/cho phép vị trí/)
const count=locates
el.cityQuery.value='Hà Nội'
await el.citySearch.onsubmit({preventDefault(){}})
el.cityResults.option.onclick()
await settle()
assert.equal(el.weatherPlace.textContent,'Hà Nội')
assert.equal(count,locates)
assert.equal(el.map.dataset.sky,'night')
assert.ok(storage.has('sang-lab-os.weather.city'))
blocked=false
el.weatherLocate.onclick()
await settle()
assert.equal(storage.has('sang-lab-os.weather.city'),false)
assert.equal(el.weatherPlace.textContent,'Vị trí của tôi')
console.log('Verified GPS, city fallback, sunrise and sunset in the forecast zone, rain at night and real-time updates while paused')

// Exercise the same clock, floor changes, staff batches and camera as the map.
const team=JSON.parse(readFileSync('worker/office.json','utf8')).staff
Object.assign(team,{36:{name:'Nhật',dept:'Phòng mới'},37:{name:'Tú',dept:'Phòng mới'},38:{name:'Hoa',dept:'Phòng mới'}})
Object.assign(ctx,{staff:team,active:j=>['queued','planning','running','reporting'].includes(j.status),
 dept:i=>team[i*3].dept,mark(){},drawFloors(){roomsOnFloor=ctx.floor===3?1:4}})
ctx.floor=0;roomsOnFloor=4
office.rebuild()
const player=office.player
el.motion.onclick()
const job={id:'a',person:'0',project:'QA',tasks:[],status:'queued'}
const sampleJob=()=>JSON.parse(JSON.stringify(job))
const feed=()=>player.sync([sampleJob()])
player.sync([{...job,status:'done'},{...job,id:'direct',person:'4'}])
assert.equal(player.route,null)
feed()
assert.equal(player.route.stage.kind,'plan')
job.status='planning'
feed()
tick()
for(let i=0;i<18;i++)tick(80)
assert.equal(player.route.stage.kind,'plan')
assert.equal(player.route.poses.size,3)
job.status='running'
job.tasks=[3,25,4,36].map(id=>({id:String(id),output:''}))
feed()
const given=[],atDesk=[],reports=[],levels=new Set()
let previous
function followUntil(target,limit=1900){
 for(let n=0;n<limit;n++){
  tick(85)
  const r=player.route
  if(!r){assert.equal(target,'end');return}
  const s=r.stage,p=r.poses.get(s.id)
  assert.equal(p.level,ctx.floor)
  levels.add(p.level)
  assert.ok(Number.isFinite(p.x+p.z+p.yaw+p.rise))
  assert.equal(moving().length,3)
  const point=heads().get(s.id)
  assert.ok(point)
  if(s.kind!=='lift'){
   assert.ok(Math.abs(point.x-p.x)<.43&&Math.abs(point.z-p.z)<.43,'rendered actor follows route')
   assert.ok(point.y>1.35,'traveler rendered on correct level')
  }
  const director=r.poses.get(0)
  if(s!==previous){
   if(['give','report'].includes(s.kind)){
    assert.equal(director.level,p.level)
    assert.ok(Math.hypot(director.x-p.x,director.z-p.z)<2)
    assert.ok(heads().get(0).y>1.7)
    if(s.kind==='give')given.push(s.id)
    else{
     assert.ok(r.job.tasks.find(t=>+t.id===s.id).output,'no result means no report')
     assert.equal(p.level,0)
     reports.push(s.id)
    }
   }
   if(s.kind==='type'){
    assert.equal(p.rise,0)
    atDesk.push(s.id)
   }
   previous=s
  }
  if(n%30===0)feed()
  if(s.kind===target)return
 }
 assert.fail('missing stage '+target)
}
followUntil('visit')
const trip=player.route,walking=snapshot(),stage=trip.stage
el.deskToggle.onclick()
verifyDesks()
assert.equal(player.following,false)
assert.equal(el.followTrip.hidden,true)
assert.match(el.tripAction.textContent,/Nhân viên tại bàn/)
const during=snapshot()
feed()
for(let n=0;n<15;n++)tick()
assert.deepEqual(snapshot(),during)
assert.equal(trip.stage,stage)
el.deskToggle.onclick()
assert.equal(player.route,trip)
assert.deepEqual(snapshot(),walking,'resume the same person and pose')
assert.equal(player.following,true)
const paused=snapshot()
el.motion.onclick();assert.equal(frames.size,0)
feed();assert.deepEqual(snapshot(),paused)
el.motion.onclick();tick()
el.followTrip.onclick();assert.equal(player.following,false)
el.followTrip.onclick();assert.equal(player.following,true)
followUntil('work')
assert.deepEqual(given,[3,4,25,36])
assert.deepEqual(atDesk,given)
assert.deepEqual(reports,[])
assert.deepEqual([...levels].sort(),[0,2,3])
for(let i=0;i<30;i++)tick(80)
assert.equal(player.route.stage.kind,'work')
job.tasks[0].output='First draft';feed()
followUntil('report')
el.deskToggle.onclick()
verifyDesks()
assert.equal(el.traveler.hidden,true)
el.deskToggle.onclick()
assert.equal(player.route.stage.kind,'report')
followUntil('work')
assert.deepEqual(reports,[3])
// A refresh can deliver several outputs at once.
job.status='reporting'
for(const t of job.tasks)t.output='Ready'
feed();feed();followUntil('summary')
assert.deepEqual(reports,[3,25,4,36])
assert.equal(new Set(reports).size,reports.length)
job.status='done';feed()
followUntil('end')
assert.equal(heads().size,12)
assert.equal(el.journey.hidden,true)
assert.equal(el.traveler.hidden,true)
feed()
assert.equal(player.route,null)
office.watch(job.id)
assert.match(el.tripCaption.textContent,/Xem lại/)
el.endTrip.onclick()
office.watch()
assert.match(el.tripCaption.textContent,/Minh họa/)
assert.equal(el.tripDetails.hidden,true)
el.endTrip.onclick()
assert.equal(player.route,null)
for(const status of ['stopped','failed']){
 job.status='running';feed()
 followUntil('visit')
 job.status=status;feed()
 assert.equal(player.route,null)
 job.status='queued';feed()
 assert.equal(player.route.job.id,job.id)
 player.sync([])
 assert.equal(player.route,null)
}
player.sync([{...job,id:'b',status:'queued',tasks:[]},{...job,status:'running'}])
assert.equal(player.route.job.id,'a')
el.endTrip.onclick()
assert.equal(player.route.job.id,'b')
player.sync([])
console.log('Verified director visits, desk returns, real result gating, cross-floor reports, pause, queue, replay, cancellation and retry')

// Wire the form, polling and report buttons to the actual scene. Use local
// job snapshots so a test cannot dispatch a real task or alter user data.
let refreshJobs=[],posts=0,scrolled=0
const screen={
 brief:{value:'Sản phẩm 3D'},send:{disabled:false},nav:{},owner:{},toast:{},
 recent:{insertAdjacentHTML(_position,html){this.innerHTML+=html}},
 map:{scrollIntoView(){scrolled++}},page:{},dialog:{close(){}},home:{},floors:{querySelector(){return null}},
 panel:{},stats:{},expand:{},zoom:{},all:{},dispatch:{}
}
screen.home.classList={contains:()=>false}
const app=createContext({
 document:{getElementById:id=>screen[id],querySelectorAll:()=>[]},window:{scrollTo(){},addEventListener(){}},
 setTimeout(){},clearTimeout(){},sceneOffice:office,team,
 async fetch(url,{body}){
  assert.equal(url,'/api/jobs')
  if(body){
   const data=JSON.parse(body)
   refreshJobs.unshift({...data,id:'job'+ ++posts,status:'queued',created:Date.now(),tasks:[],report:''})
  }
  return {ok:true,json:()=>structuredClone(body?refreshJobs[0]:refreshJobs)}
 }
})
for(const file of ['icons','assignment-motion','meetings','commons','app']){
 const js=readFileSync('web/'+file+'.js','utf8')
 runInContext(file==='app'?js.slice(0,js.indexOf('init().catch(')):js,app)
}
runInContext("office=sceneOffice;staff=team;account={};departments=[];floors=['A'];projects=[];extra=[]",app)
await app.submitJob({preventDefault(){}})
assert.equal(posts,1)
assert.equal(scrolled,1)
assert.equal(runInContext('page',app),0)
assert.equal(player.route.job.id,'job1')
assert.equal(screen.brief.value,'')
assert.equal(screen.send.disabled,false)
assert.match(screen.recent.innerHTML,/Xem thử quy trình/)
const final=refreshJobs[0]
final.status='done';final.tasks=[{...team[6],task:'Thử mẫu',output:'Mẫu A'}];final.report='Kết quả'
await app.refresh()
assert.equal(player.route.job.status,'done')
app.openJob('job1')
assert.match(screen.page.innerHTML,/Xem lại hành trình/)
app.watchTrip('job1')
assert.equal(runInContext('page',app),0)
assert.equal(posts,1)
assert.match(el.tripCaption.textContent,/Xem lại/)
el.endTrip.onclick()
assert.equal(player.route,null)
runInContext("person='6'",app)
screen.brief.value='Kiểm tra mẫu'
await app.submitJob({preventDefault(){}})
assert.equal(posts,2)
assert.equal(runInContext('page',app),2)
assert.equal(player.route,null)
console.log('Verified form submission, map and report navigation, skipped polling states and direct requests')

// Restore both choices on startup, even if an old location request resolves late.
chooseWeather('night')
const oldFix=geo.getCurrentPosition
let finishLocation
geo.getCurrentPosition=ok=>{finishLocation=ok}
chooseWeather('live')
const beforeLateFix=requests
el.weatherToggle.onclick()
finishLocation({coords:{latitude:21.02,longitude:105.84}})
await settle()
assert.equal(requests,beforeLateFix)
assert.equal(el.map.dataset.sky,'off')
assert.equal(wake,null)
geo.getCurrentPosition=oldFix
el.deskToggle.onclick()
assert.equal(frames.size,0)
const beforeReload=locates
let shared=null
const reopened=ctx.createOffice(()=>shared)
reopened.rebuild()
await settle()
assert.equal(locates,beforeReload)
assert.equal(el.weatherPicker.hidden,true)
assert.equal(el.sky.hidden,true)
assert.equal(reopened.player.atDesks,true)
verifyDesks()
const complete={...final,person:'0',tasks:[{id:'25',output:'Kết quả'}]}
reopened.player.sync([{...complete,status:'queued',tasks:[]}])
reopened.player.sync([complete])
assert.equal(frames.size,0)
assert.equal(ctx.floor,0)
assert.match(el.tripAction.textContent,/Đã có báo cáo/)
verifyDesks()
el.weatherToggle.onclick()
await settle()
assert.equal(locates,beforeReload+1)
assert.equal(el.weatherPicker.hidden,false)
assert.equal(reopened.player.atDesks,true)
el.deskToggle.onclick()
assert.equal(reopened.player.route.job.status,'done')
assert.equal(reopened.player.following,true)
console.log('Verified reload, late GPS response, new work and report delivery while stationary')

// Reuse the production scene, camera, timer, mesh batches and picker on the shared floor.
el.endTrip.onclick()
assert.equal(reopened.player.route,null)
shared=ctx.createCommons(36,3)
ctx.floor=shared.level;ctx.rooms=()=>shared.rooms;ctx.paintVisitors=()=>{}
let picked
ctx.selectAmenity=k=>picked=k
reopened.rebuild()
assert.equal(shared.rooms.length,4)
assert.equal(heads().size,shared.visitors.length)
assert.ok(shared.visitors.some(v=>v.room===0))
assert.ok(shared.visitors.some(v=>v.room===1))
for(const width of [320,390,960,1200]){
 Object.assign(el.scene,{clientWidth:width,clientHeight:width<500?304:595})
 reopened.reset()
 for(let turn=0;turn<4;turn++){checkBounds(1);reopened.turn()}
}
reopened.reset()
for(const {id,room} of shared.visitors){
 tap(heads().get(id))
 assert.equal(picked,room)
}
const firstGuest=shared.visitors[0].id
const roster=new Set(),uses=new Set()
for(let i=0;i<900;i++){
 tick(80)
 const present=heads()
 assert.equal(present.size,shared.visitors.length)
 assert.equal(moving().length,3)
 for(const {id,activity} of shared.visitors){
  roster.add(id);uses.add(activity)
  assert.ok(present.get(id).y>0)
 }
}
assert.ok(roster.size>=6)
for(const activity of ['Đang đến','Thư giãn','Uống cà phê','Về bàn'])assert.ok(uses.has(activity))
assert.ok(!shared.visitors.some(e=>e.id===firstGuest))
const stillAtRest=snapshot()
el.motion.onclick()
assert.equal(frames.size,0)
assert.deepEqual(snapshot(),stillAtRest)
el.motion.onclick()
el.deskToggle.onclick()
assert.equal(shared.visitors.length,0)
assert.equal(moving().length,0)
ctx.floor=0;roomsOnFloor=4;ctx.rooms=()=>Array(4).fill(null)
reopened.rebuild()
verifyDesks()
el.deskToggle.onclick()
const guests=[...shared.visitors]
assert.ok(guests.length)
for(const {id} of guests){
 ctx.floor=Math.floor(id/12)
 reopened.rebuild()
 assert.ok(heads().get(id).y<0,'a visitor cannot also be at their desk')
}
shared.reserve([{person:'0',tasks:guests.map(v=>({id:String(v.id)}))}])
reopened.rebuild()
assert.equal(shared.visitors.length,0)
const dynamic=ctx.createCommons(39,4)
const visited=new Set()
for(let i=0;i<630;i++){
 const poses=dynamic.sample(i,null,false)
 assert.equal(poses.size,4)
 for(const {id} of dynamic.visitors){
  visited.add(id)
  assert.equal(poses.get(id).level,4)
 }
}
assert.equal(visited.size,38)
assert.ok(!visited.has(0))
dynamic.sample(640,{poses:new Map([[6,{}]])},false)
assert.ok(!dynamic.visitors.some(e=>e.id===6))
assert.equal(dynamic.sample(700,null,true).size,0)
console.log('Verified break rotation, independent visitors, rooms, picking, lift, assignments, pause and return to desks')

app.cfgData=JSON.parse(readFileSync('worker/office.json','utf8'))
runInContext("cfg=cfgData;extra=[];jobs=[];setupTeam();floor=3;person='0';room=-1;drawFloors();drawPanel()",app)
assert.doesNotMatch(screen.floors.innerHTML,/<b>|>0[1234]/)
assert.match(screen.floors.innerHTML,/In 3D.*Truyền thông.*Studio.*Sinh hoạt/)
assert.match(screen.panel.innerHTML,/Phòng bếp[\s\S]*Phòng nghỉ ngơi[\s\S]*Phòng họp A[\s\S]*Phòng họp B/)
const cards=Array.from({length:4},()=>({classList:{toggle(key,v){this[key]=v}}}))
cards.forEach((card,k)=>{screen['guests'+k]={closest:()=>card};screen['commonTag'+k]=card})
screen.breakHint={}
app.paintVisitors()
assert.match(screen.breakHint.textContent,/Bật di chuyển/)
assert.doesNotMatch(screen.guests2.innerHTML,/previewMeeting/)
el.endTrip.onclick()
app.liveOffice=reopened
runInContext('office=liveOffice;paintVisitors()',app)
assert.match(screen.guests2.innerHTML,/previewMeeting\(2\)/)
assert.match(screen.guests3.innerHTML,/previewMeeting\(3\)/)
assert.equal(runInContext('departments.length',app),12)
assert.equal(runInContext('Object.keys(staff).length',app),36)
assert.equal(runInContext("extra.push({name:'Test',skill:'Test'});setupTeam();commons.level",app),4)
assert.equal(runInContext("departments.length",app),13)
assert.equal(runInContext("rooms()[0][0]",app),'Test')
assert.equal(runInContext("floor=4;rooms().length",app),4)
console.log('Verified unnumbered tabs and custom department indices independent of the two common rooms')

// Follow the live assignment player using a real custom floor and six distinct
// assignees. The AI test feed is isolated from the user's workspace.
shared=ctx.createCommons(39,4)
ctx.floor=0
ctx.rooms=()=>ctx.floor===shared.level?shared.rooms:Array(ctx.floor===3?1:4).fill(null)
reopened.rebuild()
const projectPlayer=reopened.player
const meetingTeam=[3,6,15,24,27,37]
const kickoff={id:'meeting1',person:'0',projectId:'design',project:'QA project',meetingRoom:2,status:'queued',tasks:[]}
const syncMeeting=()=>projectPlayer.sync([structuredClone(kickoff)])
function untilMeetingStage(kind){
 for(let n=0;n<700;n++){
  tick(85)
  const r=projectPlayer.route
  if(!r){assert.equal(kind,'end');return}
  const s=r.stage,actor=r.poses.get(s.id)
  if(projectPlayer.following){
   assert.equal(actor.level,ctx.floor)
   const head=heads().get(s.id)
   assert.ok(head&&head.y>0,'traveler rendered on current floor')
  }
  if(s.meeting){
   const present=shared.visitors.filter(x=>x.room>=2)
   const expected=s.meeting.ids.filter(id=>r.poses.get(id).level===shared.level)
   assert.deepEqual(present.map(v=>v.id).join(','),expected.join(','))
   assert.equal(new Set(shared.visitors.map(v=>v.id)).size,shared.visitors.length)
   for(const id of s.meeting.ids){
    const p=r.poses.get(id)
    assert.ok(Number.isFinite(p.x+p.z+p.rise+p.walk+p.yaw))
    if(p.lift>0){assert.equal(p.x,0);assert.ok(Math.abs(p.z+.76)<.001)}
   }
  }
  if(s.kind===kind)return
 }
 assert.fail('missing meeting stage '+kind)
}
syncMeeting()
assert.equal(projectPlayer.route.stage.kind,'plan')
assert.equal(projectPlayer.route.meeting,undefined)
kickoff.status='running'
kickoff.tasks=meetingTeam.map(id=>({id:String(id),task:'Phần việc '+id,output:''}))
syncMeeting()
untilMeetingStage('assemble')
const meetingRoute=projectPlayer.route
assert.deepEqual([...meetingRoute.poses.keys()],[0,...meetingTeam])
untilMeetingStage('briefing')
assert.equal(ctx.floor,4)
assert.equal(meetingRoute.meeting.room,2)
assert.match(el.tripCaption.textContent,/Phòng họp A/)
app.liveOffice=reopened
app.liveFloor=shared
runInContext('office=liveOffice;commons=liveFloor;paintVisitors()',app)
assert.ok(cards[2].classList.busy&&cards[2].classList.inSession)
assert.match(screen.guests2.innerHTML,/QA project/)
assert.match(screen.guests2.innerHTML,/7 người/)
assert.ok(!cards[3].classList.busy)
const seating=heads()
for(const id of [0,...meetingTeam]){
 const p=meetingRoute.poses.get(id),head=seating.get(id)
 assert.equal(p.rise,id?0:1)
 assert.equal(p.level,4)
 assert.ok(Math.abs(p.x+5)<3.1&&Math.abs(p.z-4.88)<2)
 assert.ok(Math.abs(head.clone().project(camera).x)<1)
 for(const other of [0,...meetingTeam])if(other>id)assert.ok(head.distanceTo(seating.get(other))>1.1)
}
tap(seating.get(24));assert.equal(picked,2)
el.motion.onclick()
assert.equal(frames.size,0)
el.motion.onclick()
el.deskToggle.onclick()
assert.equal(shared.visitors.length,0)
assert.equal(projectPlayer.route,null)
el.deskToggle.onclick()
assert.equal(projectPlayer.route,meetingRoute)
assert.equal(shared.visitors.filter(v=>v.room===2).length,7)
untilMeetingStage('discuss')
assert.match(el.tripAction.textContent,/Phần việc 3/)
untilMeetingStage('meetingWork')
for(let i=0;i<25;i++){tick(80);syncMeeting()}
assert.equal(meetingRoute.reported.size,0)
assert.equal(meetingRoute.stage.kind,'meetingWork')
kickoff.tasks[3].output='Ready';syncMeeting()
untilMeetingStage('meetingReport')
assert.equal(meetingRoute.stage.id,24)
untilMeetingStage('meetingWork')
assert.deepEqual([...meetingRoute.reported],[24])
kickoff.tasks.forEach(t=>t.output='Ready')
kickoff.status='reporting';syncMeeting()
untilMeetingStage('meetingSummary')
assert.equal(meetingRoute.reported.size,6)
for(let n=0;n<36;n++)tick(80)
assert.equal(meetingRoute.stage.kind,'meetingSummary')
kickoff.status='done';syncMeeting()
untilMeetingStage('meetingEnd')
untilMeetingStage('disperse')
untilMeetingStage('finish')
assert.equal(ctx.floor,0)
for(const [id,p] of meetingRoute.poses){
 const desk=runInContext('officeLayout.station('+id+')',ctx)
 for(const key of ['x','z','level','rise','yaw'])assert.ok(Math.abs(p[key]-desk[key])<.001)
}
assert.ok(shared.visitors.every(v=>v.room<2))
untilMeetingStage('end')
reopened.watch(kickoff.id)
untilMeetingStage('briefing')
assert.equal(projectPlayer.route.meeting.room,2)
el.endTrip.onclick()
assert.ok(shared.visitors.every(v=>v.room<2))
reopened.watch(undefined,3)
untilMeetingStage('briefing')
assert.equal(projectPlayer.route.meeting.room,3)
assert.match(el.tripCaption.textContent,/Phòng họp B/)
assert.equal(el.tripDetails.hidden,true)
assert.equal(shared.visitors.filter(v=>v.room===3).length,5)
untilMeetingStage('end')
kickoff.id='second';kickoff.meetingRoom=3
kickoff.tasks=[{...kickoff.tasks[0],output:''},{...kickoff.tasks[0],output:''}]
kickoff.status='running';syncMeeting()
untilMeetingStage('briefing')
assert.equal(shared.visitors.filter(v=>v.room===3).length,2,'the same assignee appears only once')
kickoff.discussion={phase:'debate',speaker:'3',kind:'proposal'}
syncMeeting();untilMeetingStage('discuss')
assert.equal(projectPlayer.route.stage.id,3)
assert.equal(el.tripDetails.textContent,'Chat')
for(let i=0;i<60;i++)tick(85)
assert.equal(projectPlayer.route.stage.kind,'discuss')
assert.equal(projectPlayer.route.stage.id,3)
kickoff.discussion={phase:'debate',speaker:'0',kind:'challenge'}
syncMeeting()
for(let i=0;i<25;i++)tick(85)
assert.equal(projectPlayer.route.stage.id,0)
assert.match(projectPlayer.route.stage.text,/phản biện/)
runInContext('paintVisitors()',app)
assert.match(screen.guests3.innerHTML,/Theo dõi trong Chat chung/)
kickoff.discussion.phase='work'
syncMeeting();untilMeetingStage('meetingWork')
assert.equal(el.tripDetails.textContent,'Chi tiết')
kickoff.status='stopped';syncMeeting()
assert.equal(projectPlayer.route,null)
assert.ok(shared.visitors.every(v=>v.room<2))
console.log('Verified project meetings on both sides, six seats plus director, real task gating, return paths, replay, preview and cancellation')
// The Agency map uses the same live roles as /hub, variable seating, and
// a shared calendar. Use actual Three.js geometry, no live reads or writes.
{
 for(const file of ['team','campus'])runInContext(readFileSync('web/'+file+'.js','utf8'),ctx)
 const org=JSON.parse(readFileSync('agency/roles.json','utf8'))
 const board={departments:org.departments,roles:org.agents}
 const data={agents:[],projects:[],tasks:[],meetings:[]}
 const plan=ctx.campusPlan(board,data)
 ctx.livePlan=plan
 const layout=runInContext('officeLayout.plan=livePlan; officeLayout',ctx)
 assert.equal(plan.people.length,91)
 assert.equal(plan.departments.length,21)
 assert.equal(plan.zones.length,24)
 assert.equal(plan.zones.slice(20).flatMap(z=>z.ids).length,15)
 assert.equal(plan.people[0].key,1)
 const seen=new Set()
 ctx.staff=plan.people
 ctx.rooms=()=>plan.zones.slice(ctx.floor*4,ctx.floor*4+4)
 const v=ctx.createOfficeView(canvas(),()=>null)
 for(const [clientWidth,clientHeight] of [[320,245],[976,590]]){
  Object.assign(el.scene,{clientWidth,clientHeight})
  for(ctx.floor=0;ctx.floor<6;ctx.floor++){
   v.rebuild(0,{atDesks:true},false)
   v.paint()
   const stationed=heads()
   assert.equal(stationed.size,ctx.rooms().flatMap(z=>z.ids).length)
   for(const [id,pos] of stationed){
    const seat=layout.station(id),profile=plan.people[id]
    assert.equal(seat.level,ctx.floor)
    assert.equal(profile.dept,plan.zones[layout.home(id)].department.name)
    assert.equal(plan.index.get(String(profile.key)),id)
    assert.equal(board.roles[profile.key]?.title||Object.values(board.roles).find(a=>a.id===profile.key).title,profile.role)
    assert(Math.abs(pos.x-seat.x)<.35&&Math.abs(pos.z-seat.z)<.35)
    const screen=pos.clone().project(camera)
    assert(Math.abs(screen.x)<1&&Math.abs(screen.y)<1)
    seen.add(profile.key)
   }
   v.rebuild(0,{atDesks:false},false)
   for(let t=0;t<90;t++){
    v.animate(t*.5)
    const frame=heads()
    for(const [id,p] of frame)for(const [k,q] of frame)if(k>id)
     assert(p.distanceTo(q)>.87,'head clearance '+id+' '+k)
   }
   for(const batch of snapshot())assert(batch.every(Number.isFinite))
  }
 }
 assert.equal(seen.size,91)
 assert.equal(plan.people[plan.index.get('87')].name,'Trọng')
 const extended=ctx.campusPlan({...board,departments:[...board.departments,{id:22,name:'Phòng tùy chỉnh'},{id:23,name:'Phòng trống'}]},
  {agents:[{id:'custom',name:'Người mới',department:22},{id:'overflow',name:'Quay',department:9}]})
 assert.equal(extended.zones[extended.homes[extended.index.get('custom')]].department.id,22)
 assert.equal(extended.people.length,93)
 assert.equal(extended.zones.at(-1).ids.length,0)
 const testProject={id:'project',title:'Kiểm tra bản đồ',state:'active'}
 data.projects=[testProject]
 data.tasks=[4,13,31,62,87,91].map(key=>({id:'t'+key,project:'project',title:'Tạo tài liệu',assigned_agent:key,status:'COMPLETED'}))
 const trip=ctx.campusRuns(plan,data)[0]
 const route=ctx.createAssignment(trip,plan.people,()=>null)
 const visited=new Set()
 for(let i=0;!route.finished&&i<3000;i++){
  route.advance(.12)
  if(route.stage?.kind==='give')visited.add(route.stage.id)
 }
 assert(route.finished)
 assert.equal(visited.size,6)
 assert.equal(route.reported.size,6)
 data.tasks=[4,9,13,31,62,77,87,91,7].map(key=>({id:'m'+key,project:'project',title:'Phản biện',assigned_agent:key,status:'COMPLETED'}))
 data.meetings=[{id:'m',tasks:data.tasks.map(t=>t.id),project:'project',title:'Cuộc họp'}]
 const meeting=ctx.campusRuns(plan,data)[0]
 const meetingTrip=ctx.createAssignment(meeting,plan.people,()=>({level:6}))
 for(let i=0;!meetingTrip.finished&&i<3000;i++)meetingTrip.advance(.12)
 assert(meetingTrip.finished)
 assert.equal(meetingTrip.reported.size,9)
 const engineering=JSON.parse(readFileSync('agency/engineering.json','utf8'))
 const full=ctx.campusPlan({...board,engineering},data)
 assert.equal(full.people.length,136)
 assert.equal(full.index.size,136)
 assert.equal(full.zones.length,40)
 assert.equal(full.zones.slice(24).flatMap(z=>z.ids).length,50)
 assert.equal(full.zones.slice(24).filter(z=>z.ids.length===0).length,0)
 assert.equal(full.people[full.index.get('56')].name,'Phong')
 ctx.livePlan=full
 runInContext('officeLayout.plan=livePlan',ctx)
 ctx.rooms=()=>full.zones.slice(ctx.floor*4,ctx.floor*4+4)
 ctx.staff=full.people
 const techView=ctx.createOfficeView(canvas(),()=>null)
 for(const [clientWidth,clientHeight] of [[320,245],[976,590]]){
  Object.assign(el.scene,{clientWidth,clientHeight})
  for(ctx.floor=0;ctx.floor<10;ctx.floor++){
   techView.rebuild(0,{atDesks:true},false);techView.paint()
   assert.equal(heads().size,ctx.rooms().flatMap(z=>z.ids).length)
   for(const [id,p] of heads()){
    const desk=layout.station(id),screen=p.clone().project(camera)
    assert.equal(desk.level,ctx.floor)
    assert(Math.abs(screen.x)<1&&Math.abs(screen.y)<1)
    assert(Math.abs(p.x-desk.x)<.35&&Math.abs(p.z-desk.z)<.35)
   }
  }
 }
 console.log('Verified engineering map: 16 rooms, 50 roles, 136 unique IDs and seats, 320 and 976 px')
 console.log('Verified 21 departments, 91 unique desks, both viewports, custom teams, TinyPop, handoffs and meeting paths')
}
