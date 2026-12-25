'use strict'
const $=s=>document.querySelector(s)
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const q=new URLSearchParams(location.search)
const view=q.get('view')||'dashboard'
const when=n=>n?new Date(n).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh',dateStyle:'short',timeStyle:'short'}):'Chưa có dữ liệu'
const vnd=n=>n==null?'Chưa có dữ liệu':Number(n).toLocaleString('vi-VN')+' ₫'
const groups=[
 ['Điều hành','dashboard:Tổng quan','floor:Văn phòng 3D','request:Trợ lý CTO','people:Đội kỹ thuật'],
 ['Phát triển','product:Sản phẩm','projects:Dự án','features:Tính năng','bugs:Báo lỗi','tasks:Bảng việc','sprints:Sprint','roadmap:Lộ trình'],
 ['Mã nguồn','repos:Kho mã nguồn','code:Không gian code','review:Review mã','preview:Xem trước UI/UX','tests:Kiểm thử','lab:Phòng AI','automation:Tự động hóa'],
 ['Vận hành','api:Kết nối API','database:Cơ sở dữ liệu','system:Hệ thống','server:Máy chủ','perf:Hiệu suất','security:Phân quyền','backup:Sao lưu'],
 ['Phát hành','release:Quản lý phiên bản','changes:Nhật ký','docs:Tài liệu kỹ thuật','improve:Cải tiến','approve:Chờ duyệt','reports:Báo cáo','settings:Cài đặt']
]
const labels=Object.fromEntries(groups.flatMap(g=>g.slice(1).map(k=>k.split(':'))))
const states={inbox:'Chờ tiếp nhận',queued:'Trong hàng đợi',analyzing:'Đang phân tích',planning:'Lập kế hoạch',reading:'Đọc mã',coding:'Đang lập trình',testing:'Đang kiểm thử',review:'Đang review',failed:'Cần sửa',conflict:'Xung đột',blocked:'Bị chặn',waiting:'Chờ duyệt',approved:'Đã duyệt',released:'Đã phát hành',changes:'Có góp ý',declined:'Từ chối',closed:'Đã đóng',advisory:'Có phân tích',planned:'Đã lên kế hoạch',later:'Để sau'}
const types={feature:'Tính năng',bug:'Lỗi',analysis:'Phân tích',improvement:'Cải tiến'}
const active=r=>['analyzing','planning','reading','coding','testing','review'].includes(r.state)
const done=r=>['closed','released','declined'].includes(r.state)
const issue=r=>['failed','blocked','conflict'].includes(r.state)
const flag=(text,c='')=>'<span class="flag '+c+'">'+esc(text)+'</span>'
const status=r=>flag(states[r.state],issue(r)?'fail':['approved','released','closed'].includes(r.state)?'ok':r.state==='waiting'?'wait':'')
const href=(label,path,cls='')=>'<a class="'+cls+'" href="'+esc(path)+'">'+esc(label)+'</a>'
const go=(v,label=labels[v],cls='')=>href(label,'/engineering?view='+v,cls)
const box=(t,body)=>'<section class="box"><h2>'+esc(t)+'</h2>'+body+'</section>'
const rule=(k,v)=>'<div class="rule"><b>'+esc(k)+'</b><small>'+esc(v??'Chưa có dữ liệu')+'</small></div>'
const row=(x,y)=>'<div class="row">'+x+y+'</div>'
const split=(a,b)=>'<div class="split"><div class="stack">'+a+'</div><div class="stack">'+b+'</div></div>'
const wrap=(...arr)=>'<div class="wrap">'+arr.join('')+'</div>'
const bar=(...arr)=>'<div class="bar">'+arr.join('')+'</div>'
const field=(name,label,type='text',value='',req=false)=>'<label>'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+(req?'required':'')+'></label>'
const area=(name,label,required=false,placeholder='',value='')=>'<label>'+esc(label)+'<textarea maxlength="3000" name="'+name+'" placeholder="'+esc(placeholder)+'" '+(required?'required':'')+'>'+esc(value)+'</textarea></label>'
const select=(name,label,values,val='')=>'<label>'+esc(label)+'<select name="'+name+'">'+Object.entries(values).map(([k,v])=>'<option value="'+esc(k)+'" '+(String(val)===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>'
const action=(cmd,label,cls='')=>'<button type="button" class="'+cls+'" data-act="'+cmd+'">'+esc(label)+'</button>'
const submit=(t)=>'<button class="primary" type="submit">'+esc(t)+'</button>'
const fileInput='<label>Ảnh hoặc video tham khảo · tối đa 10 MB<input type="file" name="attachment" accept="image/png,image/webp,image/jpeg,video/mp4,video/webm"></label>'
const form=(name,body,label)=>'<form data-submit="'+name+'">'+body+submit(label)+'</form>'
const empty=(msg='Chưa có dữ liệu')=>'<p>'+esc(msg)+'</p>'
let S,R,records,roster,projects,manager,detail,notice,busy=false,mark=null,period='day'
const who=no=>roster?.people.find(x=>x.no===+no)
const list=(rows,blank='Chưa có yêu cầu trong mục này.')=>rows.length?rows.map(r=>'<a class="ticket" href="/engineering?id='+r.id+'"><span><b>'+esc(r.title)+'</b><small>'+esc([projects[r.project],r.priority,who(r.dev)?.name,when(r.updated)].filter(Boolean).join(' · '))+'</small></span>'+status(r)+'</a>').join(''):empty(blank)
function toast(t){$('#notice').hidden=false;$('#notice').textContent=t;clearTimeout(notice);notice=setTimeout(()=>$('#notice').hidden=true,6000)}
async function api(path,body){
 const res=await fetch('/eng-api/'+path,{cache:'no-store',method:body?'POST':'GET',headers:{'X-Sang':'1','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 if(res.status===401||res.status===403||res.redirected){location.replace('/staff');throw Error('Cần đăng nhập lại.')}
 const value=await res.json()
 if(!res.ok)throw Error(value.error||'Chưa thể lưu.')
 return value
}
const glyphs=['M3 4h7v7H3zM14 4h7v5h-7zM3 15h7v5H3zM14 13h7v7h-7z','M3 6h7l2 3h9v11H3z','M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16','M3 13h5l2-8 4 14 2-6h5','M4 12l5 5L20 6']
function nav(){
 $('#links').innerHTML=groups.map(([name,...keys],i)=>{
  const entries=keys.map(key=>key.split(':')[0]).filter(v=>manager||['dashboard','floor','request','tasks','bugs'].includes(v))
  return entries.length?'<small>'+name+'</small>'+entries.map(v=>'<a class="'+(view===v?'here':'')+'" href="'+(v==='floor'?'/office?floor=engineering':'/engineering?view='+v)+'"><svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+glyphs[i]+'"/></svg>'+labels[v]+'</a>').join(''):''
 }).join('')
 $('#crumb').textContent=q.has('id')?'Chi tiết yêu cầu':q.has('person')?'Hồ sơ kỹ thuật':labels[view]||'Trung tâm kỹ thuật'
 $('#brand').href=manager?'/hub':S.actor.local?'/staff':'/team'
 $('#back').href=S.actor.local?'/staff':'/team'
 if(!manager)$('#back').textContent='Bảng việc của tôi'
 $('#links .here')?.scrollIntoView({block:'nearest'})
}
const art='<svg class="art" viewBox="0 0 290 198" aria-hidden="true"><defs><linearGradient id="vio"><stop stop-color="#9375ff"/><stop offset="1" stop-color="#4c35be"/></linearGradient><linearGradient id="aqua"><stop stop-color="#47cee8"/><stop offset="1" stop-color="#51ddbf"/></linearGradient></defs><g transform="translate(24 4)"><path fill="#6349ea" opacity=".12" d="M8 136 135 74 242 125 116 191Z"/><path fill="url(#vio)" d="M7 107 137 51 236 96V119L108 184 7 132Z"/><path fill="#ae9cff" d="M7 107 137 45 236 96 108 159Z"/><path fill="url(#aqua)" d="M26 97 137 42 216 82V98L107 153 26 113Z"/><path fill="#cffaff" d="M26 97 136 42 216 82 107 137Z"/><g transform="matrix(1 -.45 0 1 79 69)"><rect width="120" height="91" rx="10" fill="url(#vio)" stroke="white" stroke-width="3"/><path stroke="#ad9fff" stroke-width="2" d="M0 22H120"/><path d="M47 41 30 55 47 68M77 41 94 55 77 68M67 35 56 76" stroke="white" fill="none" stroke-linejoin="round" stroke-width="5"/><g fill="#b4fff4"><circle cx="13" cy="12" r="3"/><circle cx="23" cy="12" r="3"/><circle cx="33" cy="12" r="3"/></g></g></g></svg>'
function tiles(rows){return '<div class="tiles">'+rows.map(([key,val,v,sub])=>'<a class="box tile" href="/engineering?view='+v+'">'+esc(key)+'<strong>'+esc(val)+'</strong><small>'+esc(sub||labels[v])+'</small></a>').join('')+'</div>'}
function health(){
 const h=S.health
 return rule('Web & API','Đã phản hồi')+rule('D1',h.db?'Đã kết nối':'Chưa kết nối')+rule('Worker Agency',h.relay?'Đã kết nối':'Thiếu tín hiệu')+rule('Worker kỹ thuật',h.engine?'Có tín hiệu':'Chưa kết nối')+rule('Lần cuối',when(h.last))+rule('Hàng đợi Agency',h.queue)+rule('TinyPop','Chưa có phép đo trực tiếp')+rule('Bản web',globalThis.SangRelease?.label||h.release)
}
function dashboard(){
 const bugs=R.filter(r=>r.kind==='bug'||r.bugId),features=R.filter(r=>r.kind==='feature'),wait=R.filter(r=>r.state==='waiting')
 const hero='<section class="box banner">'+art+'<div><div class="kicker">Sang Lab Engineering Center</div><h1>Trung tâm kỹ thuật</h1><p>'+(manager?'Giao yêu cầu cho CTO, theo dõi bản sửa và kiểm thử trước khi duyệt.':'Gửi yêu cầu cho đội kỹ thuật và theo dõi phản hồi của bạn.')+'</p>'+bar(go('request',manager?'Giao việc cho CTO':'Gửi yêu cầu','primary'),go('bugs','Báo lỗi'))+'</div></section>'
 if(!manager)return hero+box('Yêu cầu của tôi',list(R))
 const current=new Set(R.filter(active).map(r=>['analyzing'].includes(r.state)?(r.kind==='analysis'?r.dev:1):r.state==='planning'?8:r.state==='testing'?37:['reading','review'].includes(r.state)?5:r.dev))
 const pass=R.reduce((t,r)=>t+r.pass,0),fail=R.reduce((t,r)=>t+r.fail,0)
 return hero+tiles([['Dự án',Object.keys(projects).length,'projects'],['Đội kỹ thuật',roster.people.length,'people',current.size+' đang làm · '+(50-current.size)+' còn lại'],['Lỗi đang mở',bugs.filter(r=>!done(r)).length,'bugs',bugs.filter(r=>!done(r)&&['P0','P1'].includes(r.priority)).length+' nghiêm trọng'],['Chờ duyệt',wait.length,'approve']])+
 split(box('Yêu cầu gần đây',list(R.slice(0,6))+go('tasks','Tất cả công việc','small'))+
 box('Tiến độ',rule('Tính năng chưa đóng',features.filter(r=>!done(r)).length)+rule('Tính năng đã phát hành',features.filter(r=>r.state==='released').length)+rule('Lỗi đã sửa',bugs.filter(r=>r.state==='released').length)+rule('Kiểm thử đạt / lỗi',pass+fail?pass+' / '+fail+' · '+Math.round(pass*100/(pass+fail))+'%':null)+rule('Đã duyệt, chờ phát hành',R.filter(r=>r.state==='approved').length)),
 box('Tình trạng kết nối',health())+box('Chính sách',rule('Mức tự chủ',S.config.level+' · '+(S.config.paused?'Tạm dừng':'Đang bật'))+rule('Chi phí API đã ghi',cost(R))+rule('Chi phí máy chủ',null)+go('settings','Điều chỉnh','small')))
}
const cost=rows=>vnd(rows.some(x=>x.cost!=null)?rows.reduce((s,x)=>s+(x.cost||0),0):null)
function requestForm(kind='',dev='',brief=''){
 const departments=Object.fromEntries(S.departments.map(x=>[x,x]))
 const options=manager?{'':'CTO tự phân công',...Object.fromEntries(roster.people.map(a=>[a.no,a.name+' · '+a.title]))}:{}
 return box(kind==='bug'?'Báo lỗi':manager?'SANG LAB CTO Assistant':'Gửi yêu cầu kỹ thuật',form('create',
  area('brief','Bạn muốn đội kỹ thuật làm gì?',true,'Mô tả bằng tiếng Việt, ghi rõ màn hình và kết quả mong muốn.',brief)+
  (manager?action('example','Thử mẫu · Chuyển nút Đăng nhập nhân viên sang bên phải','example'):'')+
  wrap(select('project','Sản phẩm',{'':'Tự nhận diện',...projects}),select('kind','Loại yêu cầu',{'':'Tự phân loại',...types},kind),
   select('dept','Phòng yêu cầu',{'':'Chưa chọn',...departments}),select('priority','Mức ưu tiên',{P0:'P0 · Khẩn cấp',P1:'P1 · Cao',P2:'P2 · Vừa',P3:'P3 · Thấp'},'P2'))+
  (manager?wrap(select('link','Dự án Agency',{'':'Không liên kết',...Object.fromEntries(S.projects.map(x=>[x.id,x.title]))}),select('dev','Giao cho',options,dev)):'')+
  area('criteria','Tiêu chí nghiệm thu',false,'Kết quả nào giúp bạn xác nhận yêu cầu đã đạt?')+fileInput+
  '<details '+(kind==='bug'?'open':'')+'><summary>Thông tin kỹ thuật và kế hoạch</summary><div class="stack">'+
  wrap(field('module','Màn hình / module'),field('source','Nguồn phát hiện'),field('sprint','Sprint'),field('deadline','Hạn dự kiến','date'))+
  area('steps','Cách tái hiện')+area('actual','Kết quả thực tế')+area('log','Nhật ký đã ẩn thông tin riêng tư')+'</div></details>'+
  empty('Không nhập mật khẩu, mã truy cập hoặc dữ liệu khách hàng. Mọi bản sửa đều cần được duyệt trước khi phát hành.'),'Gửi yêu cầu'))
}
function team(){
 return box('10 nhóm · 50 vai trò',select('group','Lọc nhóm',{'':'Tất cả',...Object.fromEntries(roster.teams.map(x=>[x.id,x.name]))}))+
 roster.teams.map(t=>'<section class="box" data-group="'+t.id+'"><h2>'+esc(t.name)+'</h2><div class="tiles">'+roster.people.filter(a=>a.team===t.id).map(a=>{
  const jobs=R.filter(r=>r.dev===a.no&&!done(r))
  return '<a class="person box" href="/engineering?person='+a.no+'"><span class="portrait">'+esc(a.name.split(' ').map(s=>s[0]).join(''))+'</span><b>'+esc(a.name)+'</b><small>'+esc(a.title)+'</small>'+flag(jobs.length?jobs.length+' yêu cầu':'Chưa có yêu cầu')+'</a>'
 }).join('')+'</div></section>').join('')
}
function profile(a){
 const jobs=R.filter(r=>r.dev===a.no)
 return split(box(a.name,rule('Mã nhân viên',a.id)+rule('Chuyên môn',a.title)+rule('Cấp bậc',a.level)+rule('Quản lý',roster.people.find(p=>p.id===a.manager)?.name||a.manager)+rule('Tầng 7',roster.rooms[a.room])+rule('Công cụ',a.tools.join(' · '))+rule('Chi phí API',cost(jobs))+
 '<p>'+esc(a.skill)+'</p><details><summary>Chỉ dẫn vai trò</summary><p>'+esc(a.system)+'</p></details>'+href('Xem phòng 3D','/office?floor=engineering&area='+Math.floor(a.room/4)))+
 box('Lịch sử phân công',list(jobs)),requestForm('',a.no))
}
const media=f=>!f?'':f.mime?.startsWith('video/')?'<video controls src="/eng-api/file?id='+f.id+'"></video>':'<img src="/eng-api/file?id='+f.id+'" alt="Tài liệu yêu cầu">'
function preview(r){
 if(!manager||!r.artifact?.css||r.briefVersion!==S.health.release)return ''
 const frame=(name,end)=>'<div><h3>'+name+'</h3><div class="preview"><div class="frame"><iframe sandbox title="'+name+'" src="/eng-api/preview?id='+r.id+'&amp;after='+end+'"></iframe><canvas data-version="'+end+'" width="1440" height="700"></canvas></div></div></div>'
 return box('So sánh giao diện',wrap(select('size','Kích thước',{'fit':'Vừa khung','desktop':'Máy bàn · 1440','laptop':'Laptop · 1200','tablet':'Máy tính bảng · 768','mobile':'Điện thoại · 390'}),select('compare','Hiển thị',{'both':'Song song','before':'Bản hiện tại','after':'Bản đề xuất'}))+
  empty('Chạm hoặc kéo để đánh dấu vùng cần sửa. Đây là bản cách ly, không thể đăng nhập hay gửi giao dịch.')+
  '<div id="compare" class="wrap">'+frame('Hiện tại',0)+frame('Đề xuất',1)+'</div><small id="marked"></small>')
}
function result(t){
 if(!t)return empty('Chưa có bản sửa.')
 return rule('Nhánh làm việc',t.branch)+rule('Commit gốc',t.base)+rule('Commit cách ly',t.commit)+rule('File',t.file)+
 rule('Build',t.build?'Đã tạo HTML/CSS':'Chưa đạt')+rule('Chi phí API',vnd(t.cost))+rule('Token ghi nhận',t.tokens)+
 (t.checks||[]).map(c=>rule(c.name,c.ok?'Đạt':'Không đạt')).join('')+
 (t.review?rule('Review · '+who(t.review.by)?.name,t.review.text):'')+(t.diff?'<details open><summary>Thay đổi mã</summary><pre>'+esc(t.diff)+'</pre>'+action('download','Tải patch')+'</details>':'')
}
function single(r){
 const running=active(r)
 const buttons=done(r)||running?'':bar(
  r.state==='waiting'?action('approve','Duyệt bản sửa','primary'):'',
  ['inbox','later','planned','failed','blocked','conflict'].includes(r.state)?action('start','Bắt đầu xử lý','primary'):'',
  r.state==='advisory'?action('close','Đóng yêu cầu'):'',
  action('revise','Yêu cầu sửa tiếp'),action('plan','Lên kế hoạch'),action('later','Để sau'),action('decline','Từ chối','danger'))
 return row(go('tasks','Bảng công việc','ghost'),status(r))+
 box(r.title,'<p class="content">'+esc(r.brief)+'</p>'+rule('Hồ sơ',r.id)+(r.bugId?rule('Lỗi khi kiểm thử',r.bugId+' · lần '+r.attempt):'')+rule('Sản phẩm',projects[r.project])+rule('Phòng yêu cầu',r.dept||'Chưa chọn')+rule('Phụ trách',who(r.dev)?.name||'Đội kỹ thuật')+
  rule('Ưu tiên',r.priority)+rule('Thời hạn',r.deadline||'Chưa đặt')+rule('Cập nhật',when(r.updated))+
  (r.criteria?rule('Nghiệm thu',r.criteria):'')+(r.steps?rule('Tái hiện',r.steps):'')+(r.actual?rule('Thực tế',r.actual):'')+(r.log?'<pre>'+esc(r.log)+'</pre>':'')+
  (r.reason?'<p class="danger">'+esc(r.reason)+'</p>':manager&&r.state==='queued'&&!S.health.engine?empty('Chưa kết nối worker kỹ thuật. Yêu cầu đã lưu và đang chờ xử lý.'):'')+r.files.map(media).join(''))+
 split(box('Quá trình xử lý',r.tasks.map(t=>rule(t.title.split(' · ')[0],({COMPLETED:'Đã xong',WAITING_DEPENDENCY:'Chờ bước trước',CANCELLED:'Đã dừng'})[t.status]||states[r.state])).join(''))+
 (r.analysis?box('Đề xuất của AI · cần đối chiếu với kiểm thử','<p class="content">'+esc(r.analysis)+'</p>'):''),
 (manager?box('Bản sửa & kiểm thử',result(r.artifact)+(r.history||[]).map(h=>'<details><summary>'+esc(h.commit)+'</summary><pre>'+esc(h.diff)+'</pre></details>').join('')):''))+
 preview(r)+
 box('Góp ý',r.feedback.map(f=>rule(when(f.at)+(f.screen?' · '+f.screen+' · '+f.x+'%, '+f.y+'%':''),f.note)).join('')+
 (!done(r)&&!running?form('feedback',area('note','Nội dung',true)+fileInput,'Lưu góp ý'):empty(running?'Đang thực thi. Có thể gửi góp ý sau khi có kết quả.':'Đã đóng.')))+
 (manager?box('Phê duyệt',r.approval?rule('Đã duyệt',r.approval.commit)+empty('Chưa phát hành. Cần kiểm tra bản sao, rollback và quyền triển khai.'):'<p>Duyệt chỉ xác nhận phiên bản này. Triển khai production cần quyền riêng.</p>')+
 (!done(r)&&!running?box('Điều phối',area('decision','Ghi chú quyết định')+buttons):'')+
 box('Nhật ký',r.events.map(e=>rule(when(e.at)+' · '+(e.actor==='ceo'?'Chủ sở hữu':e.actor),[states[e.action]||e.action,e.note].filter(Boolean).join(' · '))).join('')):'')
}
function recordsOf(type){
 return records.filter(x=>x.kind===type).map(x=>box(x.data.title,rule('Cập nhật',when(x.updated))+
  (x.data.repo?rule('Kho',x.data.repo)+empty('Chưa kết nối'):'')+
  (x.data.version?rule('Hiệu lực',x.data.version===S.health.base?'Trùng phiên bản gốc':'Cần đối chiếu lại'):'')+
  ['project','module','source','reviewer','category','priority'].map(k=>x.data[k]?rule(({project:'Sản phẩm',module:'Module',source:'Nguồn',reviewer:'Người duyệt',category:'Nhóm',priority:'Ưu tiên'})[k],x.data[k]):'').join('')+
  '<p class="content">'+esc(x.data.body)+'</p>'+(type==='proposal'?href('Tạo yêu cầu cải tiến','/engineering?view=request&proposal='+x.id):''))).join('')||empty()
}
function register(kind){
 const repo=kind==='repo',proposal=kind==='proposal'
 const fields=repo?field('repo','Kho GitHub · chủ-kho/tên-kho','text','',true):
  select('project','Sản phẩm',projects)+field('module','Module')+(proposal?wrap(select('category','Nhóm',['Cải tiến nhanh','Sửa lỗi','Hiệu suất','Trải nghiệm','Tính năng','Nợ kỹ thuật','AI','Tự động hóa'].reduce((o,k)=>({...o,[k]:k}),{})),select('priority','Ưu tiên',{P0:'P0',P1:'P1',P2:'P2',P3:'P3'},'P2')):
    field('version','Phiên bản gốc','text',S.health.base)+field('source','Nguồn tham chiếu')+field('reviewer','Người duyệt'))
 return box(repo?'Khai báo kho':proposal?'Đề xuất cải tiến':'Thêm tài liệu',form(kind,field('title','Tên','text','',true)+fields+area('body',proposal?'Vấn đề, bằng chứng, tác động, giải pháp, chi phí, rủi ro và cách xác minh':'Nội dung',!repo),'Lưu'))
}
function settings(){
 const c=S.config
 return box('Quyền tự chủ',form('settings',
  select('level','Mức cho phép',{1:'1 · Tư vấn',2:'2 · Phát triển',3:'3 · Duyệt trước phát hành',4:'4 · Theo chính sách'},c.level)+
  empty('Bộ thực thi hiện chỉ tạo bản sửa cách ly. Phát hành tự động chưa kết nối, kể cả ở mức 4.')+
  wrap(field('budget','Giới hạn phí API mỗi việc (₫)','number',c.budget),field('minutes','Thời gian tối đa (1–30 phút)','number',c.minutes))+
  field('scope','Phạm vi và kho được phép','text',c.scope)+field('rollback','Phương án quay lui','text',c.rollback)+
  '<label><input type="checkbox" name="paused" '+(c.paused?'checked':'')+'> Tạm dừng nhận việc mới</label><h3>Lịch kiểm tra · số phút giữa hai lần</h3>'+
  wrap(...c.intervals.map((n,i)=>field('i'+i,['Sức khỏe','Tổng hợp giờ','Tổng hợp ngày','Tổng hợp tuần','Tổng hợp tháng'][i],'number',n))),'Lưu chính sách'))
}
function report(){
 const start=new Date(Date.now()+7*3600000)
 start.setUTCHours(0,0,0,0)
 if(period==='week')start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7)
 if(period==='month')start.setUTCDate(1)
 const rows=R.filter(r=>r.updated>=start.getTime()-7*3600000)
 return box('Hoạt động kỹ thuật',select('period','Kỳ báo cáo',{day:'Hôm nay',week:'Tuần này',month:'Tháng này'},period)+
  rule('Yêu cầu cập nhật',rows.length)+rule('Đang xử lý',rows.filter(active).length)+rule('Bị chặn hoặc có lỗi',rows.filter(issue).length)+
  rule('Chờ duyệt',rows.filter(r=>r.state==='waiting').length)+rule('Đã phát hành',rows.filter(r=>r.state==='released').length)+
  rule('Chi phí API đã ghi',cost(rows))+list(rows))+recordsOf('report')
}
function content(){
 if(detail)return single(detail)
 if(!manager&&!['request','bugs','tasks','dashboard'].includes(view))return dashboard()
 if(manager&&who(q.get('person')))return profile(who(q.get('person')))
 const filtered=(fn,title=labels[view])=>box(title,list(R.filter(fn)))
 switch(view){
 case 'request':{
  const p=records.find(x=>x.id===q.get('proposal'))?.data
  return split(requestForm(p?'improvement':'','',p?p.title+'\n'+p.body:''),
   box('Phạm vi hiện tại',empty('CTO phân tích yêu cầu bằng tiếng Việt. Bộ lập trình hiện hỗ trợ đổi vị trí trái, giữa, phải và bo góc nút Đăng nhập nhân viên. Các việc ngoài phạm vi được lưu để xử lý tiếp.')+go('tasks','Theo dõi yêu cầu'))+box('Gần đây',list(R.slice(0,4))))}
 case 'bugs':return split(requestForm('bug'),filtered(x=>x.kind==='bug'||x.bugId,'Lỗi đã ghi nhận'))
 case 'people':return team()
 case 'tasks':return '<div class="track">'+[['Chờ xử lý',x=>!done(x)&&!active(x)&&!['waiting','approved'].includes(x.state)],['Đang thực hiện',active],['Duyệt & kết thúc',x=>done(x)||['waiting','approved'].includes(x.state)]].map(([name,fn])=>'<section class="lane"><h2>'+name+'</h2>'+list(R.filter(fn))+'</section>').join('')+'</div>'
 case 'product':case 'projects':return box('Sản phẩm & dự án',go('request','Tạo yêu cầu','primary'))+Object.entries(projects).map(([k,label])=>filtered(x=>x.project===k,label)).join('')
 case 'features':return filtered(x=>x.kind==='feature')+go('request','Thêm tính năng')
 case 'sprints':return [...new Set(R.map(x=>x.sprint||''))].map(k=>filtered(x=>(x.sprint||'')===k,k||'Chưa xếp sprint')).join('')||empty('Chọn sprint trong mục thông tin kỹ thuật khi tạo yêu cầu.')
 case 'roadmap':return filtered(x=>x.state==='planned','Đã lên kế hoạch')+filtered(x=>x.state==='later','Để sau')+filtered(x=>!done(x)&&!['planned','later'].includes(x.state),'Còn lại')
 case 'repos':return split(box('Kho đã nhận diện',rule('SANG LAB OS',S.health.base)+rule('TinyPop',S.health.linked.includes('tinypop')?'Chỉ đọc danh sách module':'Chưa kết nối')+empty('Khai báo kho chỉ lưu thông tin. Để đọc mã cần cấu hình worker và cấp quyền riêng.'))+recordsOf('repo'),register('repo'))
 case 'code':case 'review':case 'tests':case 'preview':return box(labels[view],empty('Chọn yêu cầu để kiểm tra bản sửa, kiểm thử, review và so sánh.')+list(R.filter(x=>x.commit||x.fail||active(x)||issue(x))))
 case 'lab':return box('Mô hình nội bộ',rule('Mô hình cấu hình',S.health.model||'Chưa kết nối')+rule('Phí API đã ghi',cost(R))+go('people'))+filtered(x=>[28,29,30,31,32,33].includes(x.dev))
 case 'automation':case 'settings':return settings()
 case 'database':return box('Lưu trữ',rule('D1','Đã phản hồi')+rule('Dữ liệu nghiệp vụ','SQLite và bản đồng bộ R2')+rule('Cấu trúc kỹ thuật','0004_engineering.sql')+go('backup'))
 case 'api':case 'system':case 'server':return box(labels[view],health()+empty('Chưa kết nối API triển khai và đo chi phí hạ tầng.'))+recordsOf('report')
 case 'perf':return box('Hiệu suất',rule('Hàng đợi Agency',S.health.queue)+rule('Kiểm thử đạt',R.reduce((s,x)=>s+x.pass,0))+rule('Không đạt',R.reduce((s,x)=>s+x.fail,0))+rule('Độ trễ trình duyệt',null))+filtered(issue,'Cần xử lý')
 case 'security':return box('Phân quyền',rule('Chủ sở hữu','Chủ văn phòng · Được bảo vệ')+rule('Cấp tự chủ',S.config.level)+empty('Nhân viên chỉ xem yêu cầu của mình. AI không thể cấp thêm quyền hoặc tự duyệt phát hành.')+href('Quản lý tài khoản','/team?view=members'))
 case 'backup':return box('Bản sao và khôi phục',rule('Thế hệ Agency trước',S.health.backup?'Có tham chiếu bản trước':'Chưa có tham chiếu')+empty('Tham chiếu R2 không bao gồm tài khoản và yêu cầu trên D1. Trước khi phát hành cần sao lưu riêng, thử phục hồi trong môi trường cách ly và xác minh dữ liệu mới. Không tự động phục hồi cơ sở dữ liệu.'))
 case 'release':return box('Phát hành có giám sát',rule('Web hiện tại',globalThis.SangRelease?.label||S.health.release)+rule('Mã bản dựng',S.health.release)+empty('Chưa có bộ triển khai production. Kiểm tra backup, migration, môi trường, bản gốc và phương án rollback trước khi cập nhật.'))+filtered(x=>x.state==='approved','Đã duyệt')+filtered(x=>x.state==='released','Đã phát hành')
 case 'approve':return filtered(x=>x.state==='waiting','Bản sửa chờ duyệt')+filtered(x=>x.state==='inbox','Đề nghị từ các phòng')
 case 'changes':return box('Lịch sử thay đổi',list(R.filter(x=>x.commit)))+recordsOf('report')
 case 'docs':return split(recordsOf('doc'),register('doc'))
 case 'improve':return split(recordsOf('proposal')+filtered(x=>x.kind==='improvement'),register('proposal'))
 case 'reports':return report()
 default:return dashboard()
 }
}
function wire(){
 const resize=$('[name="size"]')
 if(!resize)return
 resize.onchange=()=>document.querySelectorAll('.frame').forEach(el=>el.className='frame '+resize.value)
 $('[name=compare]').onchange=e=>{
  const mode=e.target.value,children=$('#compare').children
  $('#compare').className=mode==='both'?'wrap':'stack'
  children[0].hidden=mode==='after';children[1].hidden=mode==='before'
 }
 for(const canvas of document.querySelectorAll('.frame canvas')){
  const pos=e=>{const b=canvas.getBoundingClientRect();return [Math.round(100*(e.clientX-b.left)/b.width),Math.round(100*(e.clientY-b.top)/b.height)].map(v=>Math.max(0,Math.min(100,v)))}
  let from
  canvas.onpointerdown=e=>{from=pos(e);canvas.setPointerCapture(e.pointerId)}
  canvas.onpointerup=e=>{
   if(!from)return
   const [x,y]=from,[a,b]=pos(e)
   mark={x:Math.min(x,a),y:Math.min(y,b),w:Math.abs(x-a),h:Math.abs(y-b),screen:(canvas.dataset.version==='1'?'Sau':'Trước')+' · '+resize.value}
   document.querySelectorAll('.frame canvas').forEach(c=>c.getContext('2d').clearRect(0,0,c.width,c.height))
   const g=canvas.getContext('2d')
   g.strokeStyle='#c12056';g.lineWidth=5
   g.strokeRect(mark.x*14.4,mark.y*7,mark.w*14.4||12,mark.h*7||8)
   $('#marked').textContent='Đã đánh dấu · '+mark.screen+' · '+mark.x+'%, '+mark.y+'%'
   from=null
  }
 }
}
async function load(){
 const next=await api('state')
 S=next;R=S.items;manager=S.actor.manager;records=S.records;roster=S.roster
 projects={sang:'SANG LAB OS',tinypop:'TinyPop',...Object.fromEntries(records.filter(x=>x.kind==='repo').map(x=>[x.id,x.data.title]))}
 if(q.has('id'))detail=await api('detail?id='+encodeURIComponent(q.get('id')))
 nav()
 $('#surface').innerHTML=content()
 wire()
}
async function perform(fn){
 if(busy)return
 busy=true
 const buttons=[...document.querySelectorAll('button')]
 buttons.forEach(b=>b.disabled=true)
 try{await fn()}catch(e){toast(e.message)}finally{busy=false;buttons.forEach(b=>b.disabled=false)}
}
document.addEventListener('submit',e=>{
 e.preventDefault()
 const f=e.target,path=f.dataset.submit
 perform(async()=>{
  const d=Object.fromEntries(new FormData(f))
  const file=d.attachment;delete d.attachment
  if(file?.size){
   if(file.size>10485760)throw Error('Tệp vượt quá 10 MB.')
   const text=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file)})
   d.file=(await api('upload',{data:text.split(',')[1],mime:file.type})).id
  }
  if(path==='settings'){
   for(const k of ['level','budget','minutes'])d[k]=+d[k]
   d.paused=!!d.paused;d.intervals=Array.from({length:5},(_,i)=>+d['i'+i])
   if(!confirm('Áp dụng chính sách cho đội kỹ thuật?'))return
  }
  if(path==='feedback')Object.assign(d,{id:detail.id,revision:detail.revision},mark)
  const res=await api(path,d)
  if(path==='create'){location.assign('/engineering?id='+res.id);return}
  mark=null;await load();toast('Đã lưu.')
 })
})
document.addEventListener('change',e=>{
 if(e.target.name==='group')document.querySelectorAll('[data-group]').forEach(n=>n.hidden=e.target.value!==''&&n.dataset.group!==e.target.value)
 if(e.target.name==='period'){period=e.target.value;$('#surface').innerHTML=report()}
})
document.addEventListener('click',e=>{
 const rail=$('#rail')
 if(e.target.closest('#menuDev')){rail.classList.toggle('visible');return}
 if(!rail.contains(e.target))rail.classList.remove('visible')
 const cmd=e.target.closest('[data-act]')?.dataset.act
 if(!cmd)return
 if(cmd==='example'){$('[name=brief]').value='Chuyển nút Đăng nhập nhân viên sang bên phải.';return}
 if(cmd==='download'){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([detail.artifact.diff],{type:'text/plain'}))
  a.download=detail.id+'.patch';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);return
 }
 perform(async()=>{
  if(['decline','approve'].includes(cmd)&&!confirm(cmd==='approve'?'Duyệt bản sửa này để chuẩn bị phát hành?':'Từ chối yêu cầu này?'))return
  await api('decide',{id:detail.id,revision:detail.revision,op:cmd,note:$('[name=decision]')?.value||''})
  await load();toast('Đã cập nhật.')
 })
})
$('#refresh').onclick=()=>perform(load)
window.addEventListener('pagehide',()=>document.body.hidden=true)
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
setInterval(()=>{
 if(!busy&&!document.hidden&&!mark&&!document.querySelector('form')&&!$('[name=decision]')&&(view==='dashboard'||view==='tasks'||detail))perform(load)
},15000)
perform(async()=>{try{await load()}catch(e){$('#surface').innerHTML=box('Không thể tải dữ liệu',empty(e.message)+go('dashboard'));throw e}})
