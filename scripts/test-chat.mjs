import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createContext,runInContext} from 'node:vm'

export async function testChat(call,db,DB){
 const turn={people:['24','28'],message:'Ưu tiên video hay ảnh?',mode:'debate',projectId:'video'}
 for(const asset of ['chat.js','chat.css'])assert.equal((await call(asset)).status,200)
 assert.equal((await call('api/chat',undefined,'')).status,401)
 assert.equal((await call('api/chat',turn,'')).status,401)
 for(const bad of [{people:['1']},{people:['1','1']},{people:['1','83']},{people:['0','2']},{people:['2','3','4','5','6']},{message:'   '},{projectId:'no-project'},{mode:'fake'}]){
  assert.equal((await call('api/chat',{...turn,...bad})).status,400)
 }
 const share=await (await call('api/jobs',{person:'0',project:'Video',projectId:'video',brief:'Chọn cảnh mở đầu',notes:'',extra:[],departments:[]})).json()
 const sent=await (await call('api/chat',{...turn,shareId:share.id})).json()
 assert.equal(sent.status,'queued')
 assert.deepEqual(sent.tasks.map(t=>t.id),['24','28','24'])
 assert.equal(sent.tasks[0].output,'')
 assert.ok(!sent.tasks[0].skill&&!sent.notes)
 assert.equal(sent.attachment.id,share.id)
 assert.equal((await (await call('api/jobs')).json()).length,1)
 assert.equal((await (await call('api/chat',null,'other')).json()).turns.length,0)
 assert.equal((await call('api/chat',{...turn,shareId:share.id},'other')).status,404)
 assert.equal((await call('api/chat',{...turn,reply:{turn:sent.id,slot:-1}},'other')).status,404)
 assert.equal((await call('api/stop',{id:sent.id},'other')).status,404)
 for(const action of ['stop','retry'])assert.equal((await call('api/'+action,{id:sent.id})).status,200)
 const stored=id=>JSON.parse(db.prepare('SELECT payload FROM assignments WHERE id=?').get(id).payload)
 const live=stored(sent.id)
 assert.match(live.tasks[1].task,/phản biện/)
 assert.match(live.tasks[2].task,/Trả lời phản biện/)
 assert.match(live.notes,/Chọn cảnh mở đầu/)
 const update=(t,status)=>db.prepare('UPDATE assignments SET payload=?,status=? WHERE id=?').run(JSON.stringify(t),status,t.id)
 live.tasks[0].output='Một video ngắn <script> mô tả tính năng.'
 update(live,'running')
 const read=async suffix=>(await call('api/chat'+(suffix||''))).json()
 const partial=(await read()).turns[0]
 assert.equal(partial.tasks[0].output,live.tasks[0].output)
 assert.equal(partial.tasks[1].output,'')
 live.tasks[1].output='Ảnh cần thiết cho gian hàng.'
 live.tasks[2].output='Quay rồi trích ảnh.'
 live.report='Cần duyệt định dạng.'
 update(live,'done')
 const followup=await (await call('api/chat',{...turn,mode:'talk',reply:{turn:sent.id,slot:1}})).json()
 assert.equal(followup.quote.text,live.tasks[1].output)
 assert.equal(followup.tasks.length,2)
 const queue= createContext({})
 runInContext(readFileSync('worker/chat.js','utf8'),queue)
 const next=await queue.prepareChat(DB,'owner',stored(followup.id))
 assert.match(next.notes,/Ảnh cần thiết/)
 assert.match(next.notes,/Cần duyệt định dạng/)
 const setup=await (await call('api/state')).json()
 setup.extra.push({name:'Thử nghiệm',skill:'Đọc bản vẽ'})
 assert.equal((await call('api/state',setup)).status,200)
 const custom=await (await call('api/chat',{...turn,people:['36','8']})).json()
 assert.equal(custom.tasks[0].dept,'Thử nghiệm')
 // Render the real UI against the in-memory Worker, including sending, quoting,
 // transferring a conclusion to a draft and opening a work attachment.
 const keys=['chatLog','chatText','chatStatus','chatForm','chatProject','chatFaces','chatNames','chatInvite','chat-talk','chat-debate','chatHint','chatContext','chatSend','page','dialog','brief']
 const ui=Object.fromEntries(keys.map(k=>[k,{style:{},setAttribute(x,v){this[x]=v},focus(){},close(){},setSelectionRange(){}}]))
 let selection,requests=0
 const cfg=JSON.parse(readFileSync('worker/office.json','utf8'))
 const ctx=createContext({cfgData:cfg,job:share,document:{getElementById:k=>ui[k]},window:{addEventListener(){}},
   setSelection:key=>selection=key,fetch:(url,opts)=>{
    requests++
    return call(url.slice(1),opts.body?JSON.parse(opts.body):null)
   }})
 for(const file of ['icons','chat','meetings','commons','app']){
  const source=readFileSync('web/'+file+'.js','utf8')
  runInContext(file==='app'?source.slice(0,source.indexOf('init().catch(')):source,ctx)
 }
 const chat=runInContext("cfg=cfgData;extra=[];setupTeam();projects=cfg.projects;jobs=[job];page=4;assignProject=id=>{storeDraft();setSelection(id)};teamChat",ctx)
 chat.open()
 for(let i=0;i<80 && !ui.chatLog.innerHTML;i++)await new Promise(resolve=>setTimeout(resolve,5))
 assert.ok(ui.chatLog.innerHTML.includes('&lt;script&gt;'))
 assert.doesNotMatch(ui.chatLog.innerHTML,/<script>/)
 assert.match(ui.chatLog.innerHTML,/Cần duyệt định dạng/)
 assert.match(ui.chatLog.innerHTML,/Chọn cảnh mở đầu/)
 chat.answer(sent.id,1);assert.match(ui.chatContext.innerHTML,/Ảnh cần thiết/)
 chat.share(share.id);assert.match(ui.chatContext.innerHTML,/Chọn cảnh mở đầu/)
 ui['chat-debate'].onclick()
 ui.chatText.oninput({target:{value:'Nêu hai góc nhìn'}})
 await ui.chatForm.onsubmit({preventDefault(){}})
 assert.match(ui.chatLog.innerHTML,/Nêu hai góc nhìn/)
 assert.equal((await read()).turns.at(-1).mode,'debate')
 assert.equal(requests,2)
 ui.brief.value=''
 chat.dispatch(sent.id)
 assert.equal(selection,turn.projectId)
 assert.match(runInContext('draft',ctx),/Cần duyệt định dạng/)
 assert.equal(requests,2,'a draft must not submit an assignment')
 for(let i=0;i<18;i++)assert.equal((await call('api/chat',turn)).status,201)
 const page=await read(),older=await read('?before='+page.turns[0].id)
 assert.equal(page.more,true);assert.equal(page.turns.length,20)
 assert.equal(older.turns[0].id,sent.id)
 assert.equal(older.more,false)
 assert.equal((await call('api/delete',{id:sent.id})).status,200)
 assert.equal((await call('api/chat',{...turn,reply:{turn:sent.id,slot:0}})).status,404)
 console.log('Verified private chat, work sharing, debate, partial outputs, quotes, moderation, paging, custom staff, UI and draft handoff')
}
