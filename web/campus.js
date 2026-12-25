// v17 floor plan. Physical zones are presentation only. All profile, task and
// project links use the original Agency identifiers, including custom agents.
function campusPlan(boot,state) {
 const agents=AgencyTeam.people(boot,state)
 const zones=[],homes=[],people=[],index=new Map()
 const floors=['Điều hành','Sáng tạo','Truyền thông','Công nghệ','Vận hành','TinyPop']
 const names=new Map(boot.departments.map(d=>[+d.id,d]))
 const groups=[
  ['Quản lý & Website',[77,78,79,80]],['Đơn hàng & Kho',[81,82,83,84]],
  ['Khách hàng & Tăng trưởng',[85,88,89,90]],['Phân tích & Tài chính',[86,87,91]]
 ]
 const add=(department,name,list)=>{
  const zone={department,name,ids:[]}
  for(const a of list) {
   const seat=people.length
   people.push({...a,key:a.id,id:seat,role:a.title,dept:department.name})
   index.set(String(a.id),seat)
   homes.push(zones.length)
   zone.ids.push(seat)
  }
  zones.push(zone)
 }
 const tech=boot.engineering,devIds=new Set(tech?.people.map(a=>String(a.id)))
 const overflow=[]
 for(let n=1;n<=20;n++){
  const d=names.get(n),all=agents.filter(a=>+a.department===n&&!devIds.has(String(a.id)))
  // Keep the executive table intact when the owner adds more roles.
  const limit=n===1?3:6
  add(d,d.name,all.slice(0,limit))
  if(all.length>limit)overflow.push([d,all.slice(limit)])
 }
 const tiny=names.get(21)
 for(const [name,keys] of groups){
  const list=keys.map(k=>agents.find(a=>+a.department===21&&String(a.id)===String(k))).filter(Boolean)
  add(tiny,name,list)
 }
 if(tech){
  floors.push('Kỹ thuật','Kỹ thuật · Dev','Kỹ thuật · Hạ tầng','Kỹ thuật · Phát hành')
  tech.rooms.forEach((label,n)=>add(names.get(15),label,tech.people.filter(a=>a.room===n)))
 }
 const newStaff=agents.filter(a=>+a.department===21&&!index.has(String(a.id)))
 if(newStaff.length)overflow.push([tiny,newStaff])
 for(const [id,d] of names)if(id>21)overflow.push([d,agents.filter(a=>+a.department===id)])
 for(const [d,list] of overflow){
  for(let i=0;i<list.length||!i;i+=6){
   const previous=zones.filter(z=>z.department===d).length
   const label=previous?d.name+' · Nhóm '+(previous+1):d.name
   add(d,label,list.slice(i,i+6))
  }
 }
 while(floors.length*4<zones.length)floors.push('Mở rộng '+(floors.length-5))
 return {people,homes,zones,index,floors,tech:!!tech,departments:boot.departments,
  preview(room){
   const rows=room===2?[[60,'Chốt kích thước sản phẩm'],[62,'Kiểm tra mẫu in'],[37,'Lên kế hoạch ra mắt']]:
    [[31,'Lập danh sách cảnh quay'],[28,'Minh họa sản phẩm'],[22,'Biên tập nội dung'],[38,'Chuẩn bị bài đăng']]
   return rows.map(([key,title])=>[index.get(String(key)),title])
  }}
}

