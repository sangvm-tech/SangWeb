'use strict'
const $=q=>document.querySelector(q)
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const spaces={agency:'Agency',tiny:'TinyPop'}
const href=(scope,id)=>'/hub?tiny='+(scope==='tiny'?1:0)+'&amp;view='+encodeURIComponent(id)
const money=n=>Number(n).toLocaleString('vi-VN')+' ₫'
const date=x=>String(x||'').replace(/^(\d{4})-(\d\d)-(\d\d)([T ](\d\d:\d\d).*)?$/,(_,y,m,d,t,h)=>d+'/'+m+'/'+y+(h?' · '+h:''))
const titles={...fieldNames,assigned_agent:'Phụ trách',progress:'Tiến độ',department:'Phòng ban',steps:'Số bước',summary:'Tóm tắt',enabled:'Đã bật',priority:'Ưu tiên',threshold:'Ngưỡng',tested:'Lần kiểm tra',failures:'Số lần lỗi',last_success:'Lần đồng bộ',model:'Mô hình',author:'Người viết'}
function format(k,x){
 if(x===null||x==='')return '—'
 if(typeof x==='boolean')return x?'Có':'Không'
 if(['status','state','payment','decision'].includes(k)&&Object.hasOwn(stateNames,x))return stateNames[x]
 if(['stamp','created','updated','at','start','end','deadline','date','tested','last_success'].includes(k))return date(x)
 if(['amount','total','price','unit_cost','unit','suggested','cost','budget','spend','quote'].includes(k)&&Number.isFinite(Number(x)))return money(x)
 if(typeof x==='number')return x.toLocaleString('vi-VN')+(k==='progress'?'%':'')
 return String(x)
}
function menu({catalog,scope,view,name}){
 const tabs=Object.entries(catalog).filter(([,g])=>g.length).map(([k,g])=>
   '<a class="'+(k===scope?'active':'ghost')+'" href="'+href(k,g[0].items[0].id)+'">'+spaces[k]+'</a>').join('')
 const groups=catalog[scope].map(g=>'<div class="eyebrow">'+esc(g.name)+'</div>'+g.items.map(x=>
  '<a '+(view===x.id?'class="active" aria-current="page"':'class="ghost"')+' href="'+href(scope,x.id)+'">'+ico(x.icon)+esc(x.name)+'</a>').join('')).join('')
 $('#sidebar').innerHTML='<img src="/sang-lab-os.svg" alt="SANG LAB OS"><div class="switch">'+tabs+'</div><nav aria-label="Danh mục được cấp">'+groups+
   '<div class="eyebrow">Cá nhân</div><a class="ghost" href="/team">'+ico(2)+'Bảng giao việc</a><a class="ghost" href="/office">'+ico(0)+'Văn phòng 3D</a><a class="ghost" href="/engineering">'+ico(1)+'Yêu cầu kỹ thuật</a></nav>'+
   '<div class="bar"><span class="avatar">'+esc(name.trim().split(/\s+/).pop()[0]?.toUpperCase())+'</span><div><strong>'+esc(name)+'</strong><br><small>Nhân viên '+(globalThis.SangRelease?.label||'')+'</small></div></div>'
 $('#sidebar [aria-current]')?.scrollIntoView({block:'nearest'})
}
function summary(rows){
 return '<div class="stats">'+rows.map(([label,value])=>'<section class="metric"><small>'+esc(label)+'</small><b>'+
  (value==null?'Chưa có dữ liệu':esc(label.startsWith('Doanh thu')?money(value):format('',value)))+'</b></section>').join('')+'</div>'
}
function estimator(){
 const fields=['kg','grams','kw','hours','kwh','components','batch','labor','wear','other','package','good','fee','margin']
 return '<section class="box"><h2>Ước tính giá thành một mẻ</h2><p>Nhập tổng khối lượng gồm hao hụt. Dùng 0 cho khoản không phát sinh. Kết quả chỉ hiển thị trên máy này.</p>'+
  '<form id="cost"><div class="three">'+fields.map(key=>{
   const whole=key==='batch'||key==='good'
   return '<label>'+esc(fieldNames[key])+'<input required type="number" inputmode="decimal" min="'+(whole?1:0)+'" step="'+(whole?1:'any')+'" name="'+key+'"></label>'
  }).join('')+'</div><button class="primary">Tính giá</button><strong id="result" role="status"></strong></form></section>'
}
function estimate(e){
 e.preventDefault()
 const d=Object.fromEntries([...new FormData(e.currentTarget)].map(([k,x])=>[k,Number(x)]))
 const div=1-(d.margin+d.fee)/100
 const cost=(d.kg*d.grams/1000+d.kw*d.hours*d.kwh+d.components*d.batch+d.labor+d.wear+d.other)/d.good+d.package
 $('#result').textContent=d.good>d.batch?'Số đạt không thể lớn hơn số lượng mẻ.':div<=0?'Tổng tỷ lệ phí và biên phải dưới 100%.':
  'Giá vốn '+money(Math.round(cost))+' · Giá đề xuất '+money(Math.ceil(cost/div))+' / chiếc'
}
function sheet({keys,rows,view}){
 if(!rows.length){
  $('#entries').innerHTML='<p>Chưa có dữ liệu để hiển thị trong mục này.</p>';return
 }
 const records=rows.map(row=>row.map((x,i)=>format(keys[i],x)))
 const normalize=x=>x.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replaceAll('đ','d')
 let page=0
 $('#entries').innerHTML='<div class="row"><input id="search" type="search" aria-label="Tìm trong mục này" placeholder="Tìm trong '+esc(labels[view])+'"><small id="count"></small></div><div id="records"></div><div class="bar" id="pages"><button id="prev">Trang trước</button><button id="next">Trang sau</button></div>'
 function draw(){
  const q=normalize($('#search').value.trim()),filtered=q?records.filter(row=>normalize(row.join(' ')).includes(q)):records
  const start=page*25
  $('#count').textContent=filtered.length?(start+1)+'–'+Math.min(start+25,filtered.length)+' / '+filtered.length:'Không có kết quả'
  $('#pages').hidden=filtered.length<=25
  $('#prev').disabled=!page
  $('#next').disabled=start+25>=filtered.length
  $('#records').innerHTML=filtered.slice(start,start+25).map(row=>'<details><summary><b>'+esc(row[0])+'</b><span>'+esc(row[1])+'</span></summary><dl>'+
    keys.map((k,i)=>'<div><dt>'+esc(titles[k]||k)+'</dt><dd>'+esc(row[i])+'</dd></div>').join('')+'</dl></details>').join('')
 }
 $('#search').oninput=()=>{page=0;draw()}
 $('#prev').onclick=()=>{page--;draw();$('#entries').scrollIntoView()}
 $('#next').onclick=()=>{page++;draw();$('#entries').scrollIntoView()}
 draw()
}
function render(data){
 const {scope,view,at,rows}=data
 document.body.classList.toggle('tiny',scope==='tiny')
 document.title=labels[view]+' · '+spaces[scope]+' · SANG LAB OS '+(globalThis.SangRelease?.label||'')
 menu(data)
 const overview=['home','dashboard','assistant'].includes(view)
 $('#view').innerHTML='<div class="row"><div><small>'+spaces[scope]+' · Chỉ xem</small><h1>'+esc(labels[view])+'</h1></div>'+
   (view==='officeLive'?'<a class="primary" href="/office">Vào văn phòng 3D</a>':'')+'</div>'+
   (view==='cost'?estimator():'')+
   (view==='assistant'?'<section class="box"><h2>Tra cứu nhanh hôm nay</h2><p>Chọn chỉ số cần xem trong sổ TinyPop.</p><select aria-label="Chỉ số cần xem" id="topic"><option value="">Tất cả chỉ số</option>'+rows.map(([n],i)=>'<option value="'+i+'">'+esc(n)+'</option>').join('')+'</select></section>':'')+
   (overview?'<div id="metrics">'+summary(rows)+'</div>':'<section class="box" id="entries"></section>')+
   '<small>Cập nhật dữ liệu · '+esc(date(at))+'</small>'
 if(view==='assistant')$('#topic').onchange=e=>{$('#metrics').innerHTML=summary(e.target.value===''?rows:[rows[+e.target.value]])}
 if(view==='cost')$('#cost').onsubmit=estimate
 if(!overview)sheet(data)
}
function toggle(open){
 document.body.classList.toggle('open',open)
 $('#menu').setAttribute('aria-expanded',String(open))
 if(open)$('#sidebar [aria-current]')?.scrollIntoView({block:'nearest'})
}
$('#menu').onclick=()=>toggle(true)
$('#shade').onclick=()=>toggle(false)
document.addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false)})
$('#reload').onclick=()=>location.reload()
let revision
async function load(check=false){
 try{
  const r=await fetch('/member-api/'+(check?'access':'view')+location.search,{cache:'no-store'})
  const info=await r.json()
  if(!r.ok)throw Error(info.error||'Bạn cần đăng nhập lại.')
  if(check){
   if(info.revision!==revision)location.replace('/team')
   return
  }
  revision=info.revision
  render(info)
 }catch(err){
  revision=null
  toggle(false)
  $('#sidebar').innerHTML=''
  $('#view').innerHTML='<section class="box"><p>'+esc(err.message)+'</p><a href="/team">Về bảng giao việc</a></section>'
 }
}
window.addEventListener('pagehide',()=>{document.body.hidden=true})
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
document.addEventListener('visibilitychange',()=>{if(revision&&!document.hidden)load(true)})
setInterval(()=>{if(revision&&!document.hidden)load(true)},30000)
load()
