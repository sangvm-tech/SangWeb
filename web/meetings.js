// A six-person AI plan plus Minh. Keep seat positions shared by the room
// model and walking paths. Fill opposite sides before filling the middle.
const meetingRooms=[['Phòng họp A','meeting','#6750ce'],['Phòng họp B','board','#167e9d']]
const meetingSeats=[
 {x:2.98,z:-.26,yaw:-Math.PI/2},
 ...[[1,-1],[-1,1],[0,-1],[1,1],[-1,-1],[0,1]].map(([column,side])=>
  ({x:column*1.4,z:side*1.44-.26,yaw:side<0?0:Math.PI}))
]
// An Agency meeting has up to eight invitees, a chair and the director.
function conferenceSeats(){
 if(!officeLayout.plan)return meetingSeats
 return [meetingSeats[0], ...[1,-1,3,-3].flatMap(x=>[-1,1].map(side=>
  ({x:x*.55,z:side*1.44-.26,yaw:side<0?0:Math.PI}))),{x:-2.93,z:-.26,yaw:Math.PI/2}]
}
function meetingWalk(points){
 let length=0
 const legs=[]
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz)
  if(d<.001)continue
  legs.push({a,dx,dz,d,start:length,yaw:Math.atan2(dx,dz)})
  length+=d
 }
 return {length,legs}
}

function meetingPath(id,spot,room,level){
 const home=officeLayout.home(id),dest=level*4+room,seat=conferenceSeats()[spot]
 const at=(x,z)=>officeLayout.point(dest,x,z)
 const route=galleryRoute(home,dest),lift=route.findIndex(p=>p.level===level)
 const desk=officeLayout.station(id)
 const before=meetingWalk([desk,...deskAisle(id),...route.slice(0,lift)])
 // Access the far side of the table through the left aisle. The director
 // stands at the right end, leaving the doorway clear for the whole team.
 const aisle=spot===0?[at(2.98,2.14)]:
  seat.z<0?[at(-2.93,2.11),at(-2.93,seat.z)]:[at(seat.x,2.38)]
 const target=at(seat.x,seat.z)
 const after=meetingWalk([...route.slice(lift),...aisle,target])
 return {id,spot,desk,before,after,target,seat}
}

function meetingTravel(paths,poses,getCommons){
 const speed=4.15,rise=.58,lift=.68,pi=Math.PI
 const ease=v=>{v=Math.min(1,Math.max(0,v));return v*v*(3-2*v)}
 const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*ease(t)
 const first=Math.max(...paths.map(path=>path.before.length/speed))+rise
 let duration=0
 for(const path of paths){
  path.depart=first+.61*path.spot
  path.start=path.depart-path.before.length/speed
  path.arrive=path.depart+lift+path.after.length/speed
  duration=Math.max(duration,path.arrive+rise)
 }
 function walk(p,track,distance,back){
  let i=0
  while(i+1<track.legs.length&&track.legs[i+1].start<=distance)i++
  const leg=track.legs[i],u=(distance-leg.start)/leg.d
  p.x=leg.a.x+u*leg.dx;p.z=leg.a.z+u*leg.dz
  p.yaw=turn(track.legs[i-1]?.yaw??leg.yaw,leg.yaw,u*3)+(back?pi:0)
  p.walk=ease(distance/.44)*ease((track.length-distance)/.44)
  p.stride=.78;p.phase=distance*pi/p.stride*(back?-1:1)
 }
 function sample(t,back=false){
  const level=getCommons().level
  for(const path of paths){
   const {id,spot,desk,before,after,target,seat,start,depart,arrive}=path
   const p=poses.get(id)
   Object.assign(p,desk,{lift:0})
   if(t<start){
    const up=ease((t-start+rise)/rise)
    p.rise=id?up:1
    p.yaw=turn(desk.yaw,before.legs[0].yaw+(back?pi:0),up)
    continue
   }
   p.rise=1
   if(t<depart){
    walk(p,before,(t-start)*speed,back)
   }else if(t<depart+lift){
    const u=(t-depart)/lift
    p.x=0;p.z=officeLayout.liftZ;p.lift=Math.sin(pi*u)
    p.level=u<.5?desk.level:level
   }else if(t<arrive){
    p.level=level
    walk(p,after,(t-depart-lift)*speed,back)
   }else{
    const seated=ease((t-arrive)/rise)
    p.x=target.x;p.z=target.z;p.level=level
    p.yaw=turn(after.legs.at(-1).yaw+(back?pi:0),seat.yaw,seated)
    p.rise=spot?1-seated:1
   }
  }
 }
 return {duration,sample}
}

