// World-space waypoints shared by the floor plan, furniture and people.
const officeLayout={
 rowSpacing:9.76,walkway:4.12,
 get liftZ(){return this.walkway-this.rowSpacing/2},
 center(room){return [(room%2-.5)*10,(Math.floor(room/2)%2-.5)*this.rowSpacing]},
 // Legacy trip recordings use three consecutive seats per room. The live map
 // indexes agents by physical seat, independently of their permanent v17 IDs.
 plan:null,
 home(id){return this.plan ? this.plan.homes[id] : Math.floor(id/3)},
 members(room){return this.plan ? this.plan.zones[room].ids : [room*3,room*3+1,room*3+2]},
 meeting(room){return this.plan ? room===0 && this.members(room).length===3 : [0,5,10].includes(room)},
 seat(id){
  const room=this.home(id),ids=this.members(room),i=ids.indexOf(+id)
  const lead=i===0,meeting=this.meeting(room)
  if(this.plan&&!meeting){
   // Two staggered rows leave continuous aisles along the outer walls.
   const n=ids.length,cols=Math.ceil(n/2),back=n>3&&i<cols
   const width=n<=3?n:back?cols:n-cols,index=n<=3||back?i:i-cols
   return {x:(index-(width-1)/2)*2.29,z:n<=3?.64:back?-1.12:1.35,
    yaw:Math.PI,rise:id===0?1:0,side:index<width/2?-1:1,compact:n>3,back}
  }
  if(meeting&&lead)return {x:0,z:-1.84,yaw:0,rise:id===0?1:0,side:-1}
  const x=meeting?(id%3===1?-1.26:1.26):(id%3-1)*2.42
  return {x,z:meeting?.96:.64,yaw:Math.PI,rise:0,side:x>0?1:-1}
 },
 point(room,x,z){
  const [a,b]=this.center(room)
  return {x:a+x,z:b+z,level:Math.floor(room/4)}
 },
 station(id){
  const seat=this.seat(id)
  return {...seat,...this.point(this.home(id),seat.x,seat.z),talk:0,walk:0,phase:0,stride:0}
 }
}

function canVisit(job,team){
 return String(job.person)==='0'&&job.tasks.some(t=>+t.id>0&&team[t.id])
}

// Each trip begins and ends inside a room, following the door, gallery and
// central lift. Floor changes only occur at the lift, never midway through a desk.
function galleryRoute(from,to){
 if(from===to)return []
 const [ax,az]=officeLayout.center(from),[bx,bz]=officeLayout.center(to)
 const a=Math.floor(from/4),b=Math.floor(to/4)
 const stops=[{x:ax+.29,z:az+3.22,level:a},{x:ax,z:az+officeLayout.walkway,level:a}]
 if(az!==bz||a!==b)stops.push({x:0,z:az+officeLayout.walkway,level:a})
 if(a!==b)stops.push({x:0,z:officeLayout.liftZ,level:a},{x:0,z:officeLayout.liftZ,level:b})
 if(az!==bz||a!==b)stops.push({x:0,z:bz+officeLayout.walkway,level:b})
 stops.push({x:bx,z:bz+officeLayout.walkway,level:b},{x:bx+.29,z:bz+3.22,level:b})
 return stops.filter((v,i)=>!i||v.x!==stops[i-1].x||v.z!==stops[i-1].z||v.level!==stops[i-1].level)
}

