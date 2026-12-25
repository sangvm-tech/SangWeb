// A discussion shares the existing leased AI queue. The reserved c_ prefix
// keeps it separate from assignments, downloads and office animations.
const chatId=/^c_[a-f0-9]{32}$/
function publicTurn(row){
 if(!chatId.test(row.id))return meetingTurn(JSON.parse(row.payload),row.status)
 const {id,created,project,projectId,brief,mode,attachment,quote,tasks,report,error}=JSON.parse(row.payload)
 const speakers=tasks.map(({id,name,role,dept,output})=>({id,name,role,dept,output}))
 return {id,created,project,projectId,brief,mode,attachment,quote,tasks:speakers,report,error,status:row.status}
}
async function readChat(db,owner,url){
 const before=url.searchParams.get('before'),meeting=url.searchParams.get('meeting')
 if(meeting){
  if(!/^[a-f0-9]{32}$/.test(meeting)||before)return fail()
  const row=await db.prepare('SELECT payload,status FROM assignments WHERE owner=? AND id=?').bind(owner,meeting).first()
  const j=row&&JSON.parse(row.payload)
  if(!j?.meetingChat?.created)return fail(404,'Không tìm thấy cuộc họp.')
  return json({turns:[meetingTurn(j,row.status)],more:false})
 }
 if(before&&!chatId.test(before)&&!meetingId.test(before))return fail()
 const cursor=meetingId.test(before)?before.slice(2):before
 const older=before?' AND rowid<(SELECT rowid FROM assignments WHERE id=? AND owner=?)':''
 const q=db.prepare("SELECT id,payload,status FROM assignments WHERE owner=? AND (id GLOB 'c_*' OR json_extract(payload,'$.meetingChat.created') IS NOT NULL)"+older+" ORDER BY rowid DESC LIMIT 21")
 const rows=(await q.bind(...(before?[owner,cursor,owner]:[owner])).all()).results
 return json({turns:rows.slice(0,20).map(publicTurn).reverse(),more:rows.length>20})
}
function participant(key,extra){
 if(typeof key!=='string'||!/^[1-9]\d?$/.test(key))return null
 if(config.staff[key])return config.staff[key]
 const room=extra[Math.floor(+key/3)-12],n=+key%3
 if(!room)return null
 const role=['Trưởng phòng','Chuyên viên','Kiểm duyệt'][n]
 return {id:key,name:['Nhật','Tú','Hoa'][n],role,dept:room.name,skill:role+' phụ trách '+room.skill}
}
function chatTasks(people,debate){
 const reply='Viết một tin nhắn 40–70 từ trong nhóm, theo chuyên môn của bạn. Nói trực tiếp, không ghi tên ở đầu tin, không tự viết lời người khác. '
 const tasks=people.map((person,i)=>{
  let ask
  if(!i)ask='Đưa ra một đề xuất cụ thể cho câu hỏi mới nhất. Nêu cơ sở và việc bạn có thể phụ trách.'
  else if(debate)ask='Đọc các ý kiến trước, gọi tên đồng nghiệp và phản biện một điểm có rủi ro. Đề xuất phương án khác hoặc cách kiểm chứng. Không bịa bất đồng.'
  else ask='Đọc tin của đồng nghiệp, gọi tên người bạn đang phản hồi. Bổ sung một góc nhìn khác và nói rõ phần việc cần phối hợp, không nhắc lại ý trước.'
  return {...person,output:'',task:reply+ask}
 })
 if(debate)tasks.push({...people[0],output:'',task:reply+'Bạn là người mở đầu. Trả lời phản biện vừa nhận, nêu điều bạn giữ hoặc đổi và bước thử tiếp theo.'})
 return tasks
}
async function sendChat(db,owner,d,now){
 if(!ok(d.message,1800)||!d.message.trim()||!ok(d.projectId,70)||!['talk','debate'].includes(d.mode))return fail()
 const debate=d.mode==='debate'
 if(!Array.isArray(d.people)||d.people.length<(debate?2:1)||d.people.length>4||new Set(d.people).size!==d.people.length)return fail(400,'Chọn từ '+(debate?2:1)+' đến 4 đồng nghiệp khác nhau.')
 const state=await db.prepare('SELECT data FROM office_state WHERE owner=?').bind(owner).first()
 const {projects,extra}=state?JSON.parse(state.data):{projects:config.projects,extra:[]}
 const people=d.people.map(key=>participant(key,extra))
 if(people.some(person=>!person))return fail(400,'Hãy chọn lại thành viên trong danh sách.')
 const project=projects.find(p=>p.id===d.projectId)
 if(d.projectId&&(!project||project.park))return fail(400,'Chọn dự án đang hoạt động.')
 let attachment=null,quote=null,source=''
 const get=async key=>{
  const row=await db.prepare('SELECT payload FROM assignments WHERE id=? AND owner=?').bind(key,owner).first()
  return row?JSON.parse(row.payload):null
 }
 if(d.shareId){
  if(typeof d.shareId!=='string'||!/^[a-f0-9]{32}$/.test(d.shareId))return fail()
  const work=await get(d.shareId)
  if(!work)return fail(404,'Việc được chia sẻ không còn trong danh sách.')
  attachment={id:work.id,project:work.project,brief:work.brief.slice(0,180)}
  const result=work.report||work.tasks.filter(t=>t.output).map(t=>t.name+' — '+t.output.slice(0,180)).join('\n')
  source='Việc chia sẻ — '+work.project+' · '+work.brief.slice(0,280)+'\n'+result.slice(0,450)
 }
 if(d.reply){
  const {turn,slot}=d.reply
  if(typeof turn!=='string'||(!chatId.test(turn)&&!meetingId.test(turn))||!Number.isInteger(slot))return fail()
  const meeting=meetingId.test(turn)
  const src=await get(meeting?turn.slice(2):turn)
  const other=meeting?(src?.meetingChat?.created?meetingTurn(src,src.status):null):src
  if(!other)return fail(404,'Tin nhắn gốc không còn trong nhóm.')
  const line=slot===-1?{name:'Chủ dự án',output:other.brief}:slot===-2?{name:'Minh',output:other.report}:other.tasks[slot]
  if(!line?.output)return fail()
  quote={name:line.name,text:line.output.slice(0,430)}
 }
 const notes=[quote&&'Đang trả lời '+quote.name+' — '+quote.text,source,project?.notes?.slice(0,240)].filter(Boolean).join('\n')
 const job={id:'c_'+id(),created:now,mode:d.mode,project:project?.name||'Chat chung',projectId:d.projectId,
  brief:d.message.trim(),person:'0',notes,extra,departments:[],attachment,quote,
  status:'queued',tasks:chatTasks(people,debate),report:'',error:''}
 const payload=JSON.stringify(job)
 await db.prepare('INSERT INTO assignments (id,owner,created,status,payload,updated) VALUES(?,?,?,?,?,?)').bind(job.id,owner,now,'queued',payload,now).run()
 return json(publicTurn({id:job.id,payload,status:'queued'}),201)
}

// Read history at claim time, after earlier queued messages have answers.
// Never include a different owner's messages or messages from a future turn.
async function prepareChat(db,owner,job){
 const rows=await db.prepare("SELECT payload FROM assignments WHERE owner=? AND id GLOB 'c_*' AND rowid<(SELECT rowid FROM assignments WHERE id=?) AND json_extract(payload,'$.projectId')=? ORDER BY rowid DESC LIMIT 2").bind(owner,job.id,job.projectId).all()
 const history=rows.results.map(row=>{
  const j=JSON.parse(row.payload)
  const last=j.tasks.filter(t=>t.output).at(-1)
  return 'Chủ dự án — '+j.brief.slice(0,130)+'\n'+(j.report?'Minh — '+j.report.slice(0,275):last?last.name+' — '+last.output.slice(0,170):'')
 }).reverse().join('\n')
 job.notes=[job.notes,history&&'Tin trước trong nhóm\n'+history].filter(Boolean).join('\n').slice(0,1600)
 job.brief='Thảo luận nội bộ, không thực hiện thao tác bên ngoài. Minh chốt điểm thống nhất, điều còn tranh luận và việc cần chủ dự án duyệt.\nTin mới nhất — '+job.brief
 return job
}
