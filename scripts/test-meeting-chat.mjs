import {readFileSync} from 'node:fs'
import {createContext,runInContext} from 'node:vm'
import assert from 'node:assert/strict'

// Simulate the runner's real lease protocol on an isolated SQLite database.
// No credentials or connections to a live office are needed.
export async function testMeetingChat(call,db){
 const config=JSON.parse(readFileSync('worker/office.json','utf8'))
 const service=createContext({config,crypto,Response})
 for(const module of ['chat','meeting-chat','index']){
  runInContext(readFileSync('worker/'+module+'.js','utf8').split('export default')[0],service)
 }
 let clock=Date.now()
 const run=(path,data)=>service.runQueue(db,'/runner/'+path,data,++clock)
 const claim=async()=>await (await run('poll',{})).json()
 const send=async({lease,job},status='running',report='',expect=200)=>{
  const response=await run('result',{id:job.id,lease,tasks:job.tasks,report,status})
  assert.equal(response.status,expect)
 }
 const get=async(path='chat',user='owner')=>(await call('api/'+path,null,user)).json()
 const input={project:'Video',projectId:'video',brief:'Chọn góc quay.',extra:[{name:'QA',skill:'Kiểm thử'}],person:'0',departments:[],notes:'Dữ liệu gốc'}
 const add=async options=>(await call('api/jobs',{...input,...options})).json()
 const tasks=ids=>ids.map(id=>({...service.participant(id,input.extra),task:'Việc '+id,output:''}))
 const j=await add()
 assert.equal(j.meetingChat,undefined)
 assert.equal((await get()).turns.length,0)
 const plan=await claim()
 assert.equal(plan.job.id,j.id)
 plan.job.tasks=tasks(['24','25'])
 await send(plan,'running','',409)
 await send(plan,'running','',409)
 const debate=await claim()
 assert.equal(debate.job.id,j.id)
 assert.deepEqual(debate.job.tasks.map(t=>t.id),['24','25','24'])
 assert.match(debate.job.tasks[1].task,/phản biện/)
 assert.match(debate.job.tasks[1].task,/Việc 25/)
 assert.match(debate.job.tasks[2].task,/Trả lời/)
 await send(debate)
 const turn=(await get()).turns[0]
 assert.equal(turn.mode,'meeting')
 assert.equal(turn.room,2)
 assert.equal(turn.id,'m_'+j.id)
 assert.equal(turn.tasks[0].task,undefined)
 assert.equal(turn.tasks[0].skill,undefined)
 assert.deepEqual((await get('chat', 'other')).turns,[])
 assert.equal((await call('api/chat?meeting='+j.id,null,'other')).status,404)
 debate.job.tasks[0].output='Đề xuất quay gần <script>.'
 await send(debate)
 const partial=(await get('chat?meeting='+j.id)).turns[0]
 assert.ok(partial.tasks[0].at)
 assert.equal(partial.tasks[0].output,debate.job.tasks[0].output)
 assert.equal(partial.tasks[1].output,'')
 const [live]=await get('jobs')
 assert.equal(live.status,'running')
 assert.equal(live.discussion.speaker,'25')
 assert.equal(live.tasks.length,2)
 assert.ok(live.tasks.every(x=>!x.output))
 assert.equal((await call('api/stop',{id:j.id})).status,200)
 assert.equal((await get()).turns[0].status,'stopped')
 await send(debate,'running','',409)
 assert.deepEqual(await claim(),{})
 assert.equal((await call('api/retry',{id:j.id})).status,200)
 const resume=await claim()
 assert.equal(resume.job.tasks[0].output,partial.tasks[0].output)
 assert.equal(resume.job.tasks[0].at,partial.tasks[0].at)
 resume.job.tasks[1].output='Cần kiểm tra bóng đổ.'
 await send(resume)
 assert.equal((await get('jobs'))[0].discussion.kind,'response')
 resume.job.tasks[2].output='Thử góc nghiêng.'
 await send(resume,'reporting')
 assert.equal((await get()).turns[0].status,'reporting')
 await send(resume,'done','Chốt quay nghiêng.')
 await send(resume,'done','Chốt quay nghiêng.',409)
 const work=await claim()
 assert.equal(work.job.tasks.length,2)
 assert.equal(work.job.tasks[0].task,'Việc 24')
 assert.ok(work.job.tasks.every(t=>!t.output))
 assert.match(work.job.notes,/Chốt quay nghiêng/)
 assert.match(work.job.notes,/Dữ liệu gốc/)
 const closed=(await get()).turns[0]
 assert.equal(closed.status,'done')
 assert.equal(closed.report,'Chốt quay nghiêng.')
 assert.equal((await get('jobs'))[0].report,'')
 work.job.tasks[0].output='Bản thảo kịch bản'
 await send(work)
 work.job.tasks[1].output='Bản thảo góc quay'
 await send(work,'reporting')
 await send(work,'done','Báo cáo cuối.')
 const [final]=await get('jobs')
 assert.equal(final.notes,input.notes)
 assert.equal(final.report,'Báo cáo cuối.')
 assert.equal(final.tasks.length,2)
 assert.deepEqual((await get()).turns,[closed])
 await testUI(config,final,partial,closed)
 const solo=await add({notes:'x'.repeat(1600)})
 const soloPlan=await claim()
 soloPlan.job.tasks=tasks(['36'])
 await send(soloPlan,'running','',409)
 const soloDebate=await claim()
 assert.deepEqual(soloDebate.job.tasks.map(t=>t.id),['36','0','36'])
 assert.equal((await get('chat?before=m_'+solo.id)).turns[0].jobId,j.id)
 for(const t of soloDebate.job.tasks)t.output='Ý kiến '+t.id
 await send(soloDebate,'done','Chốt thử')
 const soloWork=await claim()
 assert.equal(soloWork.job.notes.length,1600)
 assert.match(soloWork.job.tasks[0].task,/Chốt thử/)
 soloWork.job.tasks[0].output='Thử'
 await send(soloWork,'done','Đã thử')
 assert.equal((await get('jobs')).find(t=>t.id===solo.id).tasks[0].task,'Việc 36')
 const six=await add()
 const large=await claim()
 large.job.tasks=tasks(['3','6','21','24','25','37'])
 await send(large,'running','',409)
 const all=await claim()
 assert.equal(all.job.tasks.length,7)
 await send(all)
 all.job.tasks[0].output='Mẫu A'
 await send(all,'failed')
 assert.equal((await get('chat?meeting='+six.id)).turns[0].status,'failed')
 const reply={projectId:'video',people:['25'],message:'Kiểm tra lại nhé',mode:'talk',reply:{turn:closed.id,slot:1}}
 assert.equal((await call('api/chat',reply,'other')).status,404)
 assert.equal((await (await call('api/chat',reply)).json()).quote.text,'Cần kiểm tra bóng đổ.')
 const ordinary=await claim()
 assert.equal(ordinary.job.mode,'talk')
 assert.match(ordinary.job.notes,/bóng đổ/)
 ordinary.job.tasks[0].output='Đã ghi nhận'
 await send(ordinary,'done','Tổng hợp')
 assert.equal((await call('api/delete',{id:j.id})).status,200)
 assert.equal((await call('api/chat?meeting='+j.id)).status,404)
 for(const args of [{person:'4'},{projectId:''}]){
  const direct=await add(args),item=await claim()
  assert.equal(item.job.id,direct.id)
  item.job.tasks=tasks(['4'])
  await send(item)
  item.job.tasks[0].output='Kết quả'
  await send(item,'done','Xong')
  assert.equal((await call('api/chat?meeting='+direct.id)).status,404)
 }
 // Real-time contributions interrupt the current lease, including a report
 // already in progress, without replacing earlier utterances or final work.
 const fresh=await add(),p=await claim()
 p.job.tasks=tasks(['24','25'])
 await send(p,'running','',409)
 const started=await claim()
 started.job.tasks[0].output='Thử ánh sáng bên hông'
 await send(started)
 const op={id:fresh.id,key:'a'.repeat(48),message:'Để logo trong tám giây được không?',slot:0}
 const post=(patch={},owner='owner')=>call('api/meeting',{...op,...patch},owner)
 assert.equal((await post({},'')).status,401)
 assert.equal((await post({},'other')).status,404)
 assert.equal((await post({slot:2})).status,400)
 for(const bad of [{message:'  '},{message:'x'.repeat(801)},{key:'no'},{id:'?'}])assert.equal((await post(bad)).status,400)
 const delivered=await post()
 assert.equal(delivered.status,201)
 const view=await delivered.json()
 assert.equal(view.tasks[1].kind,'owner')
 assert.equal(view.tasks[1].quote.text,started.job.tasks[0].output)
 assert.equal(view.tasks[1].key,undefined)
 assert.equal(view.tasks[2].ref,1)
 assert.equal((await post()).status,200)
 assert.equal((await post({message:'Khác'})).status,409)
 started.job.tasks[1].output='Lượt cũ'
 await send(started,'running','',409)
 const after=await claim()
 assert.equal(after.job.id,fresh.id)
 assert.equal(after.job.tasks[1].output,op.message)
 assert.deepEqual(after.job.tasks.slice(2,4).map(x=>x.id),['24','25'])
 assert.ok(after.job.tasks.slice(2,4).every(t=>t.task.includes(op.message)))
 assert.equal(after.job.tasks[4].output,'')
 await send(after,'done','Chốt quá sớm',409)
 for(const t of after.job.tasks)if(!t.output)t.output='Ý kiến '+t.name
 await send(after,'reporting')
 const again={key:'b'.repeat(48),slot:3,message:'Có cách nào tiết kiệm hơn?'}
 assert.equal((await post(again)).status,201)
 await send(after,'done','Bản chốt cũ',409)
 const second=await claim()
 assert.equal(second.job.tasks.length,9)
 assert.deepEqual(second.job.tasks.slice(7).map(x=>x.id),['25','24'])
 assert.equal(second.job.tasks[6].output,again.message)
 second.job.tasks[7].output='Thử ánh sáng cửa sổ'
 await send(second)
 const lastMessage={key:'c'.repeat(48),slot:null,message:'Chỉ có một máy quay.'}
 assert.equal((await post(lastMessage)).status,201)
 const third=await claim()
 assert.equal(third.job.tasks[7].output,'Thử ánh sáng cửa sổ')
 assert.equal(third.job.tasks[8].kind,'owner')
 assert.equal(third.job.tasks[9].ref,6)
 assert.equal(third.job.tasks[10].ref,8)
 assert.equal(third.job.tasks.filter(t=>t.kind==='owner').length,3)
 assert.equal(third.job.tasks.filter(t=>t.kind==='feedback').length,6)
 for(const t of third.job.tasks)if(!t.output)t.output='Cách kiểm chứng của '+t.name
 await send(third,'reporting')
 await send(third,'done','Giảm thời lượng logo theo góp ý.')
 assert.equal((await post(lastMessage)).status,200)
 assert.equal((await post({key:'e'.repeat(48)})).status,409)
 const nextPhase=await claim()
 assert.equal(nextPhase.job.tasks.length,2)
 assert.match(nextPhase.job.notes,/theo góp ý/)
 const saved=(await get('chat?meeting='+fresh.id)).turns[0]
 assert.equal(saved.report,'Giảm thời lượng logo theo góp ý.')
 assert.equal(saved.tasks.filter(x=>x.kind==='owner').length,3)
 assert.ok(saved.tasks.every(x=>x.output))
 console.log('Verified live owner input, quotes, serial contributions, idempotent retries, late summary invalidation and handoff')
 console.log('Verified project debate, partial live turns, resume, lease invalidation, solo and six speakers, summary handoff, access, chat and direct jobs')
}

