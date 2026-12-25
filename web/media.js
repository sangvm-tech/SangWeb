let recording=false,assetURL='',picture=null,clip=null
const exportFormat=()=>window.MediaRecorder?.isTypeSupported&&['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm'].find(t=>MediaRecorder.isTypeSupported(t))
const fileExtension=type=>type?.startsWith('video/mp4')?'mp4':'webm'
function leaveEditor(){
 if(recording){toast('Hãy đợi xuất video hoàn tất.');return false}
 if(assetURL)URL.revokeObjectURL(assetURL)
 assetURL='';picture=clip=null;return true
}
function showEditor(photo=false){
 if(!leaveEditor())return
 $('page').innerHTML=`<div class="pageHead"><h1>Studio</h1><p>Tệp được xử lý trong trình duyệt. AI chỉ nhận nội dung bạn nhập khi giao việc.</p></div>
 <div class="tabs"><button class="${photo?'':'active'}" onclick="showEditor()">Quay dựng</button><button class="${photo?'active':''}" onclick="showEditor(true)">Chụp & chỉnh ảnh</button></div>
 <div class="videoBox"><div class="stage">${photo?'<canvas id="pic" hidden></canvas><small id="ph">Chọn ảnh để xem trước</small>':'<video id="movie" playsinline controls hidden></video><button type="button" id="pickVideo" onclick="$(\'source\').click()">'+icon('movie',36)+'Chọn video để bắt đầu</button>'}</div>
 <article class="card"><h2>${photo?'Hậu kỳ ảnh':'Cắt một đoạn video'}</h2>
 <label>${photo?'Ảnh PNG, JPEG, WebP':'Video từ máy của bạn'}<input id="source" type="file" accept="${photo?'image/png,image/jpeg,image/webp':'video/*'}"></label>
 ${photo?`<label>Khung ảnh<select id="ratio" onchange="drawImagePreview()"><option value="0">Giữ nguyên</option><option value="1">Vuông 1:1</option><option value="0.8">Bài đăng 4:5</option><option value="0.5625">Dọc 9:16</option><option value="1.7777778">Ngang 16:9</option></select></label>
 ${['Độ sáng','Tương phản','Độ bão hòa'].map((s,i)=>`<label>${s} <output id="v${i}">100%</output><input type="range" min="0" max="200" value="100" id="k${i}" oninput="drawImagePreview()"></label>`).join('')}
 <button class="link" onclick="resetPic()">Đặt lại thông số</button>
 <p>Cắt giữa khung hình. Cạnh dài tối đa 4.096 px.</p>`:
 `<div class="row"><label>Từ giây<input id="start" type="number" min="0" value="0" step="0.01"></label><label>Đến giây<input id="end" type="number" min="0" step="0.01"></label></div>
 <label><input type="checkbox" id="silent"> Bỏ âm thanh</label>
 <p id="cutHint">Xuất tối đa 180 giây theo thời gian thực. Giữ Studio mở cho đến khi xuất xong.</p>`}
 <button id="export" class="primary full" disabled>${icon('down')} ${photo?'Tải ảnh JPG':'Xuất đoạn video'}</button>
 <p id="status" role="status"></p>
 ${photo?'':capcutPanel()}
 <button class="outline" onclick="studioBrief('${photo?'photo':'video'}')">Giao việc cho phòng ${photo?'Ảnh':'Video'} ${icon('arrow')}</button></article></div>`
 if(!photo)setupCapCut()
 $('source').onchange=()=>{
  const file=$('source').files[0]
  if(!photo){
   clip=null;refreshTransfer()
   $('pickVideo').hidden=!!file;$('movie').hidden=!file
  }
  if(!file){
   $('export').disabled=true
   if(assetURL){URL.revokeObjectURL(assetURL);assetURL=''}
   if(!photo){$('movie').removeAttribute('src');$('movie').load()}
   return
  }
  if(assetURL)URL.revokeObjectURL(assetURL)
  assetURL=URL.createObjectURL(file);$('export').disabled=true;$('status').textContent=''
  if(photo){
   picture=new Image();picture.onload=()=>{resetPic();$('export').disabled=false}
   picture.onerror=()=>toast('Không đọc được ảnh. Hãy chọn JPG, PNG hoặc WebP.');picture.src=assetURL
  }else{
   const v=$('movie')
   v.onloadedmetadata=()=>{if(!Number.isFinite(v.duration))return toast('Không đọc được thời lượng tệp.')
    $('end').value=Math.min(180,v.duration).toFixed(2);$('start').value=0;$('export').disabled=!canRecord(v)}
   v.onerror=()=>{$('status').textContent='Không phát được định dạng này. Bạn vẫn có thể chuyển bản gốc sang CapCut.'}
   v.src=assetURL
  }
 }
 $('export').onclick=photo?()=>$('pic').toBlob(blob=>blob?download(blob,'Anh-studio.jpg'):toast('Không xuất được ảnh.'),'image/jpeg',.94):cutVideo
}
function studioBrief(key){
 if(typeof campus!=='undefined'&&campus){
  if(!leaveEditor())return
  return location.assign(campus.link('officeLive',{room:key==='photo'?8:9}))
 }
 if(!leaveEditor())return
 let x=priority().find(p=>p.id===key)
 room=-1;person='0';assignProject(x?.id||'')
 if(!x)choosePerson(key==='photo'?27:24)
}
function resetPic(){
 $('ratio').value='0';for(let i=0;i<3;i++)$('k'+i).value=100
 drawImagePreview()
}
function drawImagePreview(){
 const vals=[0,1,2].map(i=>$('v'+i).textContent=$('k'+i).value+'%')
 if(!picture?.naturalWidth)return
 const c=$('pic'),sw=picture.naturalWidth,sh=picture.naturalHeight,r=+$('ratio').value||sw/sh
 const w=Math.min(sw,sh*r),h=w/r,s=Math.min(1,4096/Math.max(w,h))
 c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s))
 const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
 ctx.filter='brightness('+vals[0]+') contrast('+vals[1]+') saturate('+vals[2]+')'
 ctx.drawImage(picture,(sw-w)/2,(sh-h)/2,w,h,0,0,c.width,c.height)
 c.hidden=false;$('ph').hidden=true
}
function capcutPanel(){
 return `<section class="transfer" aria-labelledby="transferTitle">
 <h3 id="transferTitle">${icon('movie',20)} Dựng tiếp với CapCut</h3>
 <label id="clipChoice" hidden>Video để chuyển<select id="clipKind"><option value="cut">Đoạn vừa xuất</option><option value="source">Video gốc</option></select></label>
 <small id="clipInfo"></small>
 <button class="primary full" type="button" hidden id="shareClip">${icon('share')} Chia sẻ video</button>
 <div class="actions"><button class="outline" type="button" disabled id="saveClip">${icon('down')} Lưu video</button>
 <a class="outline" href="https://www.capcut.com/editor" target="_blank" rel="noopener noreferrer">Mở CapCut Web ${icon('link',15)}</a></div>
 <p id="clipGuide"></p><small id="transferStatus" role="status"></small>
 </section>`
}
function canRecord(video){return !!(video.captureStream&&exportFormat())}
function transferFile(){return clip&&$('clipKind').value==='cut'?clip:$('source').files[0]}
function refreshTransfer(){
 const file=transferFile()
 let shareable=false
 if(file&&navigator.share&&navigator.canShare){
  try{shareable=navigator.canShare({files:[file]})}catch{}
 }
 $('clipChoice').hidden=!clip
 $('shareClip').hidden=!shareable
 $('saveClip').disabled=!file
 $('clipInfo').textContent=file?(file===clip?'Đoạn đã cắt':'Bản gốc')+' · '+file.name+' · '+(file.size/1048576).toFixed(1)+' MB':'Chọn video gốc hoặc xuất một đoạn để chuyển.'
 $('clipGuide').textContent=(shareable?'Chọn CapCut nếu ứng dụng xuất hiện trong menu chia sẻ. ':'')+
   'Bạn cũng có thể lưu video, mở CapCut và chọn Nhập để thêm tệp. Studio không tự tải video lên CapCut.'
 $('transferStatus').textContent=''
}
function setupCapCut(){
 const canCut=canRecord($('movie'))
 if(canCut)$('export').innerHTML=icon('down')+' Xuất đoạn '+fileExtension(exportFormat()).toUpperCase()
 else{
  $('cutHint').textContent='Trình duyệt này chưa hỗ trợ cắt video tại chỗ. Chuyển video gốc sang CapCut để cắt hoặc dùng Chrome trên máy tính.'
  for(const key of ['start','end','silent'])$(key).disabled=true
  $('export').hidden=true
 }
 $('clipKind').onchange=refreshTransfer
 $('saveClip').onclick=()=>{
  const file=transferFile()
  if(file&&!recording)download(file,file.name)
 }
 $('shareClip').onclick=async()=>{
  const file=transferFile(),status=$('transferStatus')
  if(!file||recording)return
  try{
   await navigator.share({files:[file]})
   status.textContent='Đã gửi tệp qua menu chia sẻ của thiết bị.'
  }catch(e){
   status.textContent=e.name==='AbortError'?'Đã hủy chia sẻ.':'Không chia sẻ được. Hãy lưu tệp rồi chọn Nhập trong CapCut.'
  }
 }
 refreshTransfer()
}
async function cutVideo(){
 const v=$('movie'),a=+$('start').value,b=+$('end').value
 if(recording||!$('start').value||!$('end').value||!Number.isFinite(a+b+v.duration)||a<0||b<=a||b>v.duration+.01||b-a>180)return toast('Kiểm tra điểm cắt và thời lượng tối đa 180 giây.')
 if(!canRecord(v))return toast('Hãy dùng Chrome trên máy tính để cắt video.')
 const chunks=[]
 let source,rec,watch
 recording=true;v.controls=false;v.pause();v.playbackRate=1
 const controls=['source','export','start','end','silent','shareClip','saveClip','clipKind']
 for(let el of controls)$(el).disabled=true
 const originalError=v.onerror
 try{
  if(Math.abs(v.currentTime-a)>.001)await new Promise((res,rej)=>{
   const timeout=setTimeout(()=>rej(Error('seek')),20000)
   v.onseeked=()=>{clearTimeout(timeout);res()}
   v.onerror=()=>{clearTimeout(timeout);rej(Error('seek'))}
   v.currentTime=a
  })
  source=v.captureStream()
  if($('silent').checked)source.getAudioTracks().forEach(track=>source.removeTrack(track))
  rec=new MediaRecorder(source,{mimeType:exportFormat()})
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
  await new Promise((res,rej)=>{
   rec.onstop=res;rec.onerror=rej;v.onerror=rej;rec.start()
   let lastTime=v.currentTime,changed=Date.now()
   const stop=()=>{clearInterval(watch);v.pause();if(rec.state!=='inactive')rec.stop()}
   watch=setInterval(()=>{
    $('status').textContent='Đang xuất '+Math.max(0,Math.min(100,Math.round(100*(v.currentTime-a)/(b-a))))+'%'
    if(v.currentTime!==lastTime){lastTime=v.currentTime;changed=Date.now()}
    if(v.currentTime>=b||v.ended)stop()
    else if(Date.now()-changed>25000)rej(Error('playback'))
   },25)
   v.play().catch(rej)
  })
  if(!chunks.length)throw Error()
  const type=(rec.mimeType||chunks[0].type||exportFormat()).split(';')[0]
  clip=new File(chunks,'SANG-LAB-'+a+'-'+b+'.'+fileExtension(type),{type})
  $('clipKind').value='cut'
  download(clip,clip.name);$('status').textContent='Đã xuất đoạn video. Bạn có thể chia sẻ bên dưới.'
 }catch(e){$('status').textContent='Không xuất được. Hãy thử video khác hoặc dùng Chrome trên máy tính.'}
 finally{
  clearInterval(watch);if(rec?.state==='recording')rec.stop()
  source?.getTracks().forEach(t=>t.stop());recording=false;v.controls=true;v.pause()
  v.onseeked=null;v.onerror=originalError
  for(let el of controls)$(el).disabled=false
  refreshTransfer()
 }
}