// Both work trips and breaks use the same path around the meeting table.
function deskAisle(id){
 const r=officeLayout.home(id),p=(x,z)=>officeLayout.point(r,x,z)
 const base=officeLayout.seat(id)
 if(base.compact){
  if(!base.back)return [p(base.x,2.32)]
  const side=base.side*3.46
  return [p(base.x,-.61),p(side,-.61),p(side,2.17),p(base.side*1.77,2.39)]
 }
 if(base.yaw===0){
  const side=id===0?-1:1
  return [p(side*2.37,-1.84),p(side*2.89,-1.39),p(side*2.89,1.61),p(side*2.1,2.35)]
 }
 return base.x<-.5?[p(base.x,1.73),p(-.34,1.69)]:[p(base.x,1.85)]
}
function createAssignment(job,team,getCommons=()=>null){
 const poses=new Map(),rooms=new Set(),reported=new Set()
 let stage,elapsed=0,sequence,finished=false
 const route={poses,rooms,reported,get job(){return job},get stage(){return stage},get finished(){return finished},
  get meeting(){return finished?null:stage?.meeting},update(next){job=next},advance}
 const at=(room,x,z)=>officeLayout.point(room,x,z)
 const station=id=>officeLayout.station(id)
 const host=room=>at(room,-.92,2.86),guest=room=>at(room,.78,2.51)
 const pi=Math.PI
 const ease=t=>Math.max(0,Math.min(1,t))**2*(3-2*Math.max(0,Math.min(1,t)))
 const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*ease(t)
 function include(room){
  if(rooms.has(room))return
  rooms.add(room)
  for(const id of officeLayout.members(room))poses.set(id,station(id))
 }
 function step(kind,id,text,duration,draw=()=>{},prop=''){
  return {kind,id,text,duration,draw,prop}
 }
 function* move(kind,id,text,points,face,prop='',speed=3.65){
  const p=poses.get(id)
  let walked=0
  for(let i=0;i<points.length;i++){
   const end=points[i],start={...p}
   if(end.level!==p.level){
    yield step('lift',id,team[id].name+' đi thang máy đến tầng '+(end.level+1),.66,t=>{
     p.level=t<.5?start.level:end.level
     p.lift=Math.sin(pi*t)
    },prop)
    p.lift=0
    continue
   }
   const dx=end.x-start.x,dz=end.z-start.z,len=Math.hypot(dx,dz)
   if(len<.01)continue
   const heading=Math.atan2(dx,dz),next=points[i+1]
   const duration=len/speed+.085
   const last=!next||next.level!==p.level
   yield step(kind,id,text,duration,t=>{
    const u=t*.76+ease(t)*.24
    p.x=start.x+dx*u;p.z=start.z+dz*u
    p.yaw=turn(start.yaw,heading,t*3.2)
    if(last)p.yaw=turn(p.yaw,face,(t-.62)/.38)
    p.walk=ease(t*4+start.walk)*(last?ease((1-t)*4):1)
    p.stride=.79;p.phase=(walked+len*u)*pi/p.stride
   },prop)
   walked+=len
  }
  p.yaw=face;p.walk=0
 }
 function* chair(kind,id,text,up,prop=''){
  const p=poses.get(id),base=station(id)
  yield step(kind,id,text,.54,t=>{
   p.rise=ease(up?t:1-t)
   p.yaw=turn(base.yaw,base.yaw===0?pi/2:0,p.rise)
  },prop)
 }
 const aisle=deskAisle
 function* exchange(id,report){
  const worker=poses.get(id),director=poses.get(0)
  const text=report?team[id].name+' báo cáo cho Minh':'Minh giao việc cho '+team[id].name
  yield step(report?'report':'give',id,text,1.85,t=>{
   const wave=Math.sin(pi*t)
   director.talk=wave*(report?.5:1);worker.talk=wave*(report?1:.5)
   stage.transfer=ease((t-.14)/.72)
  },report?'report':'task')
  director.talk=worker.talk=0
 }
 function* run(){
  include(0)
  while(!canVisit(job,team)){
   if(job.status==='done'){yield step('finish',0,'Minh đã gửi báo cáo',3);return}
   yield step('plan',0,job.status==='queued'?'Đã nhận yêu cầu · Chờ AI':'Minh đang lập kế hoạch',.5,t=>poses.get(0).talk=.4+.19*Math.sin(t*pi*2))
  }
  poses.get(0).talk=0
  if(job.projectId&&getCommons()){
   // Use the actual AI plan. Other members of the same departments stay put.
   const ids=[0,...new Set(job.tasks.map(t=>+t.id).filter(id=>id>0&&team[id]))]
   poses.clear()
   for(const id of ids){rooms.add(officeLayout.home(id));poses.set(id,station(id))}
   yield* projectMeeting(route,ids,team,getCommons)
   yield step('finish',0,officeLayout.plan?'Đã hoàn tất các phần việc':'Minh đã gửi báo cáo',4)
   return
  }
  const groups=new Map()
  for(const task of job.tasks){
   const id=+task.id,r=officeLayout.home(id)
   if(!(id>0&&team[id]))continue
   if(!groups.has(r))groups.set(r,new Set())
   groups.get(r).add(id)
   include(r)
  }
  const dept=r=>team[officeLayout.members(r)[0]].dept
  let room=0
  yield* move('leave',0,'Minh chuẩn bị đi giao việc',[...aisle(0),host(0)],pi/2,'task',2.85)
  // Deliver once per person, visiting each assigned department once.
  for(const [r,people] of groups){
   if(r!==room)yield* move('visit',0,'Minh đến phòng '+dept(r),[...galleryRoute(room,r),host(r)],pi/2,'task')
   room=r
   for(const id of people){
    const name=team[id].name,text=name+' đến nhận việc'
    yield* chair('approach',id,text,true)
    yield* move('approach',id,text,[...aisle(id),guest(r)],-pi/2,'',2.5)
    yield* exchange(id,false)
    const desk=name+' về bàn làm việc'
    yield* move('desk',id,desk,[...aisle(id).reverse(),station(id)],0,'task',2.55)
    yield* chair('desk',id,desk,false,'task')
    yield step('type',id,name+' làm việc tại bàn',1.05)
   }
  }
  if(room!==0)yield* move('return',0,'Minh về phòng Điều hành',[...galleryRoute(room,0),host(0)],pi/2)
  const people=[...new Set(job.tasks.map(t=>+t.id).filter(id=>id>0&&team[id]))]
  while(reported.size<people.length){
   // Polling may skip entire states or return the same result many times.
   // Only an actual output can release an employee from their desk.
   const pending=people.filter(id=>!reported.has(id))
   const id=pending.find(key=>job.tasks.filter(t=>+t.id===key).every(t=>t.output?.trim()))
   if(id===undefined){
    if(job.status==='done')break
    const who=+job.tasks.find(t=>pending.includes(+t.id)&&!t.output)?.id||pending[0]
    yield step('work',who,job.tasks.find(t=>+t.id===who&&!t.output)?.progress||team[who].name+' đang làm việc',.5)
    continue
   }
   const r=officeLayout.home(id),name=team[id].name,text=name+' đến gặp Minh'
   yield* chair('deliver',id,text,true,'report')
   yield* move('deliver',id,text,[...aisle(id),...galleryRoute(r,0),guest(0)],-pi/2,'report')
   yield* exchange(id,true)
   reported.add(id)
   const back=name+' trở về phòng '+dept(r)
   yield* move('back',id,back,[...galleryRoute(0,r),...aisle(id).reverse(),station(id)],0,'',4.2)
   yield* chair('back',id,back,false)
  }
  yield* move('review',0,'Minh về bàn tổng hợp',[...aisle(0).reverse(),station(0)],0,'report',2.9)
  while(job.status!=='done')yield step('summary',0,'Minh đang tổng hợp báo cáo',.5,()=>{},'report')
  yield step('finish',0,officeLayout.plan?'Đã hoàn tất các phần việc':'Minh đã gửi báo cáo',4)
 }
 function advance(seconds){
  if(finished)return
  elapsed+=seconds
  while(!stage||elapsed>=stage.duration){
   if(stage){stage.draw(1);elapsed-=stage.duration}
   stage=sequence.next().value
   if(!stage){finished=true;return}
  }
  stage.draw(elapsed/stage.duration)
 }
 sequence=run()
 advance(0)
 return route
}