// Only actual task outputs release reports. The animation never schedules
// another AI call, including when replaying completed work or a demonstration.
function* projectMeeting(route,ids,team,getCommons){
 const room=route.job.meetingRoom===3?3:2
 const meeting={room,ids,name:meetingRooms[room-2][0]}
 const {poses,reported}=route
 const travel=meetingTravel(ids.map((id,i)=>meetingPath(id,i,room,getCommons().level)),poses,getCommons)
 const step=(kind,id,text,duration,draw)=>({kind,id,text,duration,draw,meeting})
 const speak=(kind,id,text,duration)=>step(kind,id,text,duration,t=>{
  for(const who of ids){
   const p=poses.get(who)
   p.level=getCommons().level
   p.talk=who===id?Math.sin(Math.PI*t):0
  }
 })
 yield step('assemble',0,'Minh và nhóm dự án đến '+meeting.name,travel.duration,t=>travel.sample(t*travel.duration))
 yield speak('briefing',0,'Minh mở cuộc họp · '+ids.length+' người',2.1)
 const people=ids.slice(1)
 if(route.job.discussion&&route.job.status!=='done'){
  const actions={proposal:'đang đề xuất',challenge:'đang phản biện',response:'đang hồi đáp',feedback:'đang phản biện góp ý của bạn',summary:'đang chốt ý kiến'}
  while(route.job.discussion?.phase==='debate'&&route.job.status!=='done'){
   const {speaker,kind}=route.job.discussion
   const id=ids.includes(+speaker)?+speaker:0
   yield speak('discuss',id,route.job.discussion.progress||team[id].name+' '+actions[kind]+' · Chat chung',1.15)
  }
 }else{
  for(const id of people){
   const task=route.job.tasks.find(t=>+t.id===id)
   yield speak('discuss',id,team[id].name+' · '+(task.task||'Trao đổi phần việc'),2.4)
  }
 }
 while(reported.size<people.length){
  const pending=people.filter(id=>!reported.has(id))
  const done=pending.find(id=>route.job.tasks.filter(t=>+t.id===id).every(t=>t.output?.trim()))
  if(done!==undefined){
   yield speak('meetingReport',done,team[done].name+' báo cáo kết quả · '+(reported.size+1)+'/'+people.length,1.9)
   reported.add(done)
  }else{
   if(route.job.status==='done')break
   const id=pending[0]
   yield speak('meetingWork',id,team[id].name+' đang thực hiện · '+reported.size+'/'+people.length+' đã báo cáo',1.35)
  }
 }
 while(route.job.status!=='done')yield speak('meetingSummary',0,'Minh đang tổng hợp báo cáo',1.25)
 yield speak('meetingEnd',0,'Minh kết thúc cuộc họp · Đã có báo cáo',2.25)
 yield step('disperse',0,'Cả nhóm trở về bàn làm việc',travel.duration,t=>travel.sample((1-t)*travel.duration,true))
}