async function testUI(config,job,partial,closed){
 const keys=['meetingForm','meetingText','meetingLeave','meetingCounter','meetingTarget','meetingQuote','meetingSubmit','meetingStatus','page','chatLog','chatMeeting','chatText','chatStatus','chatForm','chatProject','chatFaces','chatNames','chatInvite','chat-talk','chat-debate','chatHint','chatContext','chatSend']
 const ui=Object.fromEntries(keys.map(k=>[k,{setAttribute(){},focus(){}}]))
 let feed=partial,url,post
 const ctx=createContext({config,job,crypto,document:{getElementById:k=>ui[k]},window:{addEventListener(){}},
  request:(path,data)=>{
   url=path
   if(path==='meeting'){
    post=data
    feed={...partial,tasks:[partial.tasks[0],{id:'0',name:'Chủ dự án',kind:'owner',output:data.message,at:Date.now()},
      {...partial.tasks[1],kind:'feedback',ref:1,output:'Cần thử góc máy.'},partial.tasks[1]]}
    return feed
   }
   return {turns:[feed],more:false}
  }})
 for(const file of ['icons','chat','meetings','commons','app']){
  runInContext(readFileSync('web/'+file+'.js','utf8').split('init().catch(')[0],ctx)
 }
 const chat=runInContext('cfg=config;extra=[];setupTeam();projects=cfg.projects;jobs=[job];page=4;api=request;go=()=>teamChat.open();teamChat',ctx)
 const wait=()=>new Promise(resolve=>setImmediate(resolve))
 chat.open();await wait()
 assert.match(ui.chatLog.innerHTML,/Phòng họp A/)
 assert.match(ui.chatLog.innerHTML,/&lt;script&gt;/)
 assert.match(ui.chatLog.innerHTML,/Đề xuất/)
 assert.doesNotMatch(ui.chatLog.innerHTML,/Bản thảo kịch bản|<script>|Xóa lượt/)
 assert.match(ui.chatMeeting.innerHTML,/Tham gia/)
 chat.answer(partial.id,0)
 assert.equal(ui.meetingForm.hidden,false)
 assert.equal(ui.chatForm.hidden,true)
 assert.match(ui.meetingQuote.innerHTML,/quay gần/)
 ui.meetingText.oninput({target:{value:'Rút ngắn logo <script>'}})
 await chat.refresh()
 assert.equal(ui.meetingText.value,'Rút ngắn logo <script>')
 chat.leaveMeeting()
 assert.equal(ui.chatForm.hidden,false)
 chat.follow(job.id);await wait()
 assert.equal(ui.meetingText.value,'Rút ngắn logo <script>')
 await ui.meetingForm.onsubmit({preventDefault(){}})
 assert.equal(post.id,job.id)
 assert.equal(post.slot,0)
 assert.equal(post.message,'Rút ngắn logo <script>')
 assert.equal(ui.meetingText.value,'')
 assert.match(ui.chatLog.innerHTML,/Góp ý lúc/)
 assert.match(ui.chatLog.innerHTML,/Phản biện góp ý/)
 assert.doesNotMatch(ui.chatLog.innerHTML,/<script>/)
 assert.equal(url,'chat?meeting='+job.id)
 assert.match(ui.chatMeeting.innerHTML,/Tất cả tin/)
 feed=closed
 Object.assign(ui.chatLog,{scrollTop:20,scrollHeight:900,clientHeight:320})
 await chat.refresh()
 assert.equal(ui.chatLog.scrollTop,20)
 assert.equal(ui.meetingForm.hidden,true)
 assert.match(ui.chatLog.innerHTML,/Phản biện/)
 assert.match(ui.chatLog.innerHTML,/Hồi đáp/)
 assert.match(ui.chatLog.innerHTML,/Kết luận cuộc họp/)
 assert.match(ui.chatLog.innerHTML,/Chốt quay nghiêng/)
 chat.answer(closed.id,1);await wait()
 assert.equal(url,'chat')
 assert.match(ui.chatContext.innerHTML,/bóng đổ/)
}
