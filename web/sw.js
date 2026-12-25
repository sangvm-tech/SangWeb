// Release __RELEASE__. Network only. Never retain sessions, pages, API results or submitted work.
'use strict'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
const pages=new Set(['/','/app','/app/','/hub','/hub.html','/office','/staff','/staff/','/team','/team.html','/engineering'])
const offline=`<!doctype html><html lang="vi"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mất kết nối · SANG LAB OS</title>
<style>
body{background:#f4f3ff;color:#1d2038;font:16px/1.55 system-ui;display:grid;place-items:center;margin:0;min-height:100dvh}
main{max-width:28rem;background:white;border-radius:24px;padding:28px;margin:16px}
b{color:#5836de} h1{font-size:24px} button{font:inherit;background:#5935de;color:white;padding:12px 24px;border:none;border-radius:14px}
</style></head><body><main><b>SANG LAB OS</b><h1>Chưa có kết nối mạng</h1>
<p>Kết nối lại để mở trang và kiểm tra công việc mới nhất. Ứng dụng không lưu dữ liệu nội bộ để xem ngoại tuyến.</p>
<button type="button" onclick="location.reload()">Thử lại</button></main></body></html>`
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET'||req.mode!=='navigate')return
 const url=new URL(req.url)
 if(url.origin!==self.location.origin||!pages.has(url.pathname))return
 event.respondWith(fetch(req).catch(()=>new Response(offline,{status:503,headers:{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'
 }})))
})
