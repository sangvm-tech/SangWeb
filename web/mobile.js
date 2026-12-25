'use strict'
;(()=>{
 const live=new URLSearchParams(location.search).get('live')==='1'
 if(live)try{
  sessionStorage.removeItem('demo')
  const url=new URL(location.href)
  url.searchParams.delete('live')
  url.searchParams.delete('source')
  history.replaceState(history.state,'',url.pathname+url.search+url.hash)
 }catch{}
 const standalone=window.matchMedia('(display-mode: standalone)').matches || !!navigator.standalone
 if(standalone)document.documentElement.classList.add('standalone')
 const setup=document.documentElement.hasAttribute('data-install')
 let promptEvent=null
 if(setup){
  window.addEventListener('beforeinstallprompt',event=>{
   event.preventDefault()
   promptEvent=event
   document.getElementById('installNow')?.removeAttribute('hidden')
  })
  window.addEventListener('appinstalled',()=>{
   promptEvent=null
   document.getElementById('installNow')?.setAttribute('hidden','')
   const note=document.getElementById('installNote')
   if(note)note.textContent='Đã cài SANG LAB OS. Bạn có thể mở app từ màn hình chính.'
  })
 }
 if('serviceWorker' in navigator && window.isSecureContext){
  navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{
   if(setup)document.addEventListener('DOMContentLoaded',()=>{
    document.getElementById('installNote').textContent='Trình duyệt chưa hỗ trợ cài nhanh. Hãy mở trang trong Safari hoặc Chrome.'
   },{once:true})
  })
 }
 if(standalone && !setup)document.addEventListener('DOMContentLoaded',()=>{
  if(!document.getElementById('board')&&!document.getElementById('sidebar')&&!document.getElementById('surface'))return
  const dock=document.createElement('div')
  dock.id='mobileDock'
  dock.setAttribute('role','navigation')
  dock.setAttribute('aria-label','Lối tắt')
  const active=document.getElementById('board')?'/team':document.getElementById('surface')?'/engineering':'/'
  const items=[
   ['/','Trang chủ','M3 10 12 3l9 7v11H3zM9 21v-7h6v7'],
   ['/team','Giao việc','M6 4h12a2 2 0 0 1 2 2v15H4V6a2 2 0 0 1 2-2zM8 3h8v4H8zM8 14l3 3 5-6'],
   ['/office','Văn phòng','M12 2 3 7v10l9 5 9-5V7zM12 22V12L3 7m9 5 9-5'],
   ['/engineering','Kỹ thuật','M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16']
  ]
  dock.innerHTML=items.map(([path,label,d])=>'<a href="'+path+'" '+(path===active?'aria-current="page"':'')+'><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="'+d+'"/></svg>'+label+'</a>').join('')
  document.body.append(dock)
 })
 if(!setup)return
 document.addEventListener('DOMContentLoaded',()=>{
  const $=id=>document.getElementById(id)
  const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  const choice=new URLSearchParams(location.search).get('os')
  const device=choice==='ios'||choice==='android'?choice:ios?'ios':/Android/i.test(navigator.userAgent)?'android':'ios'
  function choose(os){
   for(const key of ['ios','android']){
    $('tab-'+key).setAttribute('aria-pressed',String(os===key))
    $('steps-'+key).hidden=os!==key
   }
  }
  for(const key of ['ios','android'])$('tab-'+key).onclick=()=>choose(key)
  choose(device)
  if(standalone){
   $('guide').hidden=true
   $('installed').hidden=false
  }
  if(/FBAN|FBAV|Instagram|Zalo|TikTok|; wv\)/i.test(navigator.userAgent)){
   $('installNote').textContent='Bạn đang dùng trình duyệt bên trong một ứng dụng. Hãy sao chép liên kết và mở bằng Safari trên iPhone hoặc Chrome trên Android.'
  }
  $('installNow').hidden=!promptEvent
  $('installNow').onclick=async()=>{
   if(!promptEvent)return
   const prompt=promptEvent
   promptEvent=null
   $('installNow').hidden=true
   try{
    await prompt.prompt()
    const answer=await prompt.userChoice
    if(answer.outcome!=='accepted')$('installNote').textContent='Đã hủy cài đặt. Bạn vẫn có thể mở bản web.'
   }catch{$('installNote').textContent='Hãy dùng menu trình duyệt để cài đặt theo hướng dẫn bên dưới.'}
  }
  const link=location.origin+'/app'
  $('copyApp').onclick=async()=>{
   try{await navigator.clipboard.writeText(link);$('copyNote').textContent='Đã sao chép liên kết cài đặt.'}
   catch{$('copyNote').textContent=link}
  }
 })
})()
