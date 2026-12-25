const $=id=>document.getElementById(id), esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('')

let cfg,projects,extra,staff,departments,floors,office,jobs=[],floor=0,room=-1,person='0',projectId='',draft='',page=0,current='',ready=false,notice,filterId='',timer
const states={queued:'Chờ đến lượt',planning:'Đang phân công',running:'Đang thực hiện',reporting:'Đang tổng hợp',done:'Đã có báo cáo',failed:'Cần thử lại',stopped:'Đã dừng'}
const active=j=>['queued','planning','running','reporting'].includes(j.status)
let parked=false
const priority=()=>projects.filter(x=>!x.park)
const byId=id=>projects.find(x=>x.id===id)
let commons,amenity=-1,campus=null
const inCommons=()=>floor===commons?.level
const rooms=()=>inCommons()?commons.rooms:departments.slice(floor*4,floor*4+4)
const dept=i=>departments[i]?.[0]||'Điều hành'
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4200)}
async function api(path,data,auth=false){
 const options={headers:{'X-Nep':'1','Content-Type':'application/json'}}
 if(data){options.method='POST';options.body=JSON.stringify(data)}
 const response=await fetch('/api/'+path,options)
 if(response.redirected){lockScreen();throw Error('Đăng nhập lại để tiếp tục.')}
 const body=await response.json()
 if(response.status===401){lockScreen();throw Error('Hết phiên đăng nhập.')}
 if(!response.ok)throw Object.assign(Error(body.error||'Không kết nối được văn phòng.'),{status:response.status})
 return body
}
function modal(title,html,submit,wide=false){
 const el=$('dialog')
 el.className=wide?'big':''
 el.innerHTML=`<div class="row between"><h2>${esc(title)}</h2><button class="square" aria-label="Đóng" onclick="closeDialog()">${icon('close')}</button></div>`+(submit?'<form id="form">'+html+'</form>':html)
 if(submit)$('form').onsubmit=e=>{e.preventDefault();submit(new FormData(e.target))}
 el.showModal()
}
function closeDialog(){$('dialog').close()}
function setupTeam(){
 departments=cfg.departments.concat(extra.map(d=>[d.name,d.skill]))
 staff={...cfg.staff};floors=[...cfg.floors]
 extra.forEach((x,i)=>{
  if(i%4===0)floors.push('Mở rộng '+(1+Math.floor(i/4)))
  ;['Trưởng phòng','Chuyên viên','Kiểm duyệt'].forEach((role,j)=>{
   const id=String(36+i*3+j);staff[id]={id,name:['Nhật','Tú','Hoa'][j],role,dept:x.name,skill:role+' phụ trách '+x.skill}
  })
 })
 commons=createCommons(departments.length*3,floors.length,paintVisitors)
 commons.reserve(jobs.filter(active))
 floors.push('Sinh hoạt')
}
let rev=0,account={},saving=Promise.resolve(),pendingWrites=0,saveError=false
function persist(){
 const snapshot=JSON.stringify({projects,extra,profile:account})
 pendingWrites++
 saving=saving.then(async()=>{
  if(saveError)return
  let saved=await api('state',{...JSON.parse(snapshot),rev})
  rev=saved.rev
 }).catch(e=>{
  saveError=true
  $('syncError').hidden=false
  $('syncText').textContent='Chưa lưu được thay đổi. '+e.message
 }).finally(()=>pendingWrites--)
}
window.addEventListener('beforeunload',e=>{if(pendingWrites||saveError){e.preventDefault();e.returnValue=''}})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
window.addEventListener('pagehide',()=>{document.body.style.visibility='hidden'})
function personal(){return {name:account.name||'Tôi',notes:account.notes||''}}
function lockScreen(){
 saveError=false
 document.body.innerHTML='<main class="signin"><h1><img src="/sang-lab-os.svg" alt="SANG LAB OS" width="240" height="48" style="max-width:100%;height:auto"></h1><p>Đăng nhập bằng tài khoản sở hữu văn phòng để tiếp tục.</p><a class="primary" target="_top" href="/signin-with-chatgpt?return_to=/">Đăng nhập với ChatGPT</a></main>'
}
function profile(){
 const x=personal()
 modal('Hồ sơ của tôi',`<label>Tên hiển thị<input required name="name" maxlength="40" value="${esc(x.name)}"></label>
 <label>Giới thiệu và cách bạn muốn làm việc<textarea rows="6" name="notes" maxlength="500" placeholder="Ví dụ: Tôi tự quay và dựng. Ưu tiên lịch gọn, chi phí thấp, đầu ra dạng bảng.">${esc(x.notes)}</textarea></label>
 <p>Phần giới thiệu này đi kèm mỗi lần giao việc mới cho AI. Không nhập mật khẩu hoặc thông tin khách hàng.</p><button class="primary full">Lưu hồ sơ</button>
 <div class="actions row between"><small>Chỉ chủ sở hữu có quyền truy cập</small><a class="danger" href="/signout-with-chatgpt?return_to=/" target="_top">Đăng xuất</a></div>`,f=>{
  account=Object.fromEntries(f);persist();closeDialog();nav()
 })
}
function nav(){
 if(campus)return campus.navigation()
 const liveMeeting=jobs.some(j=>active(j)&&j.discussion?.phase==='debate')
 const tabs=[[0,'office','Khu tự trị'],[1,'folder','Dự án'],[4,'chat','Chat<span> chung</span>'],[2,'report','Báo cáo'],[3,'movie','Studio']]
 $('nav').innerHTML=tabs.map(([i,k,x])=>`<button class="${page===i?'active':''}${i===4&&liveMeeting?' chatIndicator':''}" onclick="go(${i})">${icon(k)}<span>${x}</span>${(i===2&&jobs.some(active))||(i===4&&liveMeeting)?'<i class="live"></i>':''}</button>`).join('')
 $('owner').textContent=personal().name.slice(0,3)
}
function storeDraft(){if(page===0&&$('brief'))draft=$('brief').value}
function go(n){
 if(page===3&&n!==3&&!leaveEditor())return
 if(page===3&&n===3)return
 if(campus&&[1,2,4].includes(n))return location.assign(campus.link(({1:'projects',2:'reports',4:'messages'})[n]))
 storeDraft();page=n;nav();closeDialog()
 $('home').hidden=n!==0;$('page').hidden=n===0
 if(!n){$('page').innerHTML='';drawHome();office.paint()}
 if(n===1)projectPage()
 if(n===2)historyPage()
 if(n===3)showEditor()
 if(n===4)teamChat.open()
 window.scrollTo(0,0)
}
function badge(i){return `<i class="dot" style="background:${palette[i%12]}"></i>`}
function roomTag(d,i){
 if(inCommons())return `<button class="tag commonTag" id="commonTag${i}" onclick="selectAmenity(${i})">${icon(d[1],17)}<span>${d[0]}</span></button>`
 const idx=floor*4+i
 return `<button class="tag" data-room="${idx}" title="${esc(d[0])}" onclick="selectRoom(${idx})">${badge(idx)}<span>${esc(d[0])}</span></button>`
}
function mark(){
 if(campus)return campus.markWork()
 let busy=new Set(jobs.filter(active).map(j=>Math.floor((j.status==='running'?j.tasks.find(x=>!x.output)?.id:0)/3)))
 document.querySelectorAll('.tag[data-room]').forEach(el=>el.classList.toggle('busy',busy.has(+el.dataset.room)))
}
function drawFloors(){
 if(campus){
  const hide=i=>campus.plan.tech&&i>6&&i<=9, chosen=i=>floor===i||(i===6&&hide(floor))
  const buttons=floors.map((name,i)=>hide(i)?'':'<button class="'+(chosen(i)?'active':'')+'" aria-pressed="'+chosen(i)+'" onclick="changeFloor('+i+')">'+esc(name)+'</button>').join('')
  const options=floors.map((name,i)=>hide(i)?'':'<option value="'+i+'" '+(chosen(i)?'selected':'')+'>'+esc(name)+'</option>').join('')
  $('floors').innerHTML=buttons+'<select aria-label="Chọn tầng văn phòng" onchange="changeFloor(+this.value)">'+options+'</select>'
  if(office?.player?.following){
   storeDraft();room=-1;amenity=-1
   drawPanel()
  }
  return
 }
 if(inCommons()&&office?.player?.route?.meeting&&!$('commonsPanel')){
  storeDraft();amenity=-1;room=-1;person='0';drawPanel()
 }
 if(!inCommons()&&$('commonsPanel')){amenity=-1;room=-1;drawPanel()}
 $('floors').innerHTML=floors.map((x,i)=>`<button class="${floor===i?'active':''}" aria-pressed="${floor===i}" onclick="changeFloor(${i})">${esc(x)}</button>`).join('')
 const strip=$('floors'),button=strip.querySelector('.active')
 if(button)strip.scrollLeft=button.offsetLeft-strip.offsetLeft-(strip.clientWidth-button.offsetWidth)/2
}
function drawHome(){
 if(campus)campus.showStats()
 else $('stats').innerHTML=departments.length+' phòng ban <span>·</span> '+Object.keys(staff).length+' nhân viên AI <span>·</span> '+priority().length+' dự án ưu tiên'
 drawFloors()
 $('expand').innerHTML=icon($('home').classList.contains('wide')?'close':'expand')
 $('zoom').innerHTML=['minus','home','plus','rotate'].map((k,i)=>`<button class="square" title="${['Thu nhỏ','Toàn cảnh','Phóng to','Xoay phòng'][i]}" onclick="${['office.zoom(.84)','overview()','office.zoom(1.18)','office.turn()'][i]}">${icon(k,19)}</button>`).join('')
 $('all').innerHTML=icon('users')+'<span>Nhân sự</span>'
 drawPanel();mark()
}
function wide(){$('home').classList.toggle('wide');storeDraft();drawHome()}
function overview(){office.player.unfollow();storeDraft();room=-1;amenity=-1;person='0';office.reset();drawPanel()}
function changeFloor(n){office.player.unfollow();storeDraft();floor=n;room=-1;amenity=-1;person='0';office.rebuild();drawHome()}
function selectAmenity(i){
 if(!inCommons()||!commons.rooms[i])return
 office.player.unfollow();storeDraft()
 amenity=amenity===i?-1:i
 if(amenity===-1)office.reset()
 else office.focus(i)
 person='0';room=-1;drawPanel()
}
function paintVisitors(){
 if(!inCommons())return
 const route=office.player.route,meeting=route?.meeting
 commons.rooms.forEach((d,k)=>{
  const occupied=meeting?.room===k
  $('commonTag'+k)?.classList.toggle('busy',occupied)
  const list=$('guests'+k)
  if(!list)return
  list.closest('.commonRoom').classList.toggle('inSession',occupied)
  const entries=commons.visitors.filter(v=>v.room===k)
  const guests=entries.map(({id,activity})=>`<div class="guest row">${avatar(id,36)}<div><b>${esc(staff[id].name)}</b><small>${esc(staff[id].dept)}</small></div><small>${activity}</small></div>`).join('')
  let html=guests||'<small>Phòng đang trống</small>'
  if(occupied){
   const progress=route.stage.kind==='assemble'?'Đang tập trung':route.stage.kind==='disperse'?'Đang về bàn':'Đang họp'
   html=`<div class="meetingInfo"><small>${progress} · ${meeting.ids.length} người</small><b>${esc(route.job.project)}</b><p>${esc(route.stage.text)}</p>
    ${route.job.discussion?`<button class="link" onclick="followMeeting()">${icon('chat',17)} Theo dõi trong Chat chung</button>`:''}</div>`+guests
  }else if(k>=2&&!route&&!office.player.atDesks){
   html=`<button class="link meetingDemo" onclick="previewMeeting(${k})">${icon('play',16)} Xem thử họp</button>`
  }
  if(list.innerHTML!==html)list.innerHTML=html
 })
 if($('breakHint'))$('breakHint').textContent=office.player.atDesks?'Nhân viên đang ở bàn. Bật di chuyển để xem họp và nghỉ ngơi.':
  meeting?'Minh và nhóm được phân công sẽ về bàn khi có báo cáo.':'Khi bạn giao dự án cho Minh, nhóm phụ trách tự tập trung ở phòng A hoặc B.'
}
function followMeeting(){
 const run=office.player.route?.job
 if(run)return campus?campus.openRun(run):teamChat.follow(run.id)
}
function previewMeeting(roomIndex){
 if(office.player.route||office.player.atDesks)return
 office.watch(undefined,roomIndex)
 $('map').scrollIntoView({block:'nearest'})
}
function commonsPanel(){
 return `<div id="commonsPanel">
 <button class="mutebtn" onclick="changeFloor(0)">${icon('left')} Về giám đốc</button>
 <h2>Khu sinh hoạt</h2><p id="breakHint"></p><div class="commonList">
 ${commons.rooms.map(([title,glyph],i)=>`<section class="commonRoom">
 <button class="row" aria-pressed="${amenity===i}" onclick="selectAmenity(${i})">${icon(glyph,21)}${title}${icon(amenity===i?'home':'expand',17)}</button>
 <div id="guests${i}"></div></section>`).join('')}</div>
 <button class="outline full" onclick="go(4)">${icon('chat')} Mở Chat chung</button></div>`
}
function selectRoom(i){
 office.player.unfollow();storeDraft();if($('home').classList.contains('wide'))$('home').classList.remove('wide')
 if(floor!==Math.floor(i/4))changeFloor(Math.floor(i/4))
 room=i;person='0';office.focus(i%4);drawHome()
 if(innerWidth<=850)$('panel').scrollIntoView({behavior:'smooth'})
}
function choosePerson(id){
 if(campus){office.player.unfollow();return campus.profileView(id)}
 office.player.unfollow();storeDraft();person=String(id);room=-1;drawPanel();$('brief').focus()
}
function personLine(key){
 const x=staff[key]
 return `<button class="person row" onclick="choosePerson(${key})">${avatar(key,39)}<div><b>${esc(x.name)} · ${esc(x.role)}</b><small>${esc(x.skill)}</small></div>${icon('right')}</button>`
}
function opts(arr,id){return arr.map(p=>`<option value="${esc(p.id)}" ${p.id===id?'selected':''}>${esc(p.name)}</option>`).join('')}
function drawPanel(){
 if(campus)return campus.panel()
 const d=$('panel'),x=staff[person]||staff[0],direct=person==='0'
 if(inCommons()&&direct&&room<0){
  d.innerHTML=commonsPanel()
  paintVisitors()
 }else if(room>=0){
   let i=room
   d.innerHTML=`<button class="mutebtn" onclick="overview()">${icon('left')} Về giám đốc</button><h2>${badge(i)}${esc(dept(i))}</h2><p>${esc(departments[i][1])}</p>
   ${[0,1,2].map(n=>personLine(i*3+n)).join('')}
   <h3>Dự án liên quan</h3>${priority().filter(y=>y.team.includes(i)).map(y=>`<button class="list" onclick="assignProject('${y.id}')">${icon('folder')}${esc(y.name)}${icon('right')}</button>`).join('')||'<p>Chưa có dự án.</p>'}
   <button class="outline full" onclick="editProject(null,${i})">${icon('plus')} Thêm dự án</button>`
 }else{
  d.innerHTML=`${!direct?'<button class="mutebtn" onclick="overview()">← Về giám đốc</button>':''}
  <div class="row lead">${avatar(person,55)}<div><h2>${esc(x.name)} · ${direct?'Giám đốc AI':esc(x.role)}</h2><small>${direct?'Phân công và tổng hợp báo cáo':esc(x.dept)+' · Giao việc trực tiếp'}</small></div></div>
  <form id="dispatch">
  <label class="between row">Dự án<button type="button" class="link" onclick="editProject()">${icon('plus',15)} Dự án mới</button></label>
  <select aria-label="Chọn dự án" id="project" onchange="projectId=this.value;exampleHint()">${opts([{id:'',name:'Việc chung'},...priority()],projectId)}</select>
  <label for="brief">Yêu cầu của bạn</label>
  <textarea id="brief" maxlength="2200" required placeholder="Bạn muốn đội ngũ thực hiện việc gì? Hãy mô tả đầu ra và thời hạn…">${esc(draft)}</textarea>
  <button type="button" class="link tip" onclick="fillSample()">${icon('spark',16)} Dùng gợi ý cho dự án</button>
  <button class="primary full" id="send">${icon('send')} ${direct?'Giao việc cho giám đốc':'Giao việc cho '+esc(x.name)}</button></form>
  <div id="recent"></div>`
  $('dispatch').onsubmit=submitJob;exampleHint();recent()
 }
 d.scrollTop=0
}
function exampleHint(){
 let x=byId(projectId)
 $('brief').placeholder=x?.sample||'Mô tả kết quả bạn muốn nhận, thời hạn và những điều cần lưu ý…'
}
function fillSample(){
 let x=byId(projectId)
 if($('brief').value&&!confirm('Thay nội dung đang viết bằng gợi ý?'))return
 $('brief').value=x?.sample||'Chia dự án thành các đầu việc trong 7 ngày, nêu người phụ trách, sản phẩm bàn giao và mốc cần tôi duyệt.'
 $('brief').focus()
}
function watchTrip(id){
 if(page!==0)go(0)
 office.watch(id)
 $('map').scrollIntoView({block:'nearest'})
}
function recent(){
 if(!$('recent'))return
 let j=jobs.find(active)||jobs[0]
 $('recent').innerHTML=j?`<h3>Hoạt động gần nhất</h3><button class="list" onclick="openJob('${j.id}')">${icon('report')}<div>${esc(j.project)}<small>${jobLabel(j)}</small></div>${icon('right')}</button>`:`<h3>Quy trình làm việc</h3>${['Giám đốc phân công','Nhân viên thực hiện','Bạn duyệt báo cáo'].map((s,i)=>`<div class="step row"><span>${i+1}</span>${s}</div>`).join('')}`
 if(person==='0')$('recent').insertAdjacentHTML('beforeend','<button class="link previewTrip" type="button" onclick="watchTrip()">'+icon('play',16)+' Xem thử quy trình giao việc</button>')
}
async function submitJob(e){
 e.preventDefault();storeDraft()
 const x=byId(projectId),b=$('send'),notes=[personal().notes,x?.notes,x?.team?.length?'Phòng gợi ý: '+x.team.map(dept).join(', '):''].filter(Boolean).join('\n')
 if(x?.park)return toast('Chuyển dự án sang ưu tiên trước khi giao việc.')
 if(!draft.trim())return toast('Hãy nhập yêu cầu trước khi giao việc.')
 b.disabled=true
 try{
  const j=await api('jobs',{brief:draft,project:x?.name||'Việc chung',projectId,person,extra,departments:x?.team||[],notes:notes.slice(0,1600)})
  ++jobsRequest
  jobs=[j,...jobs.filter(prev=>prev.id!==j.id)]
  draft='';b.disabled=false
  if($('brief'))$('brief').value=''
  commons?.reserve(jobs.filter(active))
  office.player.sync(jobs)
  if(String(j.person)!=='0')return openJob(j.id)
  nav();recent();mark()
  const pending=jobs.some(item=>item.id!==j.id&&active(item)&&String(item.person)==='0')||
   (office.player.route?.meeting&&office.player.route.job.id!==j.id)
  if(!pending)watchTrip(j.id)
  else toast('Đã xếp việc cho Minh · '+j.project)
 }catch(err){toast(err.message);b.disabled=false;checkModel()}
}
function directory(){
 if(campus)return campus.directoryView()
 modal('Nhân sự AI',`<p>Chọn phòng để xem từng nhân viên và giao việc trực tiếp.</p><div class="grid directory">${departments.map(([d,t],i)=>`<button class="card" onclick="closeDialog();selectRoom(${i})"><h3>${badge(i)}${esc(d)}</h3><p>${esc(t)}</p>${[0,1,2].map(j=>{let x=staff[3*i+j];return '<div class="row">'+avatar(x.id,28)+esc(x.name)+' · '+esc(x.role)+'</div>'}).join('')}</button>`).join('')}</div><button class="outline full" onclick="editRoom()">＋ Thêm phòng ban</button>`,null,true)
}
function editRoom(){
 if(extra.length>=16)return toast('Đã đủ 16 phòng tùy chỉnh.')
 modal('Thêm phòng ban',`<label>Tên phòng<input required name="name" maxlength="32"></label><label>Chuyên môn của phòng<textarea required name="skill" maxlength="220"></textarea></label><p>Mỗi phòng mới có một trưởng phòng, một chuyên viên và một người kiểm duyệt.</p><button class="primary full">Tạo phòng</button>`,f=>{
  const x=Object.fromEntries(f)
  if(!x.name.trim()||!x.skill.trim())return
  extra.push(x);persist();setupTeam();closeDialog()
  // The new department can take the floor number previously used by the commons.
  const i=departments.length-1
  if(floor===Math.floor(i/4))changeFloor(floor)
  selectRoom(i)
 })
}
function assignProject(id){
 projectId=id;room=-1;person='0';go(0)
 const x=byId(id)
 if(x)changeFloor(Math.floor(x.dept/4))
 else if(inCommons())changeFloor(0)
 $('brief').focus()
}
function editProject(id=null,i=room<0?0:room){
 const x=byId(id)||{name:'',dept:i,notes:'',team:[i]}
 modal(id?'Sửa dự án':'Dự án mới',`
 <label>Tên dự án<input name="name" maxlength="100" required value="${esc(x.name)}"></label>
 <label>Phòng chủ trì<select name="dept">${departments.map(([d],n)=>`<option value="${n}" ${x.dept===n?'selected':''}>${esc(d)}</option>`).join('')}</select></label>
 <details class="collab"><summary>Phòng phối hợp · chọn thêm</summary><div class="choice">${departments.map(([d],k)=>`<label><input name="helpers" type="checkbox" value="${k}" ${x.team.includes(k)&&k!==x.dept?'checked':''}> ${esc(d)}</label>`).join('')}</div></details>
 <label>Bối cảnh gửi kèm cho AI<textarea name="notes" rows="6" maxlength="950" placeholder="Mục tiêu, người xem, ngân sách, định dạng, thời hạn…">${esc(x.notes)}</textarea></label>
 <div class="row between actions">${id?'<button type="button" class="danger" id="discard">Xóa dự án</button>':''}<button class="primary">Lưu dự án</button></div>`,f=>{
  let v=Object.fromEntries(f);v.name=v.name.trim();if(!v.name)return;if(id&&x.name!==v.name)x.sample=''
  v.dept=+v.dept;v.team=[...new Set([v.dept,...f.getAll('helpers').map(Number)])];delete v.helpers
  if(id)Object.assign(x,v)
  else{parked=false;projectId=uid();projects.unshift({...v,id:projectId,tasks:[]})}
  persist();closeDialog();if(page===1)projectPage();else{if(!id)room=-1;storeDraft();drawHome()}
 })
 if(id)$('discard').onclick=()=>{
  if(!confirm('Xóa dự án và danh sách việc thủ công khỏi tài khoản trên mọi thiết bị? Báo cáo và tài liệu Drive vẫn được giữ.'))return
  projects=projects.filter(p=>p.id!==id);if(projectId===id)projectId='';persist();closeDialog();projectPage()
 }
}
function projectPage(){
 $('page').innerHTML=`<div class="pageHead row between"><div><h1>Dự án của tôi</h1><p>Chọn một dự án để giao việc. Thông tin dự án được lưu riêng theo tài khoản.</p></div><button class="primary" onclick="editProject()">${icon('plus')} Dự án mới</button></div>
 <div class="tabs"><button class="${parked?'':'active'}" onclick="parked=false;projectPage()">Ưu tiên · ${priority().length}</button><button class="${parked?'active':''}" onclick="parked=true;projectPage()">Để sau · ${projects.length-priority().length}</button></div>
 <div class="grid">${projects.map((x,i)=>{
 if(!!x.park!==parked)return '' 
 let related=jobs.filter(j=>j.projectId===x.id),n=x.tasks.filter(t=>t.done).length
 return `<article class="card project"><div class="row between"><span>${badge(x.dept)}${esc(dept(x.dept))}</span><button class="square" title="Sửa dự án" onclick="editProject('${x.id}')">${icon('edit')}</button></div>
 <h2>${esc(x.name)}</h2><p>${esc(x.notes)||'Chưa có mô tả.'}</p>
 <div class="chips">${x.team.map(idx=>`<span>${esc(dept(idx))}</span>`).join('')}</div>
 <div class="row between bottom"><button class="link" onclick="manual(${i})">Việc riêng · ${n}/${x.tasks.length}</button><button class="link" onclick="filterReports('${x.id}')">Báo cáo · ${related.filter(j=>j.status==='done').length}</button></div>
 <div class="row between actions">${x.url?`<a class="mutebtn" href="${esc(x.url)}" target="_blank" rel="noreferrer">Nguồn ${icon('link',14)}</a>`:'<span></span>'}<button class="link" onclick="shelve(${i})">${parked?'Chuyển sang ưu tiên':'Để sau'}</button>${parked?'':`<button class="outline" onclick="assignProject('${x.id}')">Giao việc ${icon('arrow',16)}</button>`}</div></article>`
 }).join('')}</div>`
}
function shelve(i){
 const x=projects[i]
 if(!x.park&&jobs.some(j=>active(j)&&j.projectId===x.id))return toast('Dừng việc đang chạy trước khi chuyển dự án.')
 x.park=!x.park
 if(projectId===x.id)projectId=priority()[0]?.id||''
 persist();projectPage()
}
function manual(i){
 const p=projects[i]
 modal(p.name,`<h3>Việc tự theo dõi</h3>${p.tasks.map((x,n)=>`<div class="row checkline"><input type="checkbox" ${x.done?'checked':''} onchange="projects[${i}].tasks[${n}].done=this.checked;persist();projectPage()"><button class="link" onclick="renameTask(${i},${n})">${esc(x.name)}</button><button class="square" onclick="removeTask(${i},${n})">${icon('close')}</button></div>`).join('')}<label>Thêm việc<input name="task" required maxlength="220"></label><button class="primary full">Lưu</button>`,f=>{
   if(!f.get('task').trim())return
   p.tasks.push({name:f.get('task').trim(),done:false});persist();projectPage();manual(i)
 })
}
function renameTask(i,n){let t=projects[i].tasks[n],s=prompt('Đổi tên việc',t.name);if(s?.trim()){t.name=s.trim().slice(0,220);persist();manual(i)}}
function removeTask(i,n){if(confirm('Xóa việc này?')){projects[i].tasks.splice(n,1);persist();projectPage();manual(i)}}
function openJob(id){current=id;filterId='';go(2)}
function filterReports(id){current='';filterId=id;go(2)}
const date=ms=>new Date(ms).toLocaleString('vi-VN',{dateStyle:'short',timeStyle:'short'})
const jobLabel=j=>active(j)&&j.discussion?.phase==='debate'?'Đang họp':states[j.status]
const statusBadge=j=>`<span class="pill ${j.status}">${active(j)?'<i class="live"></i>':''}${jobLabel(j)}</span>`
function historyPage(){
 const list=jobs.filter(j=>!filterId||j.projectId===filterId),j=list.find(x=>x.id===current)||list[0]
 current=j?.id||''
 $('page').innerHTML=`<div class="pageHead row between"><h1>Báo cáo công việc</h1><button class="primary" onclick="go(0)">${icon('plus')} Giao việc</button></div>
 <div class="history"><div><select aria-label="Lọc dự án" onchange="filterId=this.value;historyPage()">${opts([{id:'',name:'Tất cả dự án'},...projects],filterId)}</select>
 ${list.map(m=>`<button class="card log ${m===j?'selected':''}" onclick="current='${m.id}';historyPage()"><div class="row between">${statusBadge(m)}<small>${date(m.created)}</small></div><h3>${esc(m.project)}</h3><small>${esc(m.brief.slice(0,95))}</small></button>`).join('')}</div>
 ${j?reportView(j):'<article class="card"><h2>Chưa có báo cáo</h2><p>Giao việc cho giám đốc để xem phân công và sản phẩm của từng người tại đây.</p></article>'}</div>`
}
function formatted(text){
 return esc(text).replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>').replace(/^#{1,4} (.+)$/gm,'<b>$1</b>')
}
function reportView(j){
 const meeting=j.discussion,debate=meeting?.phase==='debate'&&active(j)
 const n=j.tasks.filter(t=>t.output).length
 const oldOpen=[...document.querySelectorAll('details[open]')].map(el=>el.id)
 let s=j.status==='running'?'Đang làm · '+j.tasks[n]?.name:j.status==='reporting'?'Minh đang tổng hợp báo cáo':states[j.status]
 if(debate)s=meeting.kind==='summary'?'Minh đang chốt ý kiến':'Đang họp · '+(staff[meeting.speaker]?.name||'Nhân viên')+' đang soạn ý kiến'
 return `<article class="card result"><div class="row between">${statusBadge(j)}<small>${j.meetingRoom===2?'Phòng họp A · ':j.meetingRoom===3?'Phòng họp B · ':''}${esc(j.model)} · ${date(j.created)}</small></div><h2>${esc(j.project)}</h2><p class="pre">${esc(j.brief)}</p>
 ${active(j)?`<div class="progress"><div style="width:${100*(n+.5)/(j.tasks.length+1)}%"></div></div><p>${esc(s)} · ${ready?'AI cần vài phút. Bạn có thể rời tab.':'Đã lưu. Đang chờ máy AI trên Cloud kết nối.'}</p>`:''}
 ${meeting?`<button class="${debate?'primary':'outline'}" onclick="teamChat.follow('${j.id}')">${icon('chat',18)} ${debate?'Theo dõi trong Chat chung':'Xem nội dung cuộc họp'} · ${meeting.complete}/${meeting.total}</button>`:''}
 ${j.error?'<p class="danger">'+esc(j.error)+'</p>':''}
 ${j.report?`<section class="summary"><div class="row">${avatar(0,37)}<b>Minh · Báo cáo giám đốc</b></div><div class="pre">${formatted(j.report)}</div></section>`:''}
 <h3>Phân công · ${n}/${j.tasks.length}</h3>
 ${j.tasks.map((t,i)=>`<details id="task${j.id}${i}" ${oldOpen.includes('task'+j.id+i)?'open':''}><summary><div class="row">${avatar(t.id,40)}<div><b>${esc(t.name+' · '+t.role)}</b><small>${esc(t.dept)} · ${t.output?'Xem kết quả':debate?'Đang họp':j.status==='running'&&n===i?'Đang thực hiện':active(j)?'Chờ đến lượt':'Chưa xong'}</small></div>${icon(t.output?'right':'clock')}</div><p>${esc(t.task)}</p></summary><div class="pre">${formatted(t.output||'Chưa có bản thảo.')}</div></details>`).join('')||'<p>Chưa có phân công.</p>'}
 <div class="actions row">${active(j)?'<button class="outline" onclick="act(\'stop\')">Dừng</button>':`<button class="danger" onclick="act('delete')">Xóa</button>${j.status!=='done'?'<button class="outline" onclick="act(\'retry\')">Tiếp tục</button>':'<button class="outline" onclick="revise()">Yêu cầu sửa</button>'}`}
 ${String(j.person)==='0'&&(active(j)||j.status==='done'&&canVisit(j,staff))?`<button class="outline" onclick="watchTrip('${j.id}')">${icon('play')}${active(j)?'Xem trên bản đồ':'Xem lại hành trình'}</button>`:''}
 <button class="outline" onclick="teamChat.share('${j.id}')">${icon('chat')} Chia sẻ vào nhóm</button>
 ${n?`<button class="primary" onclick="downloadReport()">${icon('down')} Tải báo cáo</button>`:''}</div></article>`
}
function download(blob,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
function downloadReport(){
 let j=jobs.find(x=>x.id===current)
 let s=['# '+j.project,date(j.created)+' · '+states[j.status]+' · '+j.model,j.brief,'## Báo cáo giám đốc',j.report||'Chưa có kết luận',...j.tasks.map(t=>'## '+t.dept+' · '+t.name+' · '+t.role+'\n\n'+t.task+'\n\n'+(t.output||'Chưa hoàn thành'))].join('\n\n')
 download(new Blob([s],{type:'text/markdown;charset=utf-8'}),'SANG-LAB-OS-Bao-cao-'+j.id.slice(0,6)+'.md')
}
function revise(){
 const j=jobs.find(x=>x.id===current)
 draft='Sửa kết quả theo yêu cầu: \n\nĐề bài trước: '+j.brief.slice(0,500)+'\nBáo cáo trước: '+j.report.slice(0,1050)
 assignProject(priority().find(x=>x.id===j.projectId)?.id||'');$('brief').setSelectionRange(26,26)
}
async function act(action){
 if(action==='delete'&&!confirm(jobs.find(j=>j.id===current)?.discussion?'Xóa báo cáo, bản thảo và nội dung cuộc họp trong Chat chung?':'Xóa báo cáo cùng bản thảo của các nhân viên?'))return
 try{await api(action,{id:current});await refresh()}catch(e){toast(e.message)}
}
let jobsRequest=0
async function refresh(){
 const seq=++jobsRequest,next=await api('jobs')
 if(seq!==jobsRequest)return
 if(JSON.stringify(next)!==JSON.stringify(jobs)){
  let done=next.find(j=>j.status==='done'&&jobs.some(y=>y.id===j.id&&active(y)))
  jobs=next;commons?.reserve(jobs.filter(active));office.player.sync(jobs);nav();mark();recent()
  if(done)toast('Minh đã gửi báo cáo · '+done.project)
  if(page===2)historyPage()
 }
}
function modelInfo(){
 modal('Kết nối AI',`<h3>${esc(cfg.model)}</h3><p>${cfg.local?'Mô hình chạy cùng máy với máy chủ web.':'Mô hình chạy trên máy Cloud của bạn.'} Mỗi nhân viên dùng chung mô hình, có chuyên môn riêng và nhận nội dung từ các bước trước.</p><p>${ready?'Đã kết nối. Hãy kiểm tra kết quả trước khi sử dụng.':'Máy AI đang ngoại tuyến. Bạn vẫn có thể tạo dự án và lưu yêu cầu. Việc đang chờ sẽ được xử lý khi máy AI kết nối lại.'}</p><button class="primary full" onclick="checkModel();closeDialog()">Kiểm tra lại</button>`)
}
// A resumed standalone app can be running an older document. Never discard
// an in-progress edit or recording just because a deployment finished.
let offeredRelease=''
function checkRelease(release){
 if(!release||release===document.documentElement.dataset.release||offeredRelease===release)return
 if(globalThis.SangRelease && release!=='roster')return globalThis.SangRelease.check()
 offeredRelease=release
 $('updateNotice').hidden=false
 $('applyRelease').onclick=()=>{
  if(pendingWrites||saveError||recording)return toast('Hãy lưu thay đổi và đợi xuất video xong trước khi cập nhật.')
  if(confirm('Tải lại để cập nhật? Nội dung chưa gửi và tệp đang chỉnh sửa sẽ đóng.'))location.reload()
 }
}
async function checkModel(){
 try{const state=await api('ready');ready=state.ready;checkRelease(state.release)}catch{ready=false}
 $('model').classList.toggle('online',ready)
 $('model').innerHTML='<i class="dot"></i>'+(ready?'AI đã kết nối':'AI đang nghỉ')
}
async function init(){
 campus=await loadCampus()
 if(campus)return campus.start()

 cfg=await api('config')
 const state=await api('state')
 projects=state.projects;extra=state.extra;account=state.profile;rev=state.rev
 setupTeam();projectId=priority()[0]?.id||''
 office=createOffice(()=>commons);office.rebuild()
 const archive=new URLSearchParams(location.search).get('archive')==='1'
 if(archive){
  const homeLink=document.querySelector('.rail a')
  homeLink.href='/office'
  homeLink.textContent='Văn phòng 3D'
  homeLink.setAttribute('aria-label','Văn phòng 3D')
  document.title='SANG LAB OS · Hồ sơ cũ'
 }
 go(archive?1:0);checkModel();await refresh()
 setInterval(checkModel,30000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkModel()})
 async function poll(){
  try{
   if(!document.hidden&&page===4)await teamChat.refresh()
   if(!document.hidden&&(jobs.some(active)||page===2||page===4&&teamChat.live()))await refresh()
  }
  catch{toast('Đang chờ máy chủ…')}
  finally{
   const meeting=jobs.some(j=>active(j)&&j.discussion?.phase==='debate')
   const inChat=page===4&&(teamChat.live()||jobs.some(active))
   setTimeout(poll,inChat||meeting?2000:page===4||page===0&&jobs.some(active)?3500:8000)
  }
 }
 setTimeout(poll,3500)
 window.addEventListener('focus',async()=>{
   try{
    if(page===4)await teamChat.refresh()
    await refresh()
    if(!pendingWrites&&!saveError&&(await api('state')).rev!==rev) {
     $('syncError').hidden=false;$('syncText').textContent='Dự án đã được cập nhật ở thiết bị khác.'
    }
   }catch{}
 })
}
init().catch(e=>{
 if(document.querySelector('.signin'))return
 document.body.innerHTML='<main class="signin"><h1><img src="/sang-lab-os.svg" alt="SANG LAB OS" width="240" height="48" style="max-width:100%;height:auto"></h1><p>Chưa tải được văn phòng. Hãy thử tải lại hoặc đăng nhập bằng tài khoản đã tạo trang.</p><button class="primary" onclick="location.reload()">Tải lại</button> <a target="_top" href="/signin-with-chatgpt?return_to=/">Đăng nhập</a></main>'
})
