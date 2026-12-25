// Four staggered visits. The same world-space pose drives an employee at
// their desk, in the lift and in the common rooms, even after a floor switch.
function createCommons(count,level,notify){
 const rooms=[['Phòng bếp','cup','#d26738'],['Phòng nghỉ ngơi','sofa','#427c77'],...meetingRooms]
 const poses=new Map(),visits=new Map(),busy=new Set()
 const duration=56,period=duration/4,total=count-1
 const mod=(a,b)=>((a%b)+b)%b
 const gcd=(a,b)=>b?gcd(b,a%b):a
 let step=11,signature='',visitors=[]
 while(gcd(total,step)!==1)step--
 function reserve(jobs){
  busy.clear()
  for(const j of jobs){
   busy.add(+j.person)
   for(const task of j.tasks)busy.add(+task.id)
  }
 }
 function sample(clock,route,fixed){
  poses.clear()
  const now=clock+13,last=Math.floor(now/period)
  const present=[]
  for(let n=last-3;n<=last;n++){
   const id=1+mod(n*step+5,total),slot=mod(n,4)
   // An assignment preempts a break for the remainder of this turn.
   if(!visits.has(n))visits.set(n,breakPath(id,level,slot))
   if(busy.has(id)||route?.poses.has(id))visits.set(n,null)
   const path=visits.get(n)
   if(fixed||!path)continue
   const p=path(now-period*n)
   poses.set(id,p)
   if(p.level===level)present.push({id,slot,room:slot%2,activity:p.activity})
  }
  for(const n of visits.keys())if(n<last-3)visits.delete(n)
  const meeting=fixed?null:route?.meeting
  if(meeting)for(const id of meeting.ids){
   const p=route.poses.get(id)
   if(p.level!==level)continue
   const {kind,id:speaker}=route.stage
   const activity=kind==='assemble'?'Đến họp':kind==='disperse'?'Về bàn':
    id===speaker?(kind==='meetingReport'?'Báo cáo':kind==='meetingWork'?'Đang làm':'Phát biểu'):
    route.reported.has(id)?'Đã báo cáo':'Dự họp'
   present.push({id,room:meeting.room,activity})
  }
  const key=[meeting?.room,meeting&&route.job.id,meeting&&route.stage.kind,...present.map(x=>x.id+':'+x.activity)].join(',')
  if(signature!==key){
   signature=key;visitors=present
   if(notify)notify()
  }
  return poses
 }
 return {level,rooms,reserve,sample,get visitors(){return visitors}}
}

function breakPath(id,level,slot){
 const home=officeLayout.home(id),dest=level*4+slot%2,side=slot<2?-1:1
 const lounge=slot%2===1,station=officeLayout.station(id)
 const target=officeLayout.point(dest,side*(lounge?1.18:1.47),lounge?-1.12:-.12)
 const stops=galleryRoute(home,dest)
 const lift=stops.findIndex(p=>p.level===level)
 const start=[station,...deskAisle(id),...stops.slice(0,lift)]
 const end=[...stops.slice(lift),officeLayout.point(dest,side*1.54,1.9),target]
 const pi=Math.PI,face=-side*(lounge?.26:.95)
 const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t)}
 const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*ease(t)
 const p={...station}
 function trace(points){
  let total=0
  const segments=[]
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],x=b.x-a.x,z=b.z-a.z,len=Math.hypot(x,z)
   if(len<.001)continue
   segments.push({a,x,z,len,offset:total,angle:Math.atan2(x,z)})
   total+=len
  }
  return (t,back)=>{
   const dist=total*t
   let k=0
   while(k+1<segments.length&&segments[k+1].offset<dist)k++
   const s=segments[k],u=(dist-s.offset)/s.len
   p.level=s.a.level;p.x=s.a.x+s.x*u;p.z=s.a.z+s.z*u
   p.yaw=turn(segments[k-1]?.angle??s.angle,s.angle,u*3)+(back?pi:0)
   p.walk=ease(t*18)*ease((1-t)*18)
   p.phase=(back?-1:1)*dist*pi/.74
   p.stride=.74
  }
 }
 const depart=trace(start),arrive=trace(end)
 const homeYaw=station.yaw===0?pi/2:0
 const lastYaw=Math.atan2(target.x-end.at(-2).x,target.z-end.at(-2).z)
 return elapsed=>{
  const back=elapsed>28,t=back?56-elapsed:elapsed
  Object.assign(p,station,{lift:0,relax:0,sip:0,blend:1,activity:back?'Về bàn':'Đang đến'})
  if(t<1.2){
   p.blend=ease(t/1.2)
  }else if(t<1.95){
   p.rise=ease((t-1.2)/.75)
   p.yaw=turn(station.yaw,homeYaw+(back?pi:0),p.rise)
  }else if(t<8){
   p.rise=1;depart((t-1.95)/6.05,back)
  }else if(t<8.8){
   p.rise=1;p.level=t<8.4?station.level:level;p.x=0;p.z=officeLayout.liftZ
   p.lift=Math.sin(pi*(t-8)/.8)
  }else if(t<13){
   p.rise=1;arrive((t-8.8)/4.2,back)
   p.yaw=turn(p.yaw,face,(t-12.45)/.55)
  }else{
   Object.assign(p,target)
   const seated=ease((t-13)/.95)
   p.yaw=face
   p.rise=lounge?1-seated:1
   p.relax=lounge?seated:0
   p.sip=lounge?0:seated*(.5+.5*Math.sin(elapsed*1.4+id))**3
   p.talk=seated*(.35+.33*Math.sin(elapsed*1.55+id))
   p.activity=lounge?'Thư giãn':'Uống cà phê'
  }
  return p
 }
}