function campusRuns(plan,state){
 const runs=[]
 const progress={WAITING_CEO:'chờ bạn duyệt',FAILED:'cần thử lại',BLOCKED:'cần hỗ trợ',
  WAITING_INPUT:'chờ bổ sung thông tin',WAITING_DEPENDENCY:'chờ bước trước',READY:'đã sẵn sàng',PLANNED:'đã lên kế hoạch'}
 const meetingTasks=new Set(state.meetings.flatMap(m=>m.tasks))
 function add(p,items,m,position){
  const tasks=[]
  for(const t of items.filter(t=>!t.eng)){
   const id=plan.index.get(String(t.assigned_agent))
   if(id===undefined)continue
   tasks.push({id,task:t.title,output:t.status==='COMPLETED'?t.id:'',
    progress:plan.people[id].name+' · '+(progress[t.status]||'đang làm việc')})
  }
  if(!tasks.some(t=>t.id>0))return
  const done=tasks.every(t=>t.output)
  if(!done&&p.state!=='active')return
  const run={id:m?.id||p.id,project:p.title,source:p.id,person:'0',status:done?'done':'running',tasks}
  if(m){
   run.projectId=p.id
   run.meetingRoom=2+position%2
   run.project=m.title+' · '+p.title
   const next=tasks.find(t=>!t.output)
   if(next)run.discussion={phase:'debate',speaker:next.id,kind:'live',progress:next.progress}
  }
  runs.push(run)
 }
 const byId=new Map(state.tasks.map(t=>[t.id,t]))
 state.meetings.forEach((m,i)=>{
  const p=state.projects.find(p=>p.id===m.project)
  if(p)add(p,m.tasks.map(id=>byId.get(id)).filter(Boolean),m,i)
 })
 for(const p of state.projects)add(p,state.tasks.filter(t=>t.project===p.id&&!meetingTasks.has(t.id)))
 return runs
}

