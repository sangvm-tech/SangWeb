// One assignment owns the room, transcript, decisions and actual deliverables.
// Resuming a lease skips the messages the model has already produced.
const meetingId=/^m_[a-f0-9]{32}$/
function meetingTurns(job){
 const tasks=[...new Map(job.tasks.map(t=>[String(t.id),t])).values()]
 const lead=tasks[0].name
 const reply='Viết một tin nhắn họp 40–65 từ, xưng mình, không tiêu đề, không đóng vai người khác. '
 function speaker(t,kind,ask){
  const {id,name,role,dept,skill}=t
  const scope=t.task?' Phần bạn phụ trách sau cuộc họp: '+t.task:''
  return {id,name,role,dept,skill,kind,task:reply+ask+scope,output:''}
 }
 const turns=[speaker(tasks[0],'proposal','Đưa ra một phương án cụ thể cho dự án, nêu lý do và một điểm muốn nhóm góp ý.')]
 const critics=tasks.length===1?[config.staff['0']]:tasks.slice(1)
 for(const t of critics){
  turns.push(speaker(t,'challenge','Đọc ý kiến trước. Gọi tên đồng nghiệp, phản biện một chi tiết cụ thể trong đề xuất của '+lead+' từ chuyên môn của bạn. Nêu rủi ro và cách thay thế hoặc kiểm chứng. Tránh lặp ý và không bịa dữ liệu.'))
 }
 turns.push(speaker(tasks[0],'response','Bạn đã mở đầu. Trả lời trực tiếp phản biện của '+critics.map(t=>t.name).join(', ')+'. Nêu rõ sẽ sửa hay giữ điểm nào, lý do và cách kiểm tra trước khi làm.'))
 return turns
}
// Owner messages are already-complete transcript entries. The model can read
// them but the runner skips them. Completed slots never move, even on retry.
function addOpinion(j,d,now){
 const m=j.meetingChat,list=m.turns
 const at=list.findIndex(t=>!t.output),slot=at<0?list.length:at
 const target=d.slot==null?null:list[d.slot]
 if(d.slot!=null&&(!target?.output||target.kind==='owner'))return false
 const quote=target?{name:target.name,text:target.output.slice(0,400)}:undefined
 const opinion={kind:'owner',id:'0',name:'Chủ dự án',role:'Góp ý',dept:'',key:d.key,at:now,quote,
  task:'Góp ý trong cuộc họp'+(quote?' về ý của '+quote.name+' — '+quote.text:''),
  output:d.message.trim()}
 list.splice(slot,0,opinion)
 // Keep earlier questions in order. The quoted colleague speaks first.
 const people=[...new Map(j.tasks.map(t=>[t.id,t])).values()]
 if(target)people.sort((a,b)=>Number(b.id===target.id)-Number(a.id===target.id))
 const responses=people.map(({id,name,role,dept,skill,task},i)=>({
  id,name,role,dept,skill,kind:'feedback',ref:slot,output:'',
  task:'Trả lời trực tiếp chủ dự án về góp ý sau, trong 40–70 từ. '+
   'Phần bạn phụ trách: '+task+'\n'+opinion.task+'\n«'+opinion.output+'»\n'+
   (i?'Đọc phản hồi trước. Không lặp lại phương án, số liệu hay cách thử đã nêu. '+[
    'Nêu một điều kiện có thể làm phương án thất bại và phương án dự phòng.',
    'Hãy đề xuất cách triển khai khác hẳn, mô tả thao tác cụ thể theo chuyên môn.',
    'Hãy nêu tiêu chí nghiệm thu và cách kiểm tra sáng kiến này.',
    'Đánh giá ảnh hưởng đến nguồn lực và tiến độ.',
    'Chỉ ra phần phụ thuộc giữa các khâu và cách phối hợp.',
    'Xem xét trải nghiệm của người dùng cuối và điểm dễ hiểu nhầm.'
   ][i%6]:'Nêu điểm hợp lý, rủi ro lớn nhất và điều bạn đề xuất thay đổi.')+
   ' Chỉ phân tích từ góc nhìn '+role+'. Nêu ví dụ sát dự án, không bịa kết quả.'
 }))
 let insert=slot+1
 while(list[insert]?.kind==='feedback')insert++
 list.splice(insert,0,...responses)
 return true
}
async function contribute(db,owner,d,now){
 if(!ok(d.id,32)||!/^[a-f0-9]{32}$/.test(d.id)||!ok(d.key,64)||!/^[a-f0-9]{32,64}$/.test(d.key)||
    !ok(d.message,800)||!d.message.trim()||(d.slot!=null&&(!Number.isInteger(d.slot)||d.slot<0)))return fail()
 for(let n=0;n<4;n++){
  const row=await db.prepare('SELECT payload,status,updated FROM assignments WHERE id=? AND owner=?').bind(d.id,owner).first()
  if(!row)return fail(404,'Không tìm thấy cuộc họp.')
  const j=JSON.parse(row.payload),m=j.meetingChat
  const prior=m?.turns?.find(t=>t.kind==='owner'&&t.key===d.key)
  if(prior)return prior.output===d.message.trim()?json(meetingTurn(j,row.status)):fail(409,'Mã gửi đã được dùng.')
  if(m?.phase!=='debate'||!active.includes(row.status))return fail(409,'Cuộc họp đã dừng hoặc đã chốt. Góp ý chưa được gửi.')
  if(!addOpinion(j,d,now))return fail(400,'Hãy chọn lại tin nhắn cần phản hồi.')
  j.status='queued'
  const payload=JSON.stringify(j)
  if(new TextEncoder().encode(payload).length>1500000)return fail(413,'Cuộc họp đã quá dài để nhận thêm ý kiến.')
  // Invalidate any in-flight draft or summary in the same commit. If the
  // runner just wrote a line, reload it before adding the owner's message.
  const write=await db.prepare("UPDATE assignments SET payload=?,updated=?,status='queued',lease=NULL WHERE id=? AND owner=? AND status=? AND updated=?")
   .bind(payload,Math.max(now,row.updated+1),d.id,owner,row.status,row.updated).run()
  if(write.meta.changes)return json(meetingTurn(j,'queued'),201)
 }
 return fail(409,'Nội dung vừa thay đổi. Hãy gửi lại góp ý.')
}
function runnerJob({meetingChat:m,...job}){
 if(m?.phase==='debate')job.tasks=m.turns
 if(m?.phase==='work'){
  // Preserve every character of the owner's instructions. Put the decision in
  // the runner's copy only, keeping the assigned tasks as originally written.
  const decision='\nKết luận cuộc họp để tham khảo khi làm việc, ưu tiên yêu cầu gốc:\n'+m.summary
  if(job.notes.length+decision.length<=1600)job.notes+=decision
  else job.tasks=job.tasks.map(t=>({...t,task:t.task+decision}))
 }
 return job
}
function publicJob({extra,departments,meetingChat:m,...job}){
 if(m?.created){
  const next=m.turns.find(x=>!x.output)
  if(active.includes(job.status)&&['queued','planning'].includes(job.status))job.status='running'
  const speeches=m.turns.filter(x=>x.kind!=='owner')
  job.discussion={phase:m.phase,complete:speeches.filter(x=>x.output).length,total:speeches.length,
   speaker:next?.id||'0',kind:next?.kind||'summary'}
 }
 return job
}
function meetingTurn(j,status){
 const m=j.meetingChat
 const tasks=m.turns.map(({id,name,role,dept,output,kind,at,quote,ref})=>({id,name,role,dept,output,kind,at,quote,ref}))
 return {id:'m_'+j.id,jobId:j.id,mode:'meeting',room:j.meetingRoom,created:m.created,ended:m.ended,
  project:j.project,projectId:j.projectId,brief:j.brief,tasks,report:m.summary||'',
  status:m.phase==='work'?'done':active.includes(status)?tasks.every(t=>t.output)?'reporting':'running':status}
}
async function recordResult(db,d,now){
 const row=await db.prepare('SELECT payload,updated FROM assignments WHERE id=? AND lease=?').bind(d.id,d.lease).first()
 if(!row)return fail(409,'Lượt này đã dừng.')
 const j=JSON.parse(row.payload),m=j.meetingChat
 const debate=m?.phase==='debate'
 if(!['running','reporting','done','failed'].includes(d.status)||!Array.isArray(d.tasks)||d.tasks.length>(debate?m.turns.length:6)||
     !d.tasks.every(x=>x&&/^\d{1,2}$/.test(x.id)&&typeof x.output==='string'))return fail()
 let status=d.status,renew=false
 j.error=d.error||''
 if(m?.phase==='plan'&&status==='running'&&d.tasks.length){
  // The runner sends the plan before starting any work. Retire this lease so
  // its next poll claims the same assignment with only the meeting agenda.
  j.tasks=d.tasks
  Object.assign(m,{phase:'debate',created:now,turns:meetingTurns(j)})
  status='queued'
  renew=true
 }else if(m?.created){
  const list=debate?m.turns:j.tasks
  if(d.tasks.length!==list.length||list.some((x,i)=>x.id!==d.tasks[i].id))return fail()
  for(const [i,t] of list.entries()){
   if(t.output&&t.output!==d.tasks[i].output)return fail(409)
   if(debate&&i&&!list[i-1].output&&d.tasks[i].output)return fail()
   if(!t.output&&d.tasks[i].output){
    t.output=d.tasks[i].output
    if(debate)t.at=now
   }
  }
  if(debate&&['reporting','done'].includes(status)&&list.some(x=>!x.output))return fail(409,'Cần phản hồi đủ ý kiến trước khi chốt.')
  if(status==='done'&&(!d.report||list.some(x=>!x.output)))return fail()
  if(debate){
   if(status==='done'){
    Object.assign(m,{phase:'work',summary:d.report,ended:now})
    status='queued'
   }
  }else j.report=d.report||''
 }else{
  j.tasks=d.tasks
  j.report=d.report||''
 }
 j.status=status
 const lease=['planning','running','reporting'].includes(status)?d.lease:null
 const change=await db.prepare('UPDATE assignments SET payload=?,status=?,updated=?,lease=? WHERE id=? AND lease=? AND updated=?')
  .bind(JSON.stringify(j),status,Math.max(now,row.updated+1),lease,d.id,d.lease,row.updated).run()
 if(!change.meta.changes)return fail(409)
 return renew?fail(409,'Đã chuyển phân công sang lượt họp.'):json({ok:true})
}