// Furnishings use the same three instanced geometries as the work floors.
function furnishCommons(room,box,plant){
 if(room>=2)return furnishMeeting(room,box,plant)
 const cream='#fff1d8',oak='#cd8954',dark='#302f49',mint='#6bbeb0',orange='#f47c43'
 const round=(x,y,z,d,h,color)=>box(x,y,z,d,h,d,color,2)
 function cup(x,y,z,color){
  round(x,y+.15,z,.32,.29,color)
  round(x,y+.3,z,.263,.018,'#5b3428')
  box(x+.17,y+.16,z,.135,.15,.08,color,1)
 }
 if(room===0){
  // Tiled coffee bar, fridge, range, sink and espresso machine.
  for(let i=0;i<10;i++)for(let j=0;j<3;j++)
   box(-3.26+i*.58,1.27+j*.31,-2.92,.566,.29,.055,(i+j)%2?'#ec9869':'#ffbc80')
  box(-.73,.52,-2.34,5.53,.97,1.13,oak)
  for(let j=0;j<5;j++){
   const x=-2.89+j*1.075
   box(x,.54,-1.773,1.05,.92,.058,j===1?dark:mint)
   if(j===1)box(x,.48,-1.736,.81,.47,.03,'#655f73')
   box(x,.86,-1.71,.47,.072,.078,cream)
  }
  box(-.73,1.07,-2.35,5.56,.17,1.25,cream)
  box(2.86,1.39,-2.28,1.49,2.64,1.32,'#e3663f')
  for(const [y,h] of [[.93,1.62],[2.23,.89]]){
   box(2.86,y,-1.58,1.46,h,.14,'#ff9060')
   box(2.37,y,-1.46,.084,h*.59,.11,cream)
  }
  box(3.14,1.37,-1.49,.38,.39,.045,cream,0,.18)
  box(3.09,1.54,-1.44,.11,.12,.05,mint,1)
  box(-1.84,1.17,-2.3,1.03,.045,.92,dark)
  round(-1.85,1.39,-2.29,.74,.42,orange)
  round(-1.85,1.64,-2.29,.78,.09,cream)
  round(-1.85,1.72,-2.29,.19,.1,dark)
  box(-1.85,1.47,-2.29,1.05,.09,.14,dark)
  box(-.46,1.17,-2.33,1.16,.06,.72,'#9fafc2')
  box(-.46,1.2,-2.33,.98,.04,.59,'#667b94')
  round(-.48,1.49,-2.71,.09,.68,dark)
  box(-.48,1.83,-2.52,.09,.09,.48,dark)
  box(1.18,1.53,-2.45,1,.78,.68,dark)
  box(1.18,1.78,-2.01,.98,.28,.34,'#597c84')
  box(1.18,1.21,-2,.98,.11,.45,dark)
  for(const x of [.98,1.38])cup(x,1.29,-1.99,cream)
  box(-.82,2.21,-2.65,5.04,.11,.57,oak)
  for(let i=0;i<5;i++)round(-2.96+i*.48,2.455,-2.66,.31,.39,i%2?mint:cream)
  for(let i=0;i<3;i++)cup(.36+i*.52,2.28,-2.56,i===1?orange:dark)
  plant(-3.31,.72,1);plant(3.31,2.31,.82)
  box(0,.077,.53,4.96,.034,3.9,'#ffc881')
  for(const side of [-1,1])box(side*2.21,.1,.53,.1,.015,3.66,cream)
  round(0,.19,0,.91,.18,dark);round(0,.64,0,.16,.96,dark)
  round(0,1.12,0,1.66,.13,oak);round(0,1.2,0,1.69,.05,cream)
  round(0,1.29,0,.74,.13,mint)
  for(let j=0;j<4;j++)box(Math.sin(1.6*j)*.2,1.44,Math.cos(1.6*j)*.19,.34,.33,.33,[orange,'#e8533c','#a3c353','#ffa32c'][j],1)
 }else{
  // Framed sunset, modular sofa, woven rug, low table and reading nook.
  box(-.32,1.97,-2.84,3.5,1.63,.16,oak)
  box(-.32,1.97,-2.73,3.31,1.44,.08,'#ffbd90')
  box(.19,2.21,-2.65,.76,.76,.05,cream,1)
  box(-1.07,1.51,-2.62,1.62,.89,.04,'#cb6b65',1,-.21)
  box(.58,1.5,-2.59,1.54,.95,.04,'#517fa1',1,.19)
  box(-.32,1.46,-2.55,3.31,.39,.04,'#3e8e8e')
  box(0,.09,.24,5.71,.05,4.35,'#9aacdc')
  box(0,.126,.24,5.34,.03,4.04,'#bac8f2')
  for(let i=-2;i<=2;i++)box(i*.45,.144,1.99,.26,.016,.26,cream,0,0,.78)
  box(0,.36,-1.46,5.17,.42,1.64,'#287d7a')
  box(0,.95,-2.07,5.11,1.27,.43,'#439c92')
  for(const s of [-1,1]){
   box(1.09*s,.566,-1.29,2.15,.24,1.26,mint)
   box(1.09*s,1.15,-1.85,2.14,.98,.37,'#5ab6ae',0,0,0,-.13)
   box(2.37*s,.83,-1.32,.37,.84,1.48,'#419f97')
   box(1.94*s,1.01,-1.35,.57,.61,.47,s===1?cream:'#f4ad61',0,-s*.31)
  }
  round(-3.02,.14,-1.79,.81,.14,dark)
  round(-3.02,1.14,-1.79,.095,2.15,oak)
  round(-3.02,2.31,-1.79,1.09,.68,'#ffcc7a')
  round(-3.02,1.97,-1.79,1.03,.065,cream)
  plant(-3.26,1.63,1.11)
  box(3.21,1.29,-2.39,1.23,2.4,.78,oak)
  for(let j=0;j<3;j++){
   box(3.21,.64+j*.72,-1.96,1.06,.63,.1,'#774846')
   for(let i=0;i<4;i++)box(2.86+i*.227,.59+j*.73,-1.79,.2,.44+.06*(i%3),.37,[cream,mint,orange,'#58609d'][(i+j)%4])
  }
  round(0,.63,1,1.85,.15,oak)
  for(const d of [-1,1])box(.58*d,.36,1,.12,.54,.6,dark,0,d*.14)
  for(let i=0;i<2;i++)box(-.23,.78+i*.12,1,.75,.12,.51,i?cream:'#e58b62',0,0,.18*i)
  cup(.41,.71,1,dark)
  round(3.02,.46,1.16,1.23,.76,'#e89c5b')
  round(3.02,.87,1.16,1.25,.15,'#febc82')
 }
}
