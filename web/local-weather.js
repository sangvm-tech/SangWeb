// Open-Meteo returns UTC epoch seconds. Match each solar event to a calendar
// date in the forecast timezone, including when the device is in another zone.
function weatherCondition(code,cover){
 if(code>=95)return ['rain','Dông','storm']
 if((code>=71&&code<=77)||code===85||code===86)return ['snow','Tuyết rơi']
 if(code>=51&&code<=67||code>=80&&code<=82)return ['rain',code<60?'Mưa phùn':code>=80?'Mưa rào':'Trời mưa']
 if(code===45||code===48)return ['fog','Sương mù']
 if(code>=2||cover>=55)return ['cloud',code===3?'Trời âm u':'Nhiều mây']
 return ['sun',code===1?'Ít mây':'Trời quang']
}
function localSky(data,now,placeZone){
 let zone=data?.zone||placeZone
 try{new Intl.DateTimeFormat('vi-VN',{timeZone:zone})}catch{zone=undefined}
 const hm=new Intl.DateTimeFormat('vi-VN',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 const date=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric'})
 const today=date.format(now),clock=hm.format(now)
 const event=epochs=>epochs?.find(t=>Number.isFinite(t)&&t>0&&date.format(t*1000)===today)
 const rise=event(data?.rise),set=event(data?.set)
 const seconds=now/1000,hour=Number(clock.split(':')[0])
 const fresh=!!data&&Math.abs(seconds-data.time)<3600
 const times=rise&&set&&rise!==set
 const day=times?(rise<set?seconds>=rise&&seconds<set:seconds>=rise||seconds<set)
  :fresh?data.day:hour>=6&&hour<18
 const morning=day&&rise&&seconds-rise>=0&&seconds-rise<1800
 const evening=day&&set&&set-seconds>0&&set-seconds<=1800
 const phase=!day?'Ban đêm':morning?'Bình minh':evening?'Hoàng hôn':'Ban ngày'
 const [condition,description,glyph]=fresh?weatherCondition(data.code,data.cover):['sun','']
 const daylight=condition==='sun'?(morning?'dawn':evening?'sunset':'sun'):condition
 const kind=day?daylight:condition==='sun'?'night':condition+'Night'
 const sunHours=[]
 if(rise)sunHours.push('Mặt trời mọc '+hm.format(rise*1000))
 if(set)sunHours.push('Lặn '+hm.format(set*1000))
 const iconKey=glyph||(condition==='sun'?kind:condition)
 // Tint clear skies over the first and last half hour of daylight.
 const transition=condition==='sun'&&(morning||evening)
 const blend=transition?Math.min(1,(morning?seconds-rise:set-seconds)/1800):0
 return {from:kind,to:transition?'sun':kind,blend,day,phase,description,icon:iconKey,clock,
  temp:fresh?Math.round(data.temp)+'°C':'',observed:fresh?hm.format(data.time*1000):'',
  sunHours:sunHours.join(' · '),rise,set}
}

function localConditions(){
 const cityKey='sang-lab-os.weather.city',interval=15*60*1000
 let city=null
 try{
  const saved=JSON.parse(localStorage.getItem(cityKey))
  if(saved&&typeof saved.name==='string'&&Number.isFinite(saved.lat)&&Number.isFinite(saved.lon))city=saved
 }catch{}
 let data=null,scene,revision=0,queryId=0,timer=0,next=0,busy=false,enabled=false,notice=''
 const query=$('cityQuery'),results=$('cityResults'),reload=$('weatherReload'),locate=$('weatherLocate')
 const controller={onChange:null,onLive:null,start,stop,read:()=>scene}
 reload.innerHTML=icon('sky_auto',18)
 locate.innerHTML=icon('locate',17)+' Dùng vị trí của tôi'

 function update(){
  if(!enabled)return
  if(!$('weatherPlace')){stop();return}
  const now=Date.now()
  scene=localSky(data,now,city?.zone)
  $('weatherPlace').textContent=city?.name||(data?'Vị trí của tôi':'Giờ thiết bị')
  $('weatherReading').textContent=[scene.temp,scene.description,scene.phase].filter(Boolean).join(' · ')
  $('sunHours').hidden=!scene.sunHours
  $('sunHours').textContent=scene.sunHours
  $('weatherStatus').textContent=notice||(scene.observed?'Dữ liệu lúc '+scene.observed:'Chưa có dữ liệu thời tiết mới.')
  reload.disabled=busy
  controller.onChange?.()
  clearTimeout(timer)
  if(document.hidden)return
  const boundary=[scene.rise,scene.set].filter(t=>t*1000>now).map(t=>t*1000-now)
  if(!busy&&next>now)boundary.push(next-now)
  timer=setTimeout(resume,Math.min(60000-now%60000,...boundary)+60)
 }

 function resume(){
  if(!enabled||document.hidden)return
  if(!busy&&Date.now()>=next)refresh()
  else update()
 }

 function coords(){
  return new Promise((resolve,reject)=>{
   if(!navigator.geolocation)return reject({code:1})
   navigator.geolocation.getCurrentPosition(
    ({coords:c})=>resolve({lat:+c.latitude.toFixed(2),lon:+c.longitude.toFixed(2)}),reject,
    {enableHighAccuracy:false,maximumAge:120000,timeout:12000})
  })
 }
 async function refresh(){
  if(!enabled)return
  const id=++revision
  busy=true
  notice=city?'Đang lấy thời tiết…':'Đang xác định vị trí…'
  update()
  let point=city
  try{
   if(!point)point=await coords()
   if(id!==revision)return
   const result=await api('weather',{lat:point.lat,lon:point.lon})
   if(id!==revision)return
   data=result
   notice=''
   next=Date.now()+interval
  }catch(error){
   if(id!==revision)return
   if(!point){
    const denied=error?.code===1
    notice=denied?'Hãy cho phép vị trí trong trình duyệt hoặc tìm thành phố.':'Chưa định vị được. Hãy thử lại hoặc tìm thành phố.'
    if(denied)data=null
    next=denied?Infinity:Date.now()+5*60000
   }else{
    notice='Chưa tải được thời tiết. '+(scene.observed?'Dữ liệu gần nhất lúc '+scene.observed+'.':'Hệ thống sẽ thử lại.')
    next=Date.now()+5*60000
   }
  }finally{
   if(id===revision){busy=false;update()}
  }
 }
 function start(){
  enabled=true;next=0
  if(document.hidden)update()
  else refresh()
 }
 function stop(){
  enabled=false;revision++;busy=false
  clearTimeout(timer)
  reload.disabled=false
 }
 function changePlace(value){
  city=value;data=null;queryId++
  query.value='';results.replaceChildren()
  try{
   if(city)localStorage.setItem(cityKey,JSON.stringify(city))
   else localStorage.removeItem(cityKey)
  }catch{}
  controller.onLive()
 }
 locate.onclick=()=>changePlace(null)
 reload.onclick=()=>controller.onLive()
 query.oninput=()=>{queryId++;results.replaceChildren()}
 $('citySearch').onsubmit=async e=>{
  e.preventDefault()
  const name=query.value.trim()
  if(name.length<2)return
  const id=++queryId
  results.textContent='Đang tìm…'
  try{
   const {places}=await api('places',{query:name})
   if(id!==queryId)return
   results.replaceChildren()
   if(!places.length)results.textContent='Không tìm thấy. Hãy thử tên thành phố khác.'
   for(const place of places){
    const button=document.createElement('button')
    button.type='button';button.textContent=place.name
    button.onclick=()=>changePlace(place)
    results.append(button)
   }
  }catch{
   if(id===queryId)results.textContent='Chưa tìm được địa điểm. Hãy thử lại.'
  }
 }
 document.addEventListener('visibilitychange',()=>{
  if(document.hidden)clearTimeout(timer)
  else resume()
 })
 window.addEventListener('pageshow',resume)
 window.addEventListener('online',()=>{if(enabled&&!busy&&next!==Infinity){next=0;resume()}})
 return controller
}
