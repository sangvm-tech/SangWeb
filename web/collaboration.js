'use strict'
const $=s=>document.querySelector(s)
const esc=x=>String(x??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const names={agency:'Agency',tiny:'TinyPop'}
const ranks=['Không truy cập','Nhận việc','Giao và nhận việc']
const states={assigned:'Mới giao',doing:'Đang làm',changes:'Cần sửa',review:'Chờ duyệt',done:'Hoàn tất',cancelled:'Đã hủy'}
const verbs={assign:'Đã giao việc',start:'Đã nhận việc',submit:'Đã gửi kết quả',approve:'Đã duyệt',revise:'Yêu cầu sửa',transfer:'Đã chuyển người nhận',comment:'Trao đổi',cancel:'Đã hủy việc'}
const fmt=d=>d?d.split('-').reverse().join('/'):'Không hẹn ngày'
const time=t=>new Date(t).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',year:'numeric'})
const staff=!!document.getElementById('staffLogin')
const signout=staff?'<button class="ghost" data-cmd="logout" type="button">Đăng xuất</button>':'<a class="ghost" target="_top" href="/signout-with-chatgpt?return_to=/team">Đăng xuất</a>'
const link=location.origin+'/staff'
const query=new URLSearchParams(location.search)
let scope=!staff&&Object.hasOwn(names,query.get('scope'))?query.get('scope'):''
let data, projects=[], sources=[], accountView=query.get('view')==='members', search='', filter='open', requestNumber=0, initial=true, busy=false, timer
const dialog=$('dialog')
const board=$('#board')
const btn=(text,cmd,style='')=>'<button type="button" data-cmd="'+esc(cmd)+'" class="'+style+'">'+esc(text)+'</button>'
const tag=(x,cls='')=>'<span class="pill '+cls+'">'+esc(x)+'</span>'
const options=(arr,val)=>arr.map(([v,label])=>'<option value="'+esc(v)+'" '+(String(v)===String(val)?'selected':'')+'>'+esc(label)+'</option>').join('')
const field=(name,label,inner)=>'<label>'+esc(label)+'<select name="'+name+'">'+inner+'</select></label>'
const textInput=(name,label,max,value='',type='text')=>'<label>'+esc(label)+'<input type="'+type+'" name="'+name+'" maxlength="'+max+'" value="'+esc(value)+'" required></label>'
const submit=text=>'<button class="primary" type="submit">'+esc(text)+'</button>'
const copyButton=()=>btn('Sao chép liên kết','copy')
function toast(msg){
 $('#feedback').textContent=msg
 $('#feedback').hidden=false
 clearTimeout(timer)
 timer=setTimeout(()=>$('#feedback').hidden=true,4500)
}
function showLogin(message=''){
 ++requestNumber
 data=null;scope='';search='';current=null;filter='open'
 if(dialog.open)dialog.close()
 $('#formArea').innerHTML=''
 $('#caption').textContent=''
 $('#feedback').hidden=true
 board.innerHTML=''
 $('#user').innerHTML=''
 $('#scopes').innerHTML=''
 $('main').hidden=true
 document.body.classList.toggle('tiny',false)
 $('#staffEntry').hidden=false
 $('#staffLogin').reset()
 $('#loginIssue').textContent=message
 togglePassword($('#revealLogin'),[$('#accessPass')],false)
}
function togglePassword(button,inputs,show){
 inputs.forEach(el=>el.type=show?'text':'password')
 button.setAttribute('aria-pressed',String(show))
 button.textContent=show?'Ẩn':'Hiện'
}
function blocked(msg){
 if(staff)return showLogin(msg)
 data=null
 if(dialog.open)dialog.close()
 $('#scopes').innerHTML=''
 $('#user').innerHTML=signout
 board.innerHTML='<section class="box intro"><h1>Truy cập bảng giao việc</h1><p>'+esc(msg)+'</p><p>Kiểm tra email đăng nhập ChatGPT và quyền do chủ tài khoản cấp.</p>'+btn('Kiểm tra lại','refresh')+'</section>'
}
async function api(path,body){
 const url=new URL((staff?'/staff-api/':'/team-api/')+path,location.origin)
 if(scope)url.searchParams.set('scope',scope)
 const res=await fetch(url,{method:body?'POST':'GET',cache:'no-store',
  headers:{'X-Sang':'1','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 if(staff && res.status===401 && path!=='login'){
  showLogin(data?'Phiên đăng nhập đã kết thúc. Vui lòng đăng nhập lại.':'')
  if(path!=='state')throw Error('Vui lòng đăng nhập lại.')
  return null
 }
 if(!staff && (res.status===401||res.redirected)){
  location.replace('/signin-with-chatgpt?return_to=/team')
  throw Error('Cần đăng nhập lại.')
 }
 const value=await res.json()
 if(!res.ok){
  if(res.status===403 && (path==='state'||path==='change'||path==='assign'))blocked(value.error)
  throw Error(value.error||'Không thể cập nhật.')
 }
 return value
}
function openForm(title,html,save){
 $('#caption').textContent=title
 $('#issue').textContent=''
 $('#formArea').innerHTML=save?'<form method="post">'+html+'</form>':html
 if(save)$('#formArea form').onsubmit=e=>{
  e.preventDefault()
  const values=Object.fromEntries(new FormData(e.currentTarget))
  perform(()=>save(values))
 }
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
async function perform(fn){
 if(busy)return
 busy=true
 $('#issue').textContent=''
 const buttons=[...document.querySelectorAll('dialog button')]
 buttons.forEach(b=>b.disabled=true)
 try{await fn()}
 catch(err){
  if(dialog.open)$('#issue').textContent=err.message
  else toast(err.message)
 }finally{busy=false;buttons.forEach(b=>b.disabled=false)}
}
function render(){
 if(staff){
  $('#staffEntry').hidden=true
  $('main').hidden=false
  $('#staffLogin').reset()
 }
 const me=data.self
 document.body.classList.toggle('tiny',scope==='tiny')
 $('#user').innerHTML='<b>'+esc(me.name)+'</b>'+(!data.pending?'<a class="ghost" href="/office">Văn phòng 3D</a><a class="ghost" href="/engineering">'+(me.owner?'Kỹ thuật':'Yêu cầu kỹ thuật')+'</a>':'')+(!data.pending?'<a class="ghost installLink" href="/app">Cài app</a>':'')+(me.owner?'<a class="ghost" href="'+(scope==='tiny'?'/hub?view=dashboard':'/hub')+'">Quản lý</a>':'')+signout
 if(data.pending){
  $('#scopes').innerHTML=''
  board.innerHTML='<section class="box intro"><h1>Chào '+esc(me.name)+'</h1><p>'+esc(data.email)+'</p>'+
   Object.keys(names).filter(k=>me[k]).map(k=>'<p>'+names[k]+' · '+ranks[me[k]]+'</p>').join('')+
   '<p>Chấp nhận để liên kết tài khoản này với danh sách công việc của bạn tại SANG LAB OS.</p>'+
   btn('Nhận lời mời','accept','primary')+'</section>'
  return
 }
 $('#scopes').innerHTML='<div class="switch">'+Object.keys(names).filter(k=>me[k]).map(k=>
  btn(names[k],'scope/'+k,k===scope?'active':'ghost')).join('')+'</div>'
 const count=data.accounts.length, canSend=me[scope]===2
 board.innerHTML='<div class="row"><div><h1>'+(accountView?'Thành viên':'Bảng giao việc')+'</h1><small>'+
   esc(accountView?'Tài khoản dùng chung cho Agency và TinyPop':names[scope]+' · '+(me.owner?'Quản trị viên':ranks[me[scope]]))+'</small></div>'+
   '<div class="bar">'+menuEntry()+btn('Tải lại','refresh','ghost')+
   (me.owner?btn(accountView?'Công việc':'Thành viên · '+count,'members'):'')+
   (accountView?btn('Tạo tài khoản','new','primary'):canSend?btn('Giao việc','assign','primary'):'')+'</div></div>'+
   (accountView?accountList():workspace())
 if(!accountView){
  $('#find').oninput=e=>{search=e.target.value;cards()}
  cards()
 }
}
function accountList(){
 return '<section class="box"><h2>Đăng nhập nhân viên</h2><p>Gửi liên kết này cùng tên đăng nhập cho nhân viên. Chia sẻ mật khẩu qua kênh riêng. Nhân viên có thể vào trực tiếp mà không cần ChatGPT.</p>'+
  '<div class="invite"><input aria-label="Liên kết nhận việc" readonly value="'+esc(link)+'">'+copyButton()+'</div></section>'+
  '<section class="box"><h2>Quyền truy cập</h2><div class="identity"><span class="avatar">S</span><div class="personInfo"><b>Chủ văn phòng</b><small>Chủ sở hữu · Được bảo vệ</small></div></div>'+
  (data.accounts.map(a=>'<div class="identity"><span class="avatar">'+esc(a.name[0])+'</span>'+
    '<div class="personInfo"><b>'+esc(a.name)+'</b><small>'+esc(a.username||a.email)+(a.admin?' · Quản trị viên':'')+'</small></div>'+
    Object.keys(names).map(k=>'<div class="roles"><small>'+names[k]+'</small>'+ranks[a[k]]+'<small>'+menuCount(a,k)+'</small></div>').join('')+
    tag(!a.enabled?'Đã khóa':a.joined?'Đã đăng nhập':a.username?'Chưa đăng nhập':'Chờ nhận lời',a.enabled&&a.joined?'ok':'warn')+
    (a.id===data.self.id?tag('Bạn'):btn('Sửa tài khoản','edit/'+a.id,'small'))+'</div>').join('')||'<p>Chưa có thành viên. Tạo tài khoản đầu tiên để giao việc.</p>')+'</section>'
}
function workspace(){
 const list=data.tasks, mine=list.filter(x=>x.mine).length, assigned=list.filter(x=>x.manage).length
 return (data.self.owner&&!data.targets.length?'<div class="hint">Chưa có người nhận việc ở '+names[scope]+'. '+
   btn(data.accounts.length?'Cấp quyền cho thành viên':'Tạo tài khoản đầu tiên',data.accounts.length?'members':'new','small')+'</div>':'')+
   '<div class="tools"><div class="bar">'+[['open','Đang mở'],['mine','Tôi nhận · '+mine],['out','Đã giao · '+assigned],['closed','Đã đóng'],['all','Tất cả']].filter(([k])=>k!=='out'||data.self[scope]===2).map(([k,t])=>btn(t,'filter/'+k,filter===k?'active':'ghost')).join('')+'</div>'+
   '<input type="search" id="find" aria-label="Tìm công việc" placeholder="Tên việc hoặc thành viên" value="'+esc(search)+'"></div><div class="columns" id="cards"></div>'
}
function cards(){
 const complete=t=>['done','cancelled'].includes(t.status)
 const list=data.tasks.filter(t=>({open:!complete(t),mine:t.mine,out:t.manage,closed:complete(t),all:true})[filter]&&
  [t.title,t.receiver,t.sender].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
 const parts=[['Cần làm',['assigned','changes']],['Đang làm',['doing']],['Chờ duyệt',['review']],['Đã đóng',['done','cancelled']]]
 const today=new Date(Date.now()+7*3600000).toISOString().slice(0,10)
 $('#cards').innerHTML=parts.filter(([,states])=>filter==='closed'?states.includes('done'):!states.includes('done')||list.some(complete)).map(([name,statuses])=>{
  const tasks=list.filter(t=>statuses.includes(t.status))
  return '<section class="lane"><div class="row"><h2>'+name+'</h2>'+tag(tasks.length)+'</div>'+
   (tasks.map(t=>'<button class="item" data-cmd="work/'+t.id+'"><div class="row">'+tag(states[t.status],t.status==='done'?'ok':t.status==='changes'?'warn':'')+
    (t.priority==='urgent'?tag('Gấp','warn'):'')+'</div><strong>'+esc(t.title)+'</strong><small>'+esc(t.sender)+' giao cho</small><div class="row"><b>'+esc(t.receiver)+'</b>'+
    '<time class="'+(t.due&&t.due<today&&!complete(t)?'over':'')+'">'+esc(fmt(t.due))+'</time></div></button>').join('')||'<div class="empty">Chưa có việc</div>')+'</section>'
 }).join('')
}
async function load(){
 const n=++requestNumber
 let next
 try{next=await api('state')}catch(e){
  if(!staff && scope && !data && n===requestNumber){scope='';next=await api('state')}
  else throw e
 }
 if(n!==requestNumber||!next)return
 data=next
 scope=data.scope||''
 if(!data.self.owner)accountView=false
 render()
 if(initial&&!data.pending){
  initial=false
  if(data.self.owner && query.get('project'))await assignment(query.get('project'),query.get('source'))
 }
}
function menuCount(a,k){
 if(!a[k]||!a.enabled)return 'Đang tắt'
 if(a.admin)return 'Toàn quyền'
 const n=Object.values(a.menus?.[k]||{}).reduce((n,g)=>n+(g.on?g.items.length:0),0)
 return n?n+' mục được xem':'Chưa mở mục nào'
}
function menuEntry(){
 if(data.self.owner)return ''
 const first=data.catalog?.[scope]?.[0]?.items[0]
 return first?'<a class="primary" href="/hub?tiny='+(scope==='tiny'?1:0)+'&amp;view='+encodeURIComponent(first.id)+'">Mở '+names[scope]+' ↗</a>':''
}
function menuEditor(a){
 if(!data.catalog)return ''
 const tabs=Object.keys(names).map(k=>'<button type="button" data-tab="'+k+'">'+names[k]+' <small></small></button>').join('')
 const panels=Object.entries(data.catalog).map(([k,groups])=>{
  const sections=groups.map(g=>{
   const saved=a?.menus?.[k]?.[g.id]
   const items=g.items.map(x=>'<label><span>'+esc(x.name)+'</span><input type="checkbox" role="switch" data-leaf="'+x.id+'" '+(saved?.items.includes(x.id)?'checked':'')+'></label>').join('')
   return '<div class="grantGroup" data-group="'+g.id+'"><div class="grantHead">'+
    '<button type="button" aria-expanded="false" aria-controls="gr-'+k+'-'+g.id+'"><span>'+esc(g.name)+'</span><small></small></button>'+
    '<label><input type="checkbox" role="switch" aria-label="Bật nhóm '+esc(g.name)+'" data-master '+(saved?.on?'checked':'')+'></label></div>'+
    '<div class="grantItems" id="gr-'+k+'-'+g.id+'" hidden><div class="grantTools"><button class="small ghost" type="button" data-all="1">Chọn tất cả</button>'+
    '<button type="button" class="small ghost" data-all="0">Bỏ chọn</button></div><div class="grantGrid">'+items+'</div></div></div>'
  }).join('')
  return '<section data-panel="'+k+'" hidden><p class="hint" hidden>Chọn “Nhận việc” hoặc “Giao và nhận việc” cho '+names[k]+' ở trên để mở quyền xem. Các lựa chọn cũ vẫn được giữ.</p><div class="grantList">'+sections+'</div></section>'
 }).join('')
 return '<section id="grants"><h3>Quyền xem danh mục</h3><p>Bấm tên nhóm để chọn từng mục. Bật nhóm lần đầu sẽ mở tất cả mục con, kể cả dữ liệu nhạy cảm. Tắt nhóm vẫn giữ các mục đã chọn.</p>'+
  '<div class="switch" aria-label="Phân quyền theo không gian">'+tabs+'</div>'+panels+
  '<p>Quyền xem không cho sửa hoặc duyệt dữ liệu. Mọi nhân viên vẫn vào được văn phòng 3D.</p></section>'
}
function readMenus(){
 const menus={}
 for(const panel of document.querySelectorAll('#grants [data-panel]')){
  const grants=menus[panel.dataset.panel]={}
  for(const group of panel.querySelectorAll('[data-group]')){
   grants[group.dataset.group]={on:group.querySelector('[data-master]').checked,
     items:[...group.querySelectorAll('[data-leaf]:checked')].map(el=>el.dataset.leaf)}
  }
 }
 return menus
}
function bindMenus(a){
 if(!data.catalog)return
 const root=$('#grants')
 let tab=a&&!a[scope]?(a.agency?'agency':'tiny'):scope
 const level=k=>$('#formArea [name='+k+']')
 function refresh(){
  for(const panel of root.querySelectorAll('[data-panel]')){
   const k=panel.dataset.panel, off=level(k).value==='0'
   panel.hidden=k!==tab
   panel.querySelector('p').hidden=!off
   panel.querySelector('.grantList').hidden=off
   let total=0
   for(const group of panel.querySelectorAll('[data-group]')){
    const n=group.querySelectorAll('[data-leaf]:checked').length
    const on=group.querySelector('[data-master]').checked
    group.classList.toggle('granted',on)
    group.querySelector('small').textContent=on?n+'/'+group.querySelectorAll('[data-leaf]').length+' mục':n?'Tắt · đã chọn '+n:'Tắt'
    if(on)total+=n
   }
   const button=root.querySelector('[data-tab='+k+']')
   button.classList.toggle('active',k===tab)
   button.setAttribute('aria-pressed',k===tab)
   button.querySelector('small').textContent=off?'Tắt':total
  }
 }
 for(const k in names)level(k).onchange=()=>{tab=k;refresh()}
 root.onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  const group=button.closest('[data-group]')
  if(button.dataset.tab)tab=button.dataset.tab
  else if(button.dataset.all!==undefined){
   for(const item of group.querySelectorAll('input'))item.checked=button.dataset.all==='1'
  }else{
   const items=group.querySelector('.grantItems')
   items.hidden=!items.hidden
   button.setAttribute('aria-expanded',!items.hidden)
  }
  refresh()
 }
 root.onchange=e=>{
  const group=e.target.closest('[data-group]')
  const master=group.querySelector('[data-master]')
  const chosen=group.querySelector('[data-leaf]:checked')
  if(e.target===master){
   if(master.checked&&!chosen)for(const item of group.querySelectorAll('[data-leaf]'))item.checked=true
  }else if(e.target.checked||!chosen)master.checked=e.target.checked
  refresh()
 }
 refresh()
}
function account(a){
 const permissions=Object.keys(names).map(k=>field(k,names[k],options(ranks.map((r,i)=>[i,r]),a?a[k]:+(k===scope)))).join('')
 const legacy=a&&!a.username
 const loginName='<label class="loginName">Tên đăng nhập<input name="username" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="40" minlength="3" value="'+esc(a?.username)+'" '+(legacy?'':'required')+'><small>3–40 ký tự, gồm chữ không dấu, số hoặc . _ -</small></label>'
 const secret='<label>'+(a?.username?'Mật khẩu mới':'Mật khẩu')+'<input name="password" type="password" autocomplete="new-password" maxlength="128" minlength="12" placeholder="Từ 12 ký tự" '+(a?'':'required')+'></label>'+
  '<label>Nhập lại mật khẩu<input name="repeat" type="password" autocomplete="new-password" maxlength="128" '+(a?'':'required')+'></label>'+
  '<div class="secretActions">'+btn('Hiện','reveal','small')+btn('Tạo ngẫu nhiên','generate','small')+btn('Chép mật khẩu','copyPass','small')+'</div>'
 const credentials=legacy?'<p>'+esc(a.email)+'</p><details><summary>Chuyển sang đăng nhập bằng mật khẩu</summary><p>Sau khi lưu, nhân viên dùng tên đăng nhập mới thay cho email ChatGPT. Các việc đã giao vẫn được giữ.</p>'+loginName+secret+'</details>':
  loginName+(a?'<details><summary>Đặt lại mật khẩu</summary><p>Để trống nếu muốn giữ mật khẩu cũ.</p>'+secret+'</details>':secret)
 openForm(a?'Sửa tài khoản':'Tạo tài khoản',textInput('name','Họ và tên',64,a?.name)+credentials+
  field('admin','Quyền tài khoản',options([[0,'Nhân viên'],[1,'Quản trị viên · Toàn quyền']],a?.admin||0))+
  '<div id="memberRoles"><div class="two">'+permissions+'</div>'+menuEditor(a)+'</div>'+
  '<p id="adminInfo" class="hint" hidden>Quản trị viên có toàn quyền ở cả hai bên, gồm dữ liệu, cài đặt và cấp tài khoản. Không thể xóa, khóa hoặc hạ quyền chủ sở hữu.</p>'+
  (a?field('enabled','Trạng thái',options([[1,'Cho phép truy cập'],[0,'Khóa cả hai bên']],a.enabled)):'')+
  '<p class="hint">'+(a?'Lưu thay đổi sẽ kết thúc các phiên đăng nhập bằng mật khẩu. ':'Mật khẩu không xem lại được sau khi lưu. ')+
    'Trên bảng giao việc, nhân viên chỉ thấy việc mình giao hoặc nhận.</p>'+
  submit(a?'Lưu thay đổi':'Tạo tài khoản'),async values=>{
   if(values.password!==values.repeat)throw Error('Hai mật khẩu chưa khớp.')
   delete values.repeat
   if(legacy&&!values.username&&!values.password){delete values.username;delete values.password}
   else if(legacy&&(!values.username||!values.password))throw Error('Nhập cả tên đăng nhập và mật khẩu để chuyển tài khoản.')
   if(+values.admin&&!a?.admin&&!confirm('Cấp toàn quyền quản trị cho '+values.name+' trên cả Agency và TinyPop?'))return
   if(!+values.admin&&data.catalog)values.menus=readMenus()
   await api('account',{...values,admin:+values.admin,agency:+values.agency,tiny:+values.tiny,...(a?{id:a.id,revision:a.revision,enabled:values.enabled==='1'}:{})})
   accountView=true;dialog.close();await load()
   toast(a?'Đã cập nhật tài khoản.':'Đã tạo tài khoản. Sao chép liên kết để gửi cho thành viên.')
  })
 const role=$('#formArea [name=admin]')
 role.onchange=()=>{ $('#memberRoles').hidden=role.value==='1'; $('#adminInfo').hidden=role.value!=='1' }
 role.onchange()
 bindMenus(a)
}
async function passwordAction(cmd){
 const inputs=[$('#formArea [name=password]'),$('#formArea [name=repeat]')]
 const reveal=$('#formArea [data-cmd=reveal]')
 if(cmd==='reveal')return togglePassword(reveal,inputs,inputs[0].type==='password')
 if(cmd==='generate'){
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789-_.@#$!+'
  const value=Array.from(crypto.getRandomValues(new Uint8Array(18)),v=>alphabet[v%alphabet.length]).join('')
  inputs.forEach(el=>el.value=value)
  togglePassword(reveal,inputs,true)
  return
 }
 if(!inputs[0].value)throw Error('Hãy nhập hoặc tạo mật khẩu trước.')
 try{await navigator.clipboard.writeText(inputs[0].value);$('#issue').textContent='Đã chép mật khẩu.'}
 catch{togglePassword(reveal,inputs,true);inputs[0].select();throw Error('Hãy sao chép phần mật khẩu đã chọn.')}
}
function targetOptions(exclude=[]){
 return options([['','Chọn thành viên'],...data.targets.filter(a=>!exclude.includes(a.id)).map(a=>[a.id,a.name])],'')
}
async function assignment(p='',t=''){
 if(!data.targets.length){
  openForm('Chưa có người nhận','<p>Chưa có thành viên được cấp quyền nhận việc ở '+names[scope]+'.</p>'+
   (data.self.owner?btn('Quản lý tài khoản','accounts','primary'):'<p>Liên hệ CEO để thêm người nhận.</p>'))
  return
 }
 projects=[];sources=[]
 if(data.self.owner){
  try{
   const r=await fetch('/v1/state',{headers:{'X-Demo':'0'},cache:'no-store'})
   if(r.ok){
    const s=await r.json()
    projects=s.projects.filter(z=>!!z.tiny===(scope==='tiny'))
    sources=s.tasks
   }
  }catch{}
 }
 const project=projects.find(z=>z.id===p),task=project&&sources.find(z=>z.id===t&&z.project===project.id)
 const key=crypto.randomUUID().replaceAll('-','')
 openForm('Giao việc · '+names[scope],
  field('assignee','Người nhận',targetOptions())+
  (projects.length?field('project','Dự án liên quan · chỉ CEO xem',options([['','Việc độc lập'],...projects.map(x=>[x.id,x.title])],project?.id)):'')+
  textInput('title','Tên công việc',160,(task?.title||project?.title||'').slice(0,160))+
  '<label>Yêu cầu và kết quả cần bàn giao<textarea name="brief" maxlength="5000" required rows="5"></textarea></label>'+
  '<div class="two"><label>Hạn hoàn thành<input name="due" type="date" value="'+esc(task?.deadline||project?.deadline||'')+'"></label>'+
  field('priority','Ưu tiên',options([['normal','Bình thường'],['urgent','Gấp']],'normal'))+'</div>'+
  '<p class="hint">Người nhận sẽ thấy tên việc và yêu cầu bạn nhập. Tài liệu dự án và các bước AI vẫn riêng tư.</p>'+submit('Giao việc'),
  async values=>{
   await api('assign',{...values,id:key,source:task&&values.project===task.project?task.id:''})
   dialog.close();filter='open';search='';await load();toast('Đã giao việc.')
  })
}
function story(text){
 return String(text||'').split(/(https:\/\/[^\s<>"]+)/gi).map((s,i)=>{
  if(i%2)try{
   const u=new URL(s)
   if(u.protocol==='https:'&&!u.username&&!u.password)return '<a target="_blank" rel="noopener noreferrer" href="'+esc(u.href)+'">'+esc(s)+'</a>'
  }catch{}
  return esc(s)
 }).join('')
}
let current
async function work(id){
 const {task:t,events}=await api('detail?id='+encodeURIComponent(id))
 current=t
 const closed=['done','cancelled'].includes(t.status)
 const buttons=[
  t.mine&&t.status==='assigned'?btn('Nhận việc','do/start','primary'):'',
  t.mine&&['assigned','doing','changes'].includes(t.status)?btn('Gửi kết quả','do/submit','primary'):'',
  t.manage&&t.status==='review'?btn('Duyệt hoàn tất','do/approve','primary')+btn('Yêu cầu sửa','do/revise'):'',
  t.manage&&data.targets.some(a=>a.id!==t.assignee&&a.id!==t.author)?btn('Đổi người nhận','transfer'):'',
  t.manage?btn('Hủy việc','do/cancel','danger'):''
 ].join('')
 openForm(t.title,'<div class="bar">'+tag(states[t.status])+tag(fmt(t.due))+(t.priority==='urgent'?tag('Gấp','warn'):'')+'</div>'+
  '<p>'+esc(t.sender)+' giao cho <b>'+esc(t.receiver)+'</b></p><div class="note story">'+story(t.brief)+'</div>'+
  (t.project?'<a class="small" href="/hub?view=tasks&amp;project='+encodeURIComponent(t.project)+'&amp;tiny='+(scope==='tiny'?1:0)+'">Công việc AI của dự án</a>':'')+
  '<h3>Trao đổi và bàn giao</h3>'+events.map(e=>'<div class="note"><div class="row"><b>'+esc(e.name)+'</b><small>'+time(e.created)+'</small></div><small>'+verbs[e.verb]+'</small><div class="story">'+story(e.note)+'</div></div>').join('')+
  (closed?'':'<label>Nội dung hoặc liên kết HTTPS<textarea id="note" rows="3" maxlength="5000"></textarea></label><div class="bar">'+buttons+btn('Bình luận','do/comment')+'</div>')+
  btn('Tải lại chi tiết','work/'+t.id,'ghost small'))
}
async function change(verb,assignee){
 const note=$('#note')?.value.trim()||''
 if(['cancel','approve'].includes(verb)&&!confirm(verb==='cancel'?'Hủy công việc này?':'Duyệt kết quả và đóng công việc?'))return
 await api('change',{verb,note,assignee,id:current.id,revision:current.revision})
 dialog.close()
 await load()
 if(['comment','start','revise','submit'].includes(verb))await work(current.id)
 else toast(verbs[verb])
}
async function handle(command){
 const [cmd,k]=command.split('/')
 switch(cmd){
  case 'logout':
   await api('logout',{})
   showLogin()
   history.replaceState(null,'','/staff')
   return
  case 'accept':await api('accept',{id:data.self.id});return load()
  case 'generate':case 'reveal':case 'copyPass':return passwordAction(cmd)
  case 'new':return account()
  case 'edit':return account(data.accounts.find(a=>a.id===k))
  case 'copy':
   try{await navigator.clipboard.writeText(link);toast('Đã sao chép liên kết nhận việc.')}
   catch{$('.invite input').select();toast('Hãy sao chép liên kết đã chọn.')}
   return
  case 'accounts':dialog.close();accountView=true;return render()
  case 'members':accountView=!accountView;return render()
  case 'assign':return assignment()
  case 'refresh':return load()
  case 'work':return work(k)
  case 'do':return change(k)
  case 'transfer':return openForm('Đổi người nhận',field('assignee','Thành viên mới',targetOptions([current.assignee,current.author]))+
    '<p class="hint">Người mới xem yêu cầu gốc và trao đổi từ lần chuyển này. Người cũ sẽ mất quyền xem việc.</p>'+submit('Chuyển việc'),v=>change('transfer',v.assignee))
  case 'filter':filter=k;return render()
  case 'scope':
   if(k===scope)return
   {
    const prior=scope
    scope=k;filter='open';search='';accountView=false
    try{await load()}catch(error){scope=prior;throw error}
    history.replaceState(null,'',(staff?'/staff':'/team')+'?scope='+scope)
    return
   }
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-cmd]')
 if(b)perform(()=>handle(b.dataset.cmd))
})
$('#dismiss').onclick=()=>dialog.close()
dialog.addEventListener('close',()=>{if(!dialog.open)$('#formArea').innerHTML=''})
if(staff){
 const form=$('#staffLogin'), toggle=$('#revealLogin'), input=$('#accessPass')
 const entry=location.pathname
 if(entry==='/team'||entry==='/team.html')$('#managerLink').href='/signin-with-chatgpt?return_to='+encodeURIComponent('/team'+location.search)
 toggle.onclick=()=>togglePassword(toggle,[input],input.type==='password')
 form.onsubmit=async e=>{
  e.preventDefault()
  if(busy)return
  const button=form.querySelector('button[type="submit"]')
  button.disabled=true
  busy=true
  try{
   $('#loginIssue').textContent=''
   await api('login',Object.fromEntries(new FormData(form)))
   form.reset();scope=''
   history.replaceState(null,'','/staff')
   await load()
   if(!data)$('#loginIssue').textContent='Không thể duy trì đăng nhập. Vui lòng cho phép cookie trên trang này.'
  }catch(err){
   $('#loginIssue').textContent=err.message
   input.value=''
   input.focus()
  }finally{busy=false;button.disabled=false}
 }
}
window.addEventListener('pagehide',()=>{document.body.style.visibility='hidden'})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
setInterval(()=>{if(!busy&&!document.hidden&&!dialog.open&&!accountView&&!$('#find')?.value&&data&&!data.pending&&document.activeElement!==$('#find'))perform(load)},25000)
perform(load)