// Keep one visible director even if several briefs are queued. Replays and
// demonstrations only read snapshots and never write to the jobs endpoint.
function createAssignmentPlayer(redraw,offFollow,atDesks=false,getCommons=()=>null){
 const prepare=job=>createAssignment(job,staff,getCommons)
 let current=null,following=false,playing=true,mode='',last='',known=[],cast=''
 const queue=new Map(),dismissed=new Set()
 const panel=$('journey'),follow=$('followTrip'),details=$('tripDetails')
 function render(){
  if(!current)return
  const {job,stage,poses}=current,p=poses.get(stage.id)
  // Continue receiving real results without moving the camera or showing
  // a traveler while the user has placed everyone at their desks.
  follow.hidden=atDesks
  if(atDesks){
   panel.dataset.phase='task'
   details.hidden=mode==='demo'
   details.textContent=job.discussion?.phase==='debate'?'Chat':job.status==='done'?'Báo cáo':'Chi tiết'
   $('tripCaption').textContent=mode==='demo'?'Minh họa':mode==='replay'?'Xem lại':job.project
   $('tripAction').textContent=mode?(playing?'Bật di chuyển':'Bỏ cố định')+' để xem hành trình':states[job.status]+' · Nhân viên tại bàn'
   $('tripIcon').innerHTML=icon('desk',20)
   $('traveler').hidden=true
   return
  }
  const room=officeLayout.home(stage.id),name=staff[stage.id].name
  const floorChanged=following&&p.level!==floor
  if(floorChanged){floor=p.level;drawFloors()}
  const key=[stage.kind,stage.text,stage.id,mode,following,playing,p.level,job.status,job.discussion?.phase].join('|')
  if(last!==key){
   last=key
   const result=['deliver','report','review','summary','back','finish','meetingReport','meetingEnd','disperse'].includes(stage.kind)||stage.prop==='report'
   const subtitle=[mode==='demo'?'Minh họa':mode==='replay'?'Xem lại':job.project,
     stage.meeting?.name||('Tầng '+(p.level+1)),stage.id&&stage.kind!=='report'?dept(room):''].filter(Boolean)
   panel.dataset.phase=result?'report':'task'
   $('tripCaption').textContent=subtitle.join(' · ')
   const action=mode==='demo'&&stage.kind==='finish'?'Đã xem hết quy trình':stage.text
   const headline=action.length>85?action.slice(0,82)+'…':action
   $('tripAction').textContent=playing?headline:'Tạm dừng · Nhấn ▶ để xem tiếp'
   $('tripAction').title=action
   $('tripIcon').innerHTML=icon(result?'report':stage.meeting?'meeting':stage.kind==='work'||stage.kind==='type'?'clock':'send',20)
   $('traveler').textContent=name
   $('traveler').dataset.phase=panel.dataset.phase
   follow.setAttribute('aria-pressed',String(following))
   follow.title=following?'Xem toàn cảnh':'Theo dõi nhân viên'
   follow.setAttribute('aria-label',follow.title)
   follow.innerHTML=icon(following?'expand':'locate')
   details.hidden=mode==='demo'
   details.textContent=job.discussion?.phase==='debate'?'Chat':job.status==='done'?'Báo cáo':'Chi tiết'
  }
  // Only the director and nonresident employees returning to floor 1
  // require extra instances. Do not recreate meshes between waypoints.
  const members=[...current.rooms].join(',')
  if(floorChanged||members!==cast){cast=members;redraw()}
 }
 function show(route,kind=''){
  mode=kind;current=route;following=!!route;last='';cast='-'
  panel.hidden=!route
  if(route)render()
  else{$('traveler').hidden=true;if(!atDesks)redraw()}
 }
 function next(){
  const live=[...queue.values()]
  return live.find(r=>r.job.status!=='queued')||live[0]||null
 }
 function end(skip=false){
  if(!current)return
  if(!mode){
   if(skip)dismissed.add(current.job.id)
   queue.delete(current.job.id)
  }
  show(next())
 }
 function sync(list){
  known=list
  const valid=list.filter(j=>String(j.person)==='0'&&(active(j)||j.status==='done'))
  for(const id of queue.keys())if(!valid.some(j=>j.id===id))queue.delete(id)
  for(const j of [...valid].reverse()){
   if(queue.has(j.id))queue.get(j.id).update(j)
   else if(active(j)&&!dismissed.has(j.id))queue.set(j.id,prepare(j))
  }
  for(const id of dismissed)if(!valid.some(j=>j.id===id))dismissed.delete(id)
  if(mode==='demo')return
  if(mode==='replay'&&valid.some(j=>j.id===current.job.id))return
  if(!current||mode||!queue.has(current.job.id)||current.job.status==='queued'&&current!==next()){
   if(current||queue.size)show(next())
  }else render()
 }
 function watch(id,previewRoom){
  const j=known.find(j=>j.id===id)
  if(!j){
   if(id!==undefined)return
   if((previewRoom===2||previewRoom===3)&&getCommons()){
    const plan=officeLayout.plan ? officeLayout.plan.preview(previewRoom) : previewRoom===2?[[3,'Chốt kích thước sản phẩm'],[6,'Kiểm tra mẫu in'],[9,'Lên kế hoạch ra mắt']]:
      [[24,'Lập danh sách cảnh quay'],[27,'Chụp ảnh sản phẩm'],[19,'Biên tập nội dung'],[10,'Chuẩn bị bài đăng']]
    const tasks=plan.map(([id,task])=>({id:String(id),task,output:'demo'}))
    show(prepare({status:'done',person:'0',projectId:'demo',project:previewRoom===2?'Ra mắt mẫu in 3D':'Quay chụp sản phẩm',meetingRoom:previewRoom,tasks}),'demo')
    return
   }
   const tasks=(officeLayout.plan ? officeLayout.plan.preview(2).slice(0,2).map(([id])=>id) : [3,25]).map(id=>({id:String(id),output:'demo'}))
   show(prepare({status:'done',person:'0',tasks}),'demo')
  }else if(active(j)){
   dismissed.delete(id)
   if(!queue.has(id))queue.set(id,prepare(j))
   show(queue.get(id))
  }else if(j.status==='done'&&canVisit(j,staff)){
   queue.delete(id)
   show(prepare(j),'replay')
  }
 }
 function unfollow(){
  if(!following)return
  following=false;render()
  if(!atDesks)offFollow()
 }
 function hold(on){
  const preserveView=!following
  atDesks=on;last='';cast='-'
  // render() rebuilds the cast on resume, including visitors between floors.
  if(current)render()
  if(on||!current)redraw(preserveView)
 }
 follow.onclick=()=>{
  if(following)unfollow()
  else{following=true;cast='-';render()}
 }
 details.onclick=()=>officeLayout.plan ? campus.openRun(current.job) :
  current.job.discussion?.phase==='debate'?teamChat.follow(current.job.id):openJob(current.job.id)
 $('endTrip').onclick=()=>end(true)
 return {sync,watch,unfollow,hold,get atDesks(){return atDesks},
  get route(){return atDesks?null:current},get following(){return !atDesks&&following},
  motion(on){playing=on;render()},
  tick(dt){
   if(!current||atDesks)return
   current.advance(dt*(mode?1.38:1))
   if(current.finished)end()
   else render()
  }
 }
}