async function loadCampus(){
 const query=new URLSearchParams(location.search)
 if(query.get('archive')==='1'||location.pathname!=='/office')return null
 if(query.get('demo')==='1')sessionStorage.setItem('demo','1')
 const visitor=document.body.dataset?.visit==='1'
 const demo=!visitor&&sessionStorage.getItem('demo')==='1'
 async function request(path,data,optional=false){
  const headers={'X-Demo':String(+demo),'X-Sang':'1'}
  const options={headers,cache:'no-store'}
  if(data){
   headers['Idempotency-Key']=crypto.randomUUID()
   headers['Content-Type']='application/json'
   options.method='POST'
   options.body=JSON.stringify(data)
  }
  const result=await fetch((visitor?'/visit/':'/v1/')+path,options)
  if(optional&&result.status===403)return null
  if(result.status===401||result.redirected){if(visitor)location.replace('/staff');else lockScreen();throw Error('Cần đăng nhập lại.')}
  if(!result.ok)throw Error((await result.json()).error||'Chưa tải được văn phòng.')
  return result.json()
 }
 let state=await request('state',null,true)
 if(!state||!['ceo','visitor'].includes(state.role))return null
 const boot=await request('boot'),plan=campusPlan(boot,state)
 let focusProject=state.projects.some(p=>p.id===query.get('project'))?query.get('project'):''
 let runs=[],watching='',loading=false,version=0
 const inTech=()=>plan.tech&&floor>=6&&floor<=9
 const techNav=()=>'<div class="techNav">'+['Điều hành','Phát triển','Hạ tầng','Phát hành'].map((s,i)=>'<button class="'+(floor===i+6?'primary':'outline')+'" onclick="changeFloor('+(6+i)+')">'+s+'</button>').join('')+'</div>'
 const atTiny=()=>floor===5||plan.zones[room]?.department.id===21
 function link(view,params={}){
  const args={view,...(focusProject?{project:focusProject}:{}),...params}
  if(atTiny())args.tiny='1'
  return '/hub?'+new URLSearchParams(args)
 }
 function action(text,view,params={},style='link'){
  if(visitor)return ''
  return '<a class="'+style+'" href="'+esc(link(view,params))+'">'+esc(text)+'</a>'
 }
 function navigation(){
  if(visitor){
   $('nav').innerHTML='<button class="active" onclick="go(0)">Khu tự trị</button><button onclick="location.assign(\'/engineering\')">Kỹ thuật</button>'
   const back=document.querySelector('.rail a')
   back.href=state.viewer?.local?'/staff':'/team';back.innerHTML='Việc của tôi<small>'+ (globalThis.SangRelease?.label||'') +'</small>'
   back.setAttribute('aria-label','Việc của tôi '+(globalThis.SangRelease?.label||''))
   $('owner').textContent=state.viewer.name.slice(0,1);$('owner').onclick=()=>location.assign(back.href)
   $('model').onclick=()=>directoryView()
   return
  }
  const tabs=[[0,'office','Khu tự trị'],[1,'folder','Dự án'],[4,'chat','Chat chung'],[2,'report','Báo cáo'],[3,'movie','Studio']]
  $('nav').innerHTML=tabs.map(([i,k,label])=>'<button class="'+(page===i?'active':'')+'" onclick="go('+i+')">'+icon(k)+'<span>'+label+'</span></button>').join('')
  $('owner').textContent=(state.viewer?.name||state.settings.ceo).trim().split(/\s/).at(-1).slice(0,1)
  $('owner').onclick=()=>state.viewer?.local?location.assign('/staff'):modal(state.settings.ceo,
   '<p>CEO · SANG LAB OS '+(globalThis.SangRelease?.label||'')+'</p><a class="outline full" href="/">Trang tổng quan</a>'+
   '<div class="campActions"><a class="danger" target="_top" href="/signout-with-chatgpt?return_to=/">Đăng xuất</a></div>')
  $('owner').title='Tài khoản và đăng xuất'
  $('owner').setAttribute('aria-label','Tài khoản và đăng xuất')
  $('model').onclick=()=>location.assign('/hub?view=agents')
  $('model').title='Xem nhân sự AI'
 }
 function showStats(){
  const working=staff.filter(a=>a.active).length
  $('stats').textContent=(demo?'DEMO · ':'')+plan.departments.length+' phòng ban · '+staff.length+' nhân viên AI · '+working+' đang làm'
  $('model').classList.toggle('online',state.hosted?.online!==false)
  $('model').innerHTML='<i class="dot"></i>'+(state.hosted?.online===false?'Bản đã lưu':'Đã kết nối')
 }
 function markWork(){
  document.querySelectorAll('.tag[data-room]').forEach(el=>{
   const people=plan.zones[+el.dataset.room].ids.map(id=>staff[id])
   el.classList.toggle('busy',people.some(a=>a.active))
   el.classList.toggle('attn',people.some(a=>a.waiting))
  })
 }
 function staffRow(a){
  const status=({analyzing:'Phân tích',planning:'Lập kế hoạch',reading:'Đọc mã',coding:'Viết mã',testing:'Kiểm thử',review:'Review',waiting:'Chờ duyệt',blocked:'Bị chặn',failed:'Cần sửa',approved:'Đã duyệt',conflict:'Xung đột',planned:'Đã lên kế hoạch',later:'Để sau',advisory:'Có phân tích',changes:'Có góp ý'})[a.job?.stage]||(a.active?'Đang làm':a.waiting?'Cần xử lý':a.job?'Đã phân công':'Sẵn sàng')
  return '<button class="person row" onclick="choosePerson('+a.id+')">'+avatar(a.id,38)+
   '<span><b>'+esc(a.name)+'</b><small>'+esc(a.role)+'</small></span><span class="workState '+(a.active?'doing':a.waiting?'needs':'')+'">'+status+'</span></button>'
 }
 function roomCard(i){
  const z=plan.zones[i],active=z.ids.filter(k=>staff[k].active).length
  const assigned=z.ids.map(k=>staff[k]).filter(a=>a.job?.stage)
  const status=assigned.length?' · '+assigned.length+' việc'+(assigned.some(a=>a.waiting)?' · Cần xem':''):''
  return '<button class="zone row" onclick="selectRoom('+i+')">'+badge(i)+'<span>'+esc(z.name)+
   '<small>'+z.ids.length+' nhân viên'+(active?' · '+active+' đang làm':'')+status+'</small></span>'+icon('right')+'</button>'
 }
 function jumpTo(){
  const opts=plan.departments.map(d=>'<option value="'+plan.zones.findIndex(z=>z.department===d)+'" '+
   (plan.zones[room]?.department===d?'selected':'')+'>'+esc(d.name)+'</option>').join('')
  return '<select class="jumpTo" aria-label="Đi đến phòng ban" onchange="if(this.value)selectRoom(+this.value)"><option value="">Đi đến phòng ban…</option>'+opts+'</select>'
 }
 function roomDetails(i){
  const z=plan.zones[i],d=z.department,agents=z.ids.map(id=>staff[id])
  return '<button class="mutebtn" onclick="overview()">'+icon('left')+' Toàn tầng</button>'+jumpTo()+
   '<h2>'+badge(i)+esc(z.name)+'</h2><p>'+(z.name!==d.name?esc(d.name)+' · ':'')+agents.length+' nhân viên</p>'+
   '<div id="zoneStaff">'+(agents.map(staffRow).join('')||(d.id===15&&plan.tech?'<button class="primary" onclick="changeFloor(6)">Tới tầng Kỹ thuật</button>':'<p>Phòng chưa có nhân viên.</p>'))+'</div>'+
   '<div class="campActions">'+action('Xem cả phòng','officeLive',{room:d.id},'outline')+
   action('Chat phòng','messages',{channel:'dept-'+d.id},'primary')+'</div>'+
   '<details><summary>Quy trình và đầu ra</summary><ol>'+d.workflow.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ol>'+
   '<div class="chips">'+d.outputs.map(x=>'<span>'+esc(x)+'</span>').join('')+'</div></details>'
 }
 function runList(){
  const items=runs.filter(run=>!focusProject||run.source===focusProject).slice().reverse()
  items.sort((a,b)=>Number(a.status==='done')-Number(b.status==='done'))
  return items.length?'<div class="row between"><h3>Hành trình dự án</h3>'+action('Công việc','tasks')+'</div>'+items.slice(0,6).map(run=>
   '<button class="zone row" data-run="'+esc(run.id)+'">'+icon('play')+'<span>'+esc(run.project)+
   '<small>'+(run.status==='done'?'Xem lại':'Theo dõi')+(run.meetingRoom?' · Phòng họp '+(run.meetingRoom===2?'A':'B'):' · Giao việc')+'</small></span></button>').join(''):''
 }
 function paintList(){
  const el=$('campRuns')
  if(!el)return
  el.innerHTML=runList()
  el.onclick=e=>{
   const run=e.target.closest('[data-run]')
   if(run)watch(run.dataset.run)
  }
 }
 function panel(){
  const el=$('panel')
  if(inCommons()&&room<0){
   el.innerHTML=commonsPanel()+'<div id="campRuns"></div>'
   paintVisitors()
  }else if(room>=0){
   el.innerHTML=roomDetails(room)
  }else{
   const first=floor*4,count=plan.zones.slice(first,first+4).reduce((n,z)=>n+z.ids.length,0)
   el.innerHTML='<div class="row between"><h2>'+esc(floors[floor])+'</h2><small>'+count+' nhân viên</small></div>'+
    (floor===5?'<p>Phát triển và vận hành TinyPop · 4 khu làm việc</p>':'')+
    jumpTo()+'<div id="floorList">'+rooms().map((d,k)=>roomCard(first+k)).join('')+'</div>'+
    '<div class="campActions">'+action(floor===5?'Bảng kinh doanh':'Nhân sự AI',floor===5?'dashboard':'agents',{},'outline')+
    action('Chat chung','messages',{},'outline')+'</div>'+
    '<form id="dispatch"><label for="brief">Giao dự án cho giám đốc</label>'+
    '<textarea id="brief" maxlength="8000" required placeholder="Mục tiêu, sản phẩm cần bàn giao và thời hạn…">'+esc(draft)+'</textarea>'+
    '<small id="campNotice" role="status"></small><button class="primary full" id="send">'+icon('send')+'Giao dự án'+(floor===5?' TinyPop':'')+'</button></form>'+
    '<div id="campRuns"></div><button class="link previewTrip" onclick="watchTrip()">'+icon('play',16)+' Xem thử quy trình giao việc</button>'
   if(visitor||inTech()){
    $('dispatch').remove()
    el.querySelector('.previewTrip')?.remove()
   }else{$('dispatch').onsubmit=submit;availability()}
  }
  paintList()
  if(focusProject){
   const title=state.projects.find(p=>p.id===focusProject)?.title
   if(title)el.insertAdjacentHTML('afterbegin','<div class="projectFilter"><span>'+esc(title)+'</span><button class="link" onclick="campus.clearFilter()">Xem tất cả</button></div>')
  }
  if(inTech())el.insertAdjacentHTML('afterbegin','<div class="techIntro"><small>TẦNG 7 · SANG LAB TECHNOLOGY CENTER</small>'+techNav()+'</div>')
  if(plan.tech&&!demo)el.insertAdjacentHTML('beforeend','<a class="outline full" href="/engineering'+(visitor?'?view=request':'')+'">'+(visitor?'Gửi yêu cầu kỹ thuật':'Trung tâm kỹ thuật')+'</a>')
  if(!demo&&!visitor)el.insertAdjacentHTML('beforeend','<a class="archiveLink" href="/office?archive=1">'+icon('folder',16)+' Hồ sơ và báo cáo cũ · v15</a>')
  el.scrollTop=0
 }
 function availability(){
  if(!$('send'))return
  const offline=state.hosted?.online===false
  $('send').disabled=offline||sending
  $('campNotice').textContent=offline?'Máy xử lý đang nghỉ. Đang xem bản đã lưu.':sending?'Đang gửi yêu cầu…':demo?'Dự án sẽ lưu trong vùng thử nghiệm.':''
 }
 let sending=false
 async function submit(e){
  e.preventDefault()
  storeDraft()
  if(sending||!draft.trim())return
  const brief=draft
  sending=true;availability()
  let saved=false
  try{
   const result=await request('do/plan',{brief,tiny:atTiny()})
   saved=true
   if(brief===draft)draft=''
   if($('brief')?.value===brief)$('brief').value=''
   focusProject=result.id
   version++
   update(await request('state'))
   if(page===0){storeDraft();panel()}
   toast('Đã tạo dự án.')
   if(page===0&&runs.some(r=>r.id===result.id))watch(result.id)
  }catch(e){toast(saved?'Đã lưu dự án. Mở Công việc để xem.':e.message)}
  finally{sending=false;availability()}
 }
 function directoryView(){
  modal('Nhân sự AI', '<input id="staffSearch" type="search" placeholder="Tìm tên, vai trò hoặc phòng ban" aria-label="Tìm nhân sự">'+
   '<div class="campDirectory">'+plan.departments.map(d=>'<section><h3>'+esc(d.name)+'</h3>'+
    staff.filter(a=>a.department===d.id).map(staffRow).join('')+'</section>').join('')+'</div>'+
   action('Quản lý phòng ban và nhân sự','agents',{},'outline full'),null,true)
  const normalize=t=>t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('đ','d')
  $('staffSearch').oninput=e=>{
   const s=normalize(e.target.value.trim())
   for(const group of document.querySelectorAll('.campDirectory section')){
    let matched=false
    for(const button of group.querySelectorAll('.person')){
     button.hidden=!normalize(group.querySelector('h3').textContent+' '+button.textContent).includes(s)
     matched||=!button.hidden
    }
    group.hidden=!matched
   }
  }
 }
 function profileView(id){
  const a=staff[id]
  if(!a)return
  if($('dialog').open)closeDialog()
  const room=plan.homes[id],id17=a.key
  if(a.no&&!visitor){
   modal(a.name,'<div class="row">'+avatar(id,53)+'<b>'+esc(a.role)+'</b></div><p>'+esc(a.skill)+'</p><h3>'+esc(a.job?.title||'Sẵn sàng')+'</h3>'+
    '<p>'+esc(a.job?.unit||'')+' '+(a.job?.progress!=null?a.job.progress+'%':'')+'</p><div class="campActions"><a class="primary" href="/engineering?person='+a.no+'">Hồ sơ & giao việc</a>'+
    (a.job?.eng?'<a class="outline" href="/engineering?id='+a.job.eng+'">Xem yêu cầu</a>':'')+'</div>')
   return
  }
  modal(a.name,'<div class="row">'+avatar(id,53)+'<div><b>'+esc(a.role)+'</b><small>'+esc(a.dept)+'</small></div></div>'+
   '<p>'+esc(a.skill)+'</p><h3>Công việc đang mở · '+a.count+'</h3><p>'+esc(a.job?.title||'Chưa có việc mở')+'</p>'+
   '<button class="link" onclick="closeDialog();selectRoom('+room+')">'+icon('locate')+' Xem bàn làm việc</button>'+
   '<div class="campActions">'+action('Hồ sơ chi tiết','officeLive',{room:a.department,employee:id17},'outline')+
   action('Trao đổi','messages',{channel:'dm-'+id17},'primary')+'</div>')
 }
 function watch(id){
  watching=id
  const run=runs.find(r=>r.id===id)
  if(!run)return
  storeDraft()
  office.player.sync([run])
  office.watch(id)
  $('map').scrollIntoView({block:'nearest'})
 }
 function openRun(run){
  location.assign(run.meetingRoom?link('messages',{channel:run.id,project:run.source}):link('tasks',{project:run.source}))
 }
 function update(next){
  state=next
  // Never interpret a seat index as an agent ID.
  const duties=AgencyTeam.duty(plan.people.map(a=>({...a,id:a.key})),state.tasks.filter(t=>!focusProject||t.project===focusProject))
  const indexed=new Map(duties.map(a=>[String(a.id),a]))
  staff=plan.people.map(a=>({...indexed.get(String(a.key)),...a}))
  runs=campusRuns(plan,state)
  const working=staff.filter(a=>a.active)
  officeLayout.working=new Set(working.map(a=>a.id))
  commons.reserve([...runs.filter(active),...(working.length?[{person:0,tasks:working}]:[])])
  if(office.player.route?.job && watching){
   const latest=runs.find(r=>r.id===watching)
   const signature=r=>r.tasks.map(t=>t.id).join(',')
   // Task reassignment can change a route's cast while a report is in progress.
   if(latest && signature(latest)!==signature(office.player.route.job))office.player.sync([])
  }
  if(watching){
   const match=runs.find(r=>r.id===watching)
   office.player.sync(match?[match]:[])
   if(!match||match.status==='done')watching=''
  }
  showStats()
  markWork()
  availability()
  paintList()
  if($('zoneStaff')&&room>=0&&plan.zones[room].ids.length)$('zoneStaff').innerHTML=plan.zones[room].ids.map(id=>staffRow(staff[id])).join('')
  if($('floorList')&&!inCommons())$('floorList').innerHTML=rooms().map((d,k)=>roomCard(floor*4+k)).join('')
  checkRelease(state.hosted?.release)
 }
 async function poll(){
  if(document.hidden||loading||sending)return
  const seq=version
  loading=true
  try{
   const data=await request('state')
   if(seq!==version)return
   if(data.agents.length!==state.agents.length||(data.departments||[]).length!==(state.departments||[]).length){
    checkRelease('roster')
    return
   }
   update(data)
  }catch{toast('Chưa cập nhật được trạng thái nhân sự.')}
  finally{loading=false}
 }
 function start(){
  document.body.classList.add('campus')
  officeLayout.plan=plan
  floors=[...plan.floors,'Sinh hoạt']
  departments=plan.zones.map(z=>[z.name,z.department.name])
  staff=plan.people
  projects=[];extra=[];account={name:state.settings.ceo}
  commons=createCommons(staff.length,plan.floors.length,paintVisitors)
  const initial=plan.zones.findIndex(z=>z.department.id===+query.get('room'))
  if(initial>=0)floor=Math.floor(initial/4)
  if(plan.tech&&query.get('floor')==='engineering')floor=6+Math.max(0,Math.min(3,Number.parseInt(query.get('area'))||0))
  office=createOffice(()=>commons)
  office.rebuild()
  go(0)
  update(state)
  if(initial>=0&&+query.get('room')!==21){
   room=initial
   office.focus(initial%4)
   panel()
  }
  setInterval(poll,12000)
  window.addEventListener('focus',poll)
 }
 function clearFilter(){
  storeDraft()
  focusProject=''
  update(state)
  panel()
 }
 return {plan,start,showStats,navigation,link,panel,markWork,directoryView,profileView,openRun,clearFilter}
}
