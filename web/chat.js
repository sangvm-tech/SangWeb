// A single owner-only room. Project and invitations apply to the next message.
const teamChat=(()=>{
 let turns=[],loaded=false,more=false,serial=0,sending=false
 let project='',people=['1','2'],mode='talk',message='',attachment=null,reply=null
 let focusId='',requested='',reading=false,joining=''
 const notes=new Map()
 function noteFor(id){
  if(!notes.has(id))notes.set(id,{text:'',slot:null,key:'',sending:false})
  return notes.get(id)
 }
 const byTurn=id=>turns.find(t=>t.id===id)
 const busy=()=>turns.some(active)
 const live=()=>turns.find(t=>t.mode==='meeting'&&active(t))
 function follow(id=''){
  if(sending)return
  requested=id;joining=''
  go(4)
 }
 function meetingBar(){
  const bar=$('chatMeeting')
  if(!bar)return
  const t=live(),j=jobs.find(j=>active(j)&&j.discussion?.phase==='debate')
  const id=t?.jobId||j?.id
  bar.hidden=!focusId&&!id
  let html=''
  if(focusId){
   html=`<button class="link" onclick="teamChat.follow()">‹ Tất cả tin</button><span>${esc(turns[0]?.project||'Cuộc họp')}</span>`
  }else if(id){
   html=`<span><i class="live"></i> Đang họp · ${esc(t?.project||j.project)}</span><button class="link" onclick="teamChat.follow('${id}')">Tham gia ${icon('right',15)}</button>`
  }
  if(bar.innerHTML!==html)bar.innerHTML=html
 }
 function meetingControls(){
  const form=$('meetingForm')
  if(!form)return
  const id=focusId||joining,t=id&&byTurn('m_'+id),note=id&&noteFor(id)
  const canPost=t&&active(t)
  const visible=!!(t&&(canPost||note.text||note.sending))
  form.hidden=!visible
  $('chatForm').hidden=!!focusId||visible
  $('chatInvite').hidden=!!focusId||visible
  if(!visible)return
  const field=$('meetingText'),l=t.tasks[note.slot]
  if(field.value!==note.text)field.value=note.text
  field.disabled=note.sending
  $('meetingSubmit').disabled=!canPost||note.sending||!note.text.trim()
  $('meetingCounter').textContent=note.text.length+'/800'
  $('meetingTarget').textContent=(t.room===3?'Phòng B':'Phòng A')+' · '+t.project
  $('meetingLeave').hidden=!!focusId
  $('meetingQuote').innerHTML=l?contextLine('opinion','Trả lời '+l.name,l.output):''
  $('meetingStatus').textContent=note.sending?'Đang gửi góp ý…':!canPost?'Cuộc họp đã dừng hoặc đã chốt. Bản nháp chưa gửi.':
   !ready?'Máy AI đang ngoại tuyến. Góp ý sẽ được lưu để chờ phản hồi.':
   t.status==='reporting'?'Minh đang tổng hợp. Bạn vẫn có thể góp ý trước khi chốt.':'Từng nhân viên sẽ phản biện trước khi Minh chốt.'
 }
 function join(id,slot=null){
  const t=byTurn('m_'+id)
  if(!t||!active(t))return
  const n=noteFor(id)
  if(n.sending)return
  if(slot!==n.slot){n.slot=slot;n.key=''}
  joining=id;controls()
  $('meetingText').focus()
 }
 function leaveMeeting(){
  joining=''
  controls()
 }
 async function contribute(e){
  e.preventDefault()
  const id=focusId||joining,t=byTurn('m_'+id)
  if(!t||!active(t))return
  const n=noteFor(id)
  if(n.sending||!n.text.trim())return
  if(!n.key)n.key=uid()
  const data={id,key:n.key,message:n.text.trim(),slot:n.slot}
  n.sending=true
  ++serial;reading=false
  controls()
  try{
   const updated=await api('meeting',data)
   notes.delete(id)
   const i=turns.findIndex(x=>x.id===t.id)
   if(i>=0)turns[i]=updated
   if(page===4&&i>=0)render(true)
  }catch(err){
   toast(err.message)
  }finally{
   n.sending=false
   if(page===4){controls();await refresh()}
  }
 }
 function participants(){
  const team=byId(project)?.team||[]
  const choices=team.map(n=>String(n*3)).filter(key=>key!=='0'&&staff[key])
  return [...new Set([...choices,'1','2'])].slice(0,2)
 }
 function chooseProject(id){
  project=id
  people=participants()
  if(attachment?.projectId!==id)attachment=null
  controls()
 }
 function controls(){
  if(!$('chatForm'))return
  meetingBar()
  meetingControls()
  $('chatProject').value=project
  $('chatFaces').innerHTML=['0',...people].map(key=>avatar(key,33)).join('')
  $('chatNames').textContent=focusId?'Cuộc họp dự án':joining&&byTurn('m_'+joining)&&!$('meetingForm')?.hidden?'Góp ý trong cuộc họp':'Tin tiếp theo · '+['Minh',...people.map(k=>staff[k].name)].join(', ')
  $('chatInvite').title='Chọn người tham gia · '+$('chatNames').textContent
  for(const key of ['talk','debate'])$('chat-'+key).setAttribute('aria-pressed',String(mode===key))
  $('chatHint').textContent=mode==='debate'?'Lần lượt nêu ý kiến, phản biện và đáp lại. Minh chốt các điểm cần duyệt.':'Mỗi người đọc ý kiến trước khi trả lời. Minh tổng hợp cuối lượt.'
  $('chatContext').innerHTML=(reply?contextLine('reply','Trả lời '+reply.name,reply.text):'')+
    (attachment?contextLine('file',attachment.project,attachment.brief):'')
  $('chatSend').disabled=sending||!message.trim()
  $('chatText').disabled=sending
  $('chatStatus').textContent=!ready?'Đang chờ máy AI kết nối':busy()?'AI đang xử lý thảo luận':''
 }
 function contextLine(kind,title,text){
  return `<div class="chatQuote"><div><b>${esc(title)}</b><span>${esc(text)}</span></div>
   <button type="button" class="square" aria-label="Bỏ trích dẫn" onclick="teamChat.remove('${kind}')">${icon('close',16)}</button></div>`
 }
 function remove(kind){
  if(kind==='opinion'){
   const n=noteFor(focusId||joining)
   if(!n.sending){n.slot=null;n.key=''}
  }else if(kind==='reply')reply=null
  else attachment=null
  controls()
 }
 function invite(){
  modal('Chọn nhân viên AI',`<p>Chọn tối đa 4 người cho lượt này. Minh sẽ đọc và tổng hợp ý kiến của nhóm.</p>
   <div class="chatRoster">${departments.map(([name],i)=>`<section><h3>${badge(i)}${esc(name)}</h3>
   ${[0,1,2].map(n=>i*3+n).filter(Boolean).map(key=>`<label>${avatar(key,32)}<span><b>${esc(staff[key].name)}</b><small>${esc(staff[key].role)}</small></span>
   <input type="checkbox" name="members" value="${key}" ${people.includes(String(key))?'checked':''}></label>`).join('')}</section>`).join('')}</div>
   <div class="chatRosterFoot"><span id="invitedCount"></span><button class="primary" id="inviteSave">Xong</button></div>`,form=>{
   const keys=form.getAll('members')
   people=keys;closeDialog();controls()
  },true)
  function count(){
   const n=$('form').querySelectorAll('input:checked').length,min=mode==='debate'?2:1
   $('invitedCount').textContent=n<min?'Chọn ít nhất '+min+' người':n+'/4 đồng nghiệp'
   $('inviteSave').disabled=n<min||n>4
  }
  $('form').onchange=count;count()
 }
 function pickWork(){
  modal('Chia sẻ công việc',jobs.length?jobs.map(j=>`<button class="list" onclick="teamChat.share('${j.id}')">${icon('report')}<div>${esc(j.project)}<small>${esc(j.brief.slice(0,110))}</small><small>${states[j.status]} · ${date(j.created)}</small></div>${icon('plus')}</button>`).join('')
   :'<p>Bạn có thể đính kèm công việc sau lần giao việc đầu tiên.</p>')
 }
 function share(id){
  const job=jobs.find(j=>j.id===id)
  if(!job)return toast('Không tìm thấy công việc.')
  closeDialog()
  project=priority().some(x=>x.id===job.projectId)?job.projectId:''
  joining='';people=participants();attachment=job;reply=null
  if(!message)message='Mọi người xem giúp phần việc này, còn điểm nào cần sửa và ai có thể phối hợp?'
  if(page!==4||focusId)follow()
  $('chatText').value=message;controls();$('chatText').focus()
 }
 function openWork(id){
  if(jobs.some(j=>j.id===id))openJob(id)
  else toast('Công việc gốc không còn trong danh sách báo cáo.')
 }
 function line(t,i){
  if(i===-1)return {name:'Bạn',output:t.brief}
  if(i===-2)return {...staff[0],role:t.mode==='meeting'?'Kết luận cuộc họp':'Giám đốc · Tổng hợp',output:t.report,at:t.ended}
  return t.tasks[i]
 }
 function answer(id,i){
  const t=byTurn(id),l=line(t,i)
  if(t.mode==='meeting'&&active(t))return join(t.jobId,i>=0&&l.kind!=='owner'?i:null)
  joining=''
  reply={turn:id,slot:i,name:l.name,text:l.output}
  project=priority().some(p=>p.id===t.projectId)?t.projectId:''
  people=[...new Set(t.tasks.map(x=>String(x.id)).filter(key=>key!=='0'&&staff[key]))].slice(0,4)
  if(people.length===1)mode='talk'
  if(!people.length)people=participants()
  if(attachment?.projectId!==project)attachment=null
  if(focusId)follow()
  controls();$('chatText').focus()
 }
 function dispatch(id){
  const t=byTurn(id)
  if(!t?.report)return
  if(draft.trim()&&!confirm('Thay bản nháp giao việc hiện tại bằng kết luận của nhóm?'))return
  draft=('Triển khai nội dung cả nhóm vừa bàn.\n'+t.brief.slice(0,560)+'\n\nKết luận của Minh\n'+t.report).slice(0,2200)
  assignProject(priority().find(p=>p.id===t.projectId)?.id||'')
  $('brief').setSelectionRange(0,0)
 }
 function bubble(t,i){
  const l=line(t,i),mine=i===-1||l.kind==='owner'
  const q=l.kind==='owner'?l.quote:i===-1?t.quote:l.kind==='feedback'?t.tasks[l.ref]:null
  const quoted=q?`<blockquote><b>${esc(q.kind==='owner'?'Bạn':q.name)}</b> ${esc(q.output||q.text)}</blockquote>`:''
  const work=i===-1&&t.attachment
  const shared=work?`<button class="chatWork" onclick="teamChat.openWork('${work.id}')">${icon('report')}<span>${esc(work.project)}<small>${esc(work.brief)}</small></span></button>`:''
  const clock=ms=>new Date(ms).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit'})
  const label=l.kind==='owner'?'Bạn · Góp ý lúc '+clock(l.at):mine?'Bạn · '+date(t.created):l.name+' · '+l.role+(i>=0?' · '+l.dept:'')+(l.at?' · '+clock(l.at):'')
  const kind={proposal:'Đề xuất',challenge:'Phản biện',response:'Hồi đáp',feedback:'Phản biện góp ý'}[l.kind]
  return `<div class="chatLine ${mine?'mine':i===-2?'director':''}">
   ${mine?'':avatar(l.id,36)}<div class="chatBody"><small>${kind?'<b class="speechKind '+l.kind+'">'+kind+'</b>':''}${esc(label)}</small>
    <div class="chatBubble">${quoted}${shared}<div class="pre">${formatted(l.output)}</div></div>
    <button class="chatReply" onclick="teamChat.answer('${t.id}',${i})">${t.mode==='meeting'&&active(t)?mine?(i===-1?'Góp ý trong họp':'Góp ý thêm'):'Trả lời trong họp':'Trả lời'}</button>
    ${i===-2&&t.mode!=='meeting'?`<button class="chatReply" onclick="teamChat.dispatch('${t.id}')">Soạn việc cho Minh</button>`:''}
   </div></div>`
 }
 function renderMeeting(t){
  const speakers=t.tasks.filter(x=>x.kind!=='owner')
  const next=speakers.find(x=>!x.output),count=speakers.filter(x=>x.output).length
  const progress=t.status==='done'?'Đã kết luận':!active(t)?'Đã tạm dừng':next?next.name+(next.kind==='feedback'?' đang phản biện góp ý của bạn…':' đang soạn ý kiến…'):'Minh đang kết luận…'
  const room=t.room===3?'Phòng họp B':'Phòng họp A'
  const members=[...new Map([...speakers,staff[0]].map(x=>[x.id,x.name])).values()]
  return `<article class="chatTurn meetingThread" id="turn-${t.id}">
   <div class="meetingTitle">
    <div>${icon('meeting',20)} ${room} · ${active(t)?'Đang họp':t.status==='done'?'Đã họp':'Tạm dừng'}</div>
    <strong>${esc(t.project)}</strong><small>${esc(members.join(', '))}</small>
    ${!focusId?`<button class="chatReply" onclick="teamChat.follow('${t.jobId}')">Mở riêng cuộc họp</button>`:''}
   </div>
   ${bubble(t,-1)}
   ${t.tasks.map((task,i)=>task.output?bubble(t,i):'').join('')}
   ${t.report?bubble(t,-2):''}
   <div class="chatProgress" role="status">${active(t)?'<i class="live"></i>':''}${esc(progress)} · ${count}/${speakers.length} ý kiến
    ${active(t)&&!focusId?`<button class="chatReply" onclick="teamChat.join('${t.jobId}')">Góp ý trong họp</button>`:''}
    <button class="chatReply" onclick="teamChat.openWork('${t.jobId}')">Xem công việc</button>
   </div>
  </article>`
 }
 function renderTurn(t){
  if(t.mode==='meeting')return renderMeeting(t)
  const next=t.tasks.find(x=>!x.output)
  const progress=t.status==='running'&&next?next.name+' đang soạn phản hồi…':t.status==='reporting'?'Minh đang tổng hợp…':t.status==='planning'?'Nhóm đang đọc tin…':t.status==='queued'?'Đang chờ AI…':t.status==='failed'?'Phản hồi bị gián đoạn':t.status==='stopped'?'Đã dừng':''
  const action=(op,label)=>`<button class="chatReply" onclick="teamChat.act('${t.id}','${op}')">${label}</button>`
  return `<article class="chatTurn" id="turn-${t.id}">
   <div class="chatTopic">${esc(t.project)} · ${t.mode==='debate'?'Tranh luận':'Trao đổi'}</div>
   ${bubble(t,-1)}
   ${t.tasks.map((task,i)=>task.output?bubble(t,i):'').join('')}
   ${t.report?bubble(t,-2):''}
   <div class="chatProgress">${active(t)?'<i class="live"></i>':''}${esc(progress)}
   ${active(t)?action('stop','Dừng'):(t.status==='done'?'':action('retry','Thử lại'))+action('delete','Xóa lượt')}</div>
  </article>`
 }
 const starter=['Nên thử mẫu in 3D nào trước để tiết kiệm vật liệu?','Tranh luận về việc quay video ngắn hay chụp bộ ảnh sản phẩm trước.']
 function render(scroll=false,older=false){
  const log=$('chatLog')
  if(!log)return
  const nearEnd=log.scrollHeight-log.clientHeight-log.scrollTop<90,top=log.scrollTop,height=log.scrollHeight
  log.innerHTML=(more?'<button class="link chatOlder" onclick="teamChat.refresh(true)">Xem tin cũ hơn</button>':'')+
   (turns.length?turns.map(renderTurn).join(''):`<div class="chatEmpty">
     <div>${[1,0,2].map(id=>avatar(id,55)).join('')}</div>
     <h2>Cả nhóm cùng bàn</h2>
     <p>Chọn đồng nghiệp và chia sẻ câu hỏi hoặc công việc bạn muốn cả nhóm góp ý.</p>
     ${starter.map((s,i)=>`<button class="outline" onclick="teamChat.example(${i})">${esc(s)}</button>`).join('')}</div>`)
  log.scrollTop=older?top+log.scrollHeight-height:scroll||nearEnd?log.scrollHeight:top
  controls()
 }
 function example(i){
  if(message.trim()&&!confirm('Thay tin nhắn đang soạn bằng gợi ý này?'))return
  message=starter[i];mode=i?'debate':'talk';people=i?['24','28']:['3','6']
  $('chatText').value=message;controls();$('chatText').focus()
 }
 async function refresh(older=false){
  if(page!==4||reading||sending||notes.get(focusId||joining)?.sending)return
  if(older&&(!turns.length||!more))return
  const seq=++serial
  reading=true
  try{
   const data=await api('chat'+(focusId?'?meeting='+focusId:older?'?before='+turns[0].id:''))
   if(seq!==serial||page!==4)return
   const first=!loaded
   if(older){
    turns=[...data.turns,...turns];more=data.more
   }else{
    const firstId=data.turns[0]?.id,idx=turns.findIndex(t=>t.id===firstId)
    const keep=data.more&&idx>0?turns.slice(0,idx):[]
    if(!keep.length)more=data.more
    const next=[...keep,...data.turns]
    if(!first&&JSON.stringify(next)===JSON.stringify(turns)){controls();return}
    turns=next
   }
   loaded=true
   render(first,older)
  }catch(e){
   if(seq!==serial||page!==4)return
   if(focusId&&e.status===404){follow();toast(e.message);return}
   const status=$(focusId?'chatNames':'chatStatus')
   if(status)status.textContent='Đang chờ kết nối lại…'
   if(!loaded&&$('chatLog'))$('chatLog').innerHTML='<button class="outline chatOlder" onclick="teamChat.refresh()">Tải lại tin nhắn</button>'
  }finally{if(seq===serial)reading=false}
 }
 async function send(e){
  e.preventDefault()
  if(sending||focusId||$('chatForm').hidden||!message.trim())return
  if(mode==='debate'&&people.length<2){invite();return}
  const data={message,mode,projectId:project,people,shareId:attachment?.id,reply:reply&&{turn:reply.turn,slot:reply.slot}}
  sending=true;reading=false;++serial;controls()
  try{
   await saving
   const t=await api('chat',data)
   turns.push(t);message='';attachment=reply=null
   if($('chatText'))$('chatText').value=''
   render(true)
  }catch(error){toast(error.message)}
  finally{sending=false;controls()}
 }
 async function act(id,action){
  if(action==='delete'&&!confirm('Xóa tin nhắn này cùng các phản hồi trong lượt?'))return
  try{
   await api(action,{id})
   if(action==='delete'){
    turns=turns.filter(t=>t.id!==id)
    if(reply?.turn===id)reply=null
    render()
   }
   await refresh()
  }catch(e){toast(e.message)}
 }
 function open(){
  ++serial;reading=false
  if(requested!==focusId){
   const current=requested&&byTurn('m_'+requested)
   turns=current?[current]:[];loaded=!!current;more=false
  }
  focusId=requested;requested=''
  if(project&&!priority().some(p=>p.id===project))project=''
  $('page').innerHTML=`<section class="chatRoom">
   <div class="chatHead row between">
    <div><h1>Chat chung</h1><small id="chatNames"></small></div>
    <button id="chatInvite" ${focusId?'hidden':''} class="outline" onclick="teamChat.invite()"><span id="chatFaces"></span>${icon('users')} Chọn nhân viên</button>
   </div>
   <div id="chatMeeting" hidden></div>
   <div id="chatLog" role="log" aria-label="Tin nhắn nhóm" aria-live="off">Đang tải cuộc trò chuyện…</div>
   <form id="meetingForm" hidden>
    <div class="meetingTo"><span>${icon('meeting',17)} <b id="meetingTarget"></b></span>
     <button type="button" id="meetingLeave" class="link" onclick="teamChat.leaveMeeting()">Nhắn nhóm</button></div>
    <div id="meetingQuote"></div>
    <div class="chatInput"><textarea id="meetingText" aria-label="Góp ý trong cuộc họp" maxlength="800" rows="2" placeholder="Góp ý để nhóm phản biện…"></textarea>
    <button id="meetingSubmit" class="primary" type="submit" aria-label="Gửi góp ý" title="Gửi góp ý">${icon('send',21)}</button></div>
    <div class="chatFoot"><small id="meetingStatus" role="status"></small><small id="meetingCounter"></small></div>
   </form>
   <form id="chatForm" ${focusId?'hidden':''}>
    <div class="chatOptions">
     <select id="chatProject" aria-label="Dự án thảo luận">${opts([{name:'Việc chung',id:''},...priority()],project)}</select>
     <div class="chatModes"><button type="button" id="chat-talk">Trao đổi</button><button type="button" id="chat-debate">Tranh luận</button></div>
     <button id="chatAttach" class="link" type="button" onclick="teamChat.pickWork()">${icon('clip',17)} Chia sẻ việc</button>
    </div>
    <div id="chatContext"></div>
    <div class="chatInput"><textarea id="chatText" aria-label="Nhắn vào nhóm" maxlength="1800" rows="2" placeholder="Nhắn cho nhóm…">${esc(message)}</textarea>
    <button id="chatSend" class="primary" type="submit" aria-label="Gửi tin nhắn" title="Gửi tin nhắn">${icon('send',21)}</button></div>
    <div class="chatFoot"><small id="chatHint"></small><small id="chatStatus" role="status"></small></div>
   </form>
  </section>`
  if($('meetingForm')){
   $('meetingForm').onsubmit=contribute
   $('meetingText').oninput=e=>{
    const n=noteFor(focusId||joining)
    n.text=e.target.value;n.key=''
    meetingControls()
   }
   $('meetingText').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches)contribute(e)}
  }
  $('chatForm').onsubmit=send
  $('chatProject').onchange=e=>chooseProject(e.target.value)
  for(const key of ['talk','debate'])$('chat-'+key).onclick=()=>{mode=key;controls();if(mode==='debate'&&people.length<2)invite()}
  $('chatText').oninput=e=>{message=e.target.value;$('chatSend').disabled=sending||!message.trim()}
  $('chatText').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&matchMedia('(pointer:fine)').matches)send(e)}
  if(loaded||turns.length)render(true)
  controls();refresh()
 }
 return {open,refresh,follow,live,join,leaveMeeting,invite,answer,remove,share,pickWork,openWork,dispatch,act,example,busy}
})()