function furnishMeeting(room,box,plant){
 const a=room===2,ink='#242746',white='#fffdf7',oak='#ce895b'
 const trim=a?'#6248ce':'#117c94',seat=a?'#9482ed':'#42bcbf'
 const disk=(x,y,z,d,h,c)=>box(x,y,z,d,h,d,c,2)
 // Acoustic panels and a presentation screen in A, a planning board in B.
 const slats=a?'#9281c4':'#d29c65'
 for(const sign of [-1,1]){
  for(let j=0;j<5;j++)box(sign*(2.58+.26*j),1.49,-2.88,.15,2.8,.12,slats)
 }
 box(0,1.78,-2.8,4.84,2.04,.16,a?ink:oak)
 box(0,1.78,-2.68,4.57,1.82,.09,a?'#313967':white)
 if(a){
  for(let j=0;j<6;j++){
   const h=[.38,.57,.45,.76,.91,1.16][j]
   box(-.52+.44*j,1.14+h/2,-2.609,.26,h,.064,j<3?'#a799ff':'#5aedd4')
  }
  box(-1.56,1.89,-2.6,1.14,.09,1.14,'#9880ff',2,0,0,Math.PI/2)
  box(-1.56,1.89,-2.51,.66,.09,.66,ink,2,0,0,Math.PI/2)
  box(-1.24,2.14,-2.46,.41,.45,.06,'#f8b550',0,.45)
  box(.61,1.07,-2.6,2.96,.05,.06,'#bccaff')
 }else{
  for(let i=0;i<3;i++){
   const x=(i-1)*1.48
   box(x,2.44,-2.61,1.15,.1,.055,trim)
   for(let j=0;j<4-i;j++){
    const px=x+(j%2-.5)*.61,py=2.03-.62*Math.floor(j/2)
    box(px,py,-2.61,.51,.49,.06,['#ffc459','#fd9988','#80decf','#bfadff'][(i+j)%4],0,(j%3-1)*.09)
    box(px,py+.04,-2.56,.31,.047,.04,'#685878')
   }
  }
 }
 box(0,.071,0,7.04,.03,5.22,a?'#bfb8ef':'#a1d5d9')
 box(0,.088,0,6.74,.018,4.91,a?'#d9d6f4':'#d2ece5')
 for(const side of [-1,1])box(side*1.55,.56,-.26,.22,.95,1.29,ink)
 box(0,1,-.26,4.4,.16,1.78,a?white:'#e2a574')
 box(0,.91,-.26,4.41,.055,1.79,trim)
 box(0,1.093,-.26,3.65,.025,.2,ink)
 disk(0,1.15,-.26,.45,.12,ink);disk(0,1.22,-.26,.31,.032,'#60edd8')
 for(const {x,z,yaw} of conferenceSeats().slice(1)){
  if(yaw===Math.PI/2){
   disk(x,.18,z,.69,.11,ink);disk(x,.39,z,.17,.43,ink)
   box(x,.58,z,.78,.16,.94,seat);box(x-.4,.98,z,.16,.85,.94,trim)
   continue
  }
  const dir=Math.cos(yaw)
  disk(x,.18,z,.69,.11,ink);disk(x,.39,z,.17,.43,ink)
  box(x,.58,z,.94,.16,.78,seat)
  box(x,.98,z-dir*.41,.94,.85,.16,trim)
  box(x,1.38,z-dir*.41,.91,.09,.18,seat)
  const at=-.26-dir*.49
  box(x,1.12,at,.77,.055,.45,ink)
  box(x,1.15,at,.68,.025,.37,a?'#99d8fd':'#a4f2dc')
  box(x+.48,1.17,at,.06,.085,.36,trim)
 }
 plant(-3.3,-2.33,.71)
 // A standing light marks the front corner even when viewed from behind.
 disk(3.45,.15,2.55,.64,.1,ink)
 disk(3.45,.93,2.55,.093,1.54,ink)
 disk(3.45,1.86,2.55,.61,.56,a?'#ffe1a5':'#fff7cf')
 disk(3.45,2.16,2.55,.65,.072,trim)
}
