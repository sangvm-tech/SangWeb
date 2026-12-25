// The number belongs to the document being used. Never relabel stale code as current.
'use strict'
;(()=>{
 const root=document.documentElement
 const build=root.dataset.release
 if(!/^[a-f0-9]{16}$/.test(build))return
 const initial=Number(root.dataset.siteVersion)
 let label=Number.isSafeInteger(initial)&&initial>0?'v'+initial:''
 let checking=false, pending=null, dismissed='', lastCheck=0, lastUse=Date.now()
 let edited=false, timer, notice
 const activity=()=>{lastUse=Date.now()}
 const changed=()=>{edited=true;activity()}
 for(const name of ['pointerdown','keydown','wheel','touchstart'])document.addEventListener(name,activity,{passive:true,capture:true})
 for(const name of ['input','change','submit','drop','paste'])document.addEventListener(name,changed,true)
 function writing(){
  return (typeof recording!=='undefined' && recording) ||
   (typeof pendingWrites!=='undefined' && pendingWrites>0) ||
   (typeof saveError!=='undefined' && saveError) ||
   (typeof busy!=='undefined' && busy===true) ||
   !!document.querySelector('button[type="submit"]:disabled, [aria-busy="true"]')
 }
 function protect(){
  return edited || !!document.querySelector('dialog[open],input:focus,textarea:focus,select:focus,[contenteditable=true],#movie,#builder') ||
   (typeof draft!=='undefined'&&!!draft?.length) ||
   (typeof mark==='object'&&mark!==null) ||
   Array.from(document.querySelectorAll('input,textarea,select,video,audio')).some(el=>{
    if(el.matches('video,audio'))return !el.paused
    if(el.type==='file')return !!el.files?.length
    if(el.type==='checkbox'||el.type==='radio')return el.checked!==el.defaultChecked
    if(el.tagName==='SELECT'||el.type==='hidden')return false
    return el.value!==el.defaultValue
   })
 }
 function reload(auto){
  if(!pending||document.hidden)return
  if(navigator.onLine===false){
   notice.querySelector('span').textContent='Đang ngoại tuyến. Hãy kết nối mạng trước khi cập nhật.'
   return
  }
  if(writing()){
   notice.querySelector('span').textContent='Đang xử lý. Hãy đợi hoàn tất rồi cập nhật.'
   return
  }
  if(protect()&&(auto||!confirm('Tải lại để cập nhật? Nội dung chưa lưu sẽ bị mất.')))return
  if(auto){
   if(Date.now()-lastUse<7500)return
   // Avoid reload loops during propagation across servers.
   try{
    if(Date.now()-Number(sessionStorage.getItem('sang:lastReload')||0)<120000)return
    sessionStorage.setItem('sang:lastReload',String(Date.now()))
   }catch{return}
  }
  location.reload()
 }
 function offer(info){
  if(info.release===build){
   if(!label){
    const next='v'+info.version
    label=globalThis.SangRelease.label=next
    root.dataset.siteVersion=info.version
    document.querySelectorAll('[data-app-version]').forEach(el=>el.textContent=next)
   }
   if(notice)notice.hidden=true
   pending=null
   clearTimeout(timer)
   return
  }
  if(info.release===dismissed||info.release===pending?.release)return
  pending=info
  if(!notice){
   notice=document.createElement('div')
   notice.id='siteUpdate'
   notice.setAttribute('role','status')
   notice.innerHTML='<span></span><button type="button">Cập nhật</button><button type="button" aria-label="Để sau">Để sau</button>'
   document.body.append(notice)
   notice.querySelector('button').onclick=()=>reload(false)
   notice.lastElementChild.onclick=()=>{
    dismissed=pending.release
    pending=null
    clearTimeout(timer)
    notice.hidden=true
   }
  }
  notice.hidden=false
  const safe=!protect()&&!writing()
  notice.querySelector('span').textContent='Đã có v'+info.version+(safe?'. Tự cập nhật sau 8 giây nếu bạn không thao tác.':'. Hãy lưu công việc trước khi cập nhật.')
  clearTimeout(timer)
  if(safe)timer=setTimeout(()=>{
   if(pending&&pending.release===info.release){
    notice.querySelector('span').textContent='Đã có v'+info.version+'. Cập nhật khi bạn sẵn sàng.'
    reload(true)
   }
  },8000)
 }
 async function check(){
  if(checking||document.hidden||navigator.onLine===false||!document.body||Date.now()-lastCheck<4000)return
  checking=true
  lastCheck=Date.now()
  try{
   const r=await fetch('/version.json',{cache:'no-store',credentials:'omit',redirect:'error'})
   if(!r.ok)return
   const info=await r.json()
   if(Number.isSafeInteger(info.version)&&info.version>0&&/^[a-f0-9]{16}$/.test(info.release))offer(info)
  }catch{/* Transient failures keep the current document intact. */}
  finally{checking=false}
 }
 globalThis.SangRelease={label,check}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()})
 window.addEventListener('pageshow',check)
 window.addEventListener('online',check)
 navigator.serviceWorker?.addEventListener('controllerchange',check)
 setInterval(check,60000)
})()
