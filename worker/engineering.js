// The same task identifiers are projected into Agency, the 3D office and the CTO queue.
const officeAssets=new Set(('style.css chat.css glass.css campus.css sang-icon.svg apple-touch-icon.png manifest.webmanifest three.min.js icons.js assignment-motion.js staff-motion.js local-weather.js weather.js meetings.js commons.js companions.js office.js media.js chat.js team.js campus.js app.js font5.ttf font7.ttf sang-192.png sang-512.png').split(' ').map(x=>'/'+x))
function officeAsset(name){
 const [type,body]=files[name]
 return new Response(Uint8Array.from(atob(body),c=>c.charCodeAt(0)),{headers:{...headers,'Content-Type':type+(type.startsWith('text/')?'; charset=utf-8':'')}})
}
const engDefault={level:3,paused:false,budget:0,minutes:8,intervals:[5,60,1440,10080,43200],scope:'',rollback:''}
const engRosterByNo=no=>engRoster.people.find(x=>x.no===no)
const engTime=()=>Date.now()
const engText=(s,n=500)=>typeof s==='string'?s.trim().slice(0,n):''
const engRedact=s=>engText(s,3000).replace(/(password|token|key|secret|authorization|cookie)\s*[:=]\s*[^\n]+/gi,'$1=[ẩn]').replace(/[\w.+-]+@[\w.-]+\.\w+/g,'[email]').replace(/(?:\+84|0)\d{9,10}\b/g,'[số điện thoại]')
const engGet=async(db,k)=>{const r=await db.prepare('SELECT data FROM engineering_records WHERE id=?').bind(k).first();return r?JSON.parse(r.data):null}
const engRecord=(db,key,kind,author,value)=>db.prepare('INSERT INTO engineering_records(id,kind,author,updated,data) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET updated=excluded.updated,author=excluded.author,data=excluded.data').bind(key,kind,author,engTime(),JSON.stringify(value)).run()
const engRead=row=>row?{...JSON.parse(row.data),id:row.id,author:row.author,project:row.project,kind:row.kind,state:row.state,revision:row.revision,updated:row.updated,created:row.created}:null
const engOne=async(db,key)=>engRead(await db.prepare('SELECT * FROM engineering_requests WHERE id=?').bind(key).first())
const engConflict=()=>fail(409,'Dữ liệu đã đổi hoặc có yêu cầu trùng. Hãy tải lại.')
function engTasks(r){
 const steps=[[r.kind==='analysis'?r.dev:1,'Tiếp nhận & phân tích'],[8,'Xác định tiêu chí'],[5,'Xác định phạm vi mã'],[r.dev,'Thực hiện'],[37,'Kiểm thử hồi quy'],[5,'Review độc lập'],[1,'Trình duyệt'],[39,'Phát hành']]
 const phase={inbox:0,queued:0,advisory:1,analyzing:0,planning:1,reading:2,coding:3,testing:4,review:5,waiting:6,approved:7,blocked:r.step||0,failed:r.step||3,conflict:5,declined:8,released:8,closed:8}[r.state]??0
 return steps.map(([no,label],i)=>({id:r.id+'-'+i,assigned_agent:engRosterByNo(no).id,project:r.link||r.id,
   eng:r.id,title:label+' · '+r.title,department:15,version:r.revision,deadline:r.deadline||null,created:r.created/1000,
   progress:Math.round(phase*100/steps.length),stage:r.state,unit:r.project,
   status:r.state==='declined'?'CANCELLED':i<phase?'COMPLETED':i>phase?'WAITING_DEPENDENCY':
    ({blocked:'BLOCKED',failed:'FAILED',waiting:'WAITING_CEO',conflict:'BLOCKED',inbox:'WAITING_INPUT',approved:'WAITING_INPUT',advisory:'WAITING_INPUT',planned:'PLANNED',later:'PLANNED',changes:'WAITING_INPUT',queued:'READY'}[r.state]||'IN_PROGRESS')}))
}
async function addEngineering(db,state){
 const rows=(await db.prepare("SELECT * FROM engineering_requests WHERE state NOT IN ('released','declined','closed') ORDER BY updated DESC").all()).results
 state.engineering=rows.map(row=>{const r=engRead(row);return {id:r.id,title:r.title,state:r.state,project:r.project}})
 for(const row of rows)state.tasks.push(...engTasks(engRead(row)).filter(t=>!['WAITING_DEPENDENCY','COMPLETED'].includes(t.status)))
}
async function officeView(env,path,actor){
 const db=env.DB,run=await lab17Reader(env),item=run?.generation&&await env.BUCKET.get('state/'+run.generation)
 if(!item)return fail(503,'Chưa tải được văn phòng.')
 const {state:s,boot:b}=(await item.json()).live
 const profile=({id,name,title,department})=>({id,name,title,department,skill:title})
 if(path==='/visit/boot')return json({roles:Object.fromEntries(Object.entries(b.roles).map(([k,v])=>[k,profile(v)])),
  departments:b.departments.map(({id,name})=>({id,name,workflow:[],outputs:[]})),
  engineering:{rooms:engRoster.rooms,teams:engRoster.teams,people:engRoster.people.map(a=>({...profile(a),no:a.no,room:a.room,team:a.team}))}})
 if(path!=='/visit/state')return fail(404)
 await addEngineering(db,s)
 return json({role:'visitor',viewer:actor,settings:{ceo:actor.name},agents:s.agents.map(profile),departments:(s.departments||[]).map(d=>({id:d.id,name:d.name})),
  tasks:s.tasks.map(({assigned_agent,status,stage})=>({assigned_agent,status,stage,title:'Nhiệm vụ nội bộ'})),projects:[],meetings:[],
  hosted:{online:run.pulse>engTime()-90000,release}})
}
async function engSave(db,r,actor,action,note='',lease='',until=0){
 const {id:key,revision,project,state,kind,created,author,updated,...data}=r
 const now=engTime(), stamp=id()
 data.event=stamp
 const payload=JSON.stringify(data)
 if(payload.length>85000)return fail(413,'Hồ sơ đã đầy. Vui lòng tạo yêu cầu tiếp theo.')
 const stmt=revision?db.prepare('UPDATE engineering_requests SET data=?,state=?,revision=revision+1,updated=?,lease=?,until_ms=? WHERE id=? AND revision=?')
 .bind(payload,state,now,lease,until,key,revision):db.prepare('INSERT OR IGNORE INTO engineering_requests(id,author,project,kind,state,data,revision,created,updated,fingerprint) VALUES(?,?,?,?,?,?,1,?,?,?)')
 .bind(key,author,project,kind,state,payload,now,now,await lab17Digest([project,author,kind,r.brief.toLowerCase().replace(/\s+/g,' ')].join('/')))
 const event=db.prepare("INSERT INTO engineering_events SELECT id,revision,?,?,?,? FROM engineering_requests WHERE id=? AND json_extract(data,'$.event')=?").bind(now,actor,action,engRedact(note),key,stamp)
 const res=await db.batch([stmt,event])
 return res[0].meta.changes?json({id:key,revision:(revision||0)+1,state},revision?200:201):engConflict()
}
function engPlan(input){
 const brief=engRedact(input.brief), s=brief.toLowerCase()
 const kind=['bug','improvement','analysis','feature'].includes(input.kind)?input.kind:/kiểm tra|phân tích|báo cáo|đánh giá|cho tôi xem/.test(s)?'analysis':/lỗi|không hoạt động|không nhận|không đồng bộ/.test(s)?'bug':'feature'
 const project=engText(input.project,70)||(/tiny\s*pop/.test(s)?'tinypop':'sang')
 const dev=engRosterByNo(+input.dev)?.no||(/đơn hàng|api|đồng bộ/.test(s)?25:/agent|nhân viên ai/.test(s)?29:/tầng|văn phòng/.test(s)?20:/database|dữ liệu/.test(s)?26:/backend/.test(s)?24:18)
 return {id:id(),project,kind,brief,title:engText(input.title,140)||brief.slice(0,105),dev,priority:/^P[0-3]$/.test(input.priority)?input.priority:'P2',
  module:engText(input.module)||engRosterByNo(dev).title,dept:engText(input.dept,100),sprint:engText(input.sprint,80),deadline:engText(input.deadline,10),
  criteria:engRedact(input.criteria),actual:engRedact(input.actual),steps:engRedact(input.steps),log:engRedact(input.log),source:engText(input.source,90)||'Web',
  briefVersion:release,attempt:0,feedback:[],history:[],files:[],step:0,reason:''}
}
function engPublic(r,manager,detail=false){
 const {id,title,state,project,kind,revision,created,updated,priority,dev,dept,module,sprint,deadline,author,step,brief,feedback,files,reason,artifact:a}=r
 const base={id,title,state,project,kind,revision,created,updated,priority,dev,dept,module,sprint,deadline,author,step}
 if(manager && detail)return {...r,tasks:engTasks(r)}
 const metrics={bugId:r.bugId,pass:a?.checks?.filter(x=>x.ok).length||0,fail:a?.checks?.filter(x=>!x.ok).length||0,cost:a?.cost,commit:a?.commit,branch:a?.branch,base:a?.base}
 if(detail)return {...base,brief,feedback,files,reason:state==='blocked'?'Đang chờ bộ phận kỹ thuật xử lý.':'',tasks:engTasks(r)}
 return manager?{...base,...metrics,reason}:base
}
async function engHealth(db){
 const run=await lab17Reader({DB:db}),agent=await engGet(db,'engine'),now=engTime()
 const q=await db.prepare('SELECT count(*) n FROM lab17_requests WHERE finished IS NULL').first()
 return {release,api:true,db:true,relay:run?.pulse>now-90000,queue:q.n,engine:!!agent&&agent.at>now-150000,last:agent?.at||null,model:agent?.model||'',base:agent?.base,linked:agent?.linked||[],backup:!!run?.previous}
}
async function engineeringAPI(request,env,u,a){
 const db=env.DB,path=u.pathname.slice('/eng-api/'.length),key=u.searchParams.get('id')||'',get=request.method==='GET'
 const no=()=>fail(403,'Không đủ quyền.'),config=await engGet(db,'settings')||engDefault
 if(!get && (request.method!=='POST'||!teamSameOrigin(request,u)))return no()
 const allowed=r=>r&&(a.manager||a.id===r.author)
 if(get&&path==='state'){
  const rows=await (a.manager?db.prepare('SELECT * FROM engineering_requests ORDER BY updated DESC'):db.prepare('SELECT * FROM engineering_requests WHERE author=? ORDER BY updated DESC').bind(a.id)).all()
  const records=a.manager?(await db.prepare("SELECT * FROM engineering_records WHERE kind IN ('repo','doc','report','proposal') ORDER BY updated DESC LIMIT 200").all()).results.map(x=>({...x,data:JSON.parse(x.data)})):[]
  const health=a.manager?await engHealth(db):null
  const run=await lab17Reader(env),item=run?.generation&&await env.BUCKET.get('state/'+run.generation)
  const live=item&&(await item.json()).live
  return json({actor:a,items:rows.results.map(x=>engPublic(engRead(x),a.manager)),records,health,config:a.manager?config:null,
    roster:a.manager?engRoster:null,departments:live?.boot.departments.map(d=>d.name)||[],projects:a.manager?live?.state.projects.map(({id,title})=>({id,title})):[]})
 }
 if(get&&path==='detail'){
  const r=await engOne(db,key)
  if(!allowed(r))return fail(404)
  const events=a.manager?(await db.prepare('SELECT * FROM engineering_events WHERE request_id=? ORDER BY revision DESC').bind(key).all()).results:[]
  return json({...engPublic(r,a.manager,true),events})
 }
 if(get&&path==='preview'){
  const r=await engOne(db,key)
  if(!a.manager||!r?.artifact?.css||r.briefVersion!==release)return fail(404,'Không có preview phù hợp bản hiện tại.')
  const patch=u.searchParams.get('after')==='1'?r.artifact.css:''
  if(patch&&!/^#staffLogin \.primary \{ (?:[a-z-]+: [a-z0-9]+; ){1,2}\}$/.test(patch))return fail(400)
  const decode=k=>new TextDecoder().decode(Uint8Array.from(atob(files[k][1]),c=>c.charCodeAt(0)))
  const html=decode('/staff.html').split('<body>')[1].split('<main hidden>')[0]
    .replace('/sang-lab-os.svg','data:image/svg+xml;base64,'+files['/sang-lab-os.svg'][1]).replace('<form ','<form inert ')
  return new Response('<!doctype html><html lang=vi><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><style>'+
    decode('/hub.css').replace(/url\(font([46]).ttf\)/g,(_,n)=>'url(data:font/ttf;base64,'+files['/font'+n+'.ttf'][1]+')')+decode('/team.css')+patch+'</style><body>'+html,
    {headers:{...headers,'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'"}})
 }
 if(get&&path==='file'){
  const f=await db.prepare('SELECT * FROM engineering_files WHERE id=?').bind(key).first()
  if(!f||(!a.manager&&a.id!==f.author))return fail(404)
  const asset=await env.BUCKET.get('eng/'+key)
  if(!asset)return fail(404)
  return new Response(asset.body,{headers:{...headers,'Content-Type':f.mime,'Content-Security-Policy':"default-src 'none'; sandbox"}})
 }
 if(get)return fail(404)
 if(path==='upload'){
  // Only first-party uploads, not executable content or arbitrary external URLs.
  if(+request.headers.get('content-length')>14000000)return fail(413)
  const {data,mime}=await request.json()
  if(!['image/png','image/jpeg','image/webp','video/mp4','video/webm'].includes(mime)||typeof data!=='string'||data.length>14000000)return fail(400,'Ảnh hoặc video tối đa 10 MB.')
  const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)),key=id()
  if(!bytes.length||bytes.length>10485760)return fail(413)
  await env.BUCKET.put('eng/'+key,bytes)
  await db.prepare('INSERT INTO engineering_files VALUES(?,?,?,?)').bind(key,a.id,mime,engTime()).run()
  return json({id:key,mime})
 }
 const raw=await request.text()
 if(raw.length>24000)return fail(413)
 let d
 try{d=JSON.parse(raw)}catch{return fail()}
 if(!d||typeof d!=='object')return fail()
 let file=null
 if(d.file){
  file=await db.prepare('SELECT id,mime FROM engineering_files WHERE id=? AND author=?').bind(d.file,a.id).first()
  if(!file)return no()
 }
 if(path==='create'){
  const r=engPlan(d)
  if(!r.brief)return fail(400,'Vui lòng mô tả yêu cầu.')
  if(!['sang','tinypop'].includes(r.project)&&(!a.manager||!(await engGet(db,r.project))?.repo))return no()
  if(d.link && a.manager){
   const run=await lab17Reader(env),snap=run?.generation&&await env.BUCKET.get('state/'+run.generation)
   if(!snap||!(await snap.json()).live.state.projects.some(p=>p.id===d.link))return fail(400,'Dự án không tồn tại.')
   r.link=d.link
  }
  if(file)r.files.push(file)
  r.author=a.id;r.state=a.manager?'queued':'inbox'
  if(!a.manager){r.dev=engPlan({brief:r.brief}).dev;r.dept=a.name+' · '+r.dept}
  return engSave(db,r,a.id,'Tạo yêu cầu',r.title)
 }
 if(path==='feedback'||path==='decide'){
  const r=await engOne(db,d.id||'')
  if(!allowed(r))return fail(404)
  if(r.revision!==d.revision)return engConflict()
  if(['released','closed','declined'].includes(r.state))return engConflict()
  const note=engRedact(d.note)
  if(path==='feedback'){
   if(!note||r.feedback.length>=20)return fail(400,'Nhập góp ý hoặc tạo yêu cầu tiếp theo.')
   if(['analyzing','planning','reading','coding','testing','review'].includes(r.state))return fail(409,'Đang thực thi, vui lòng gửi góp ý khi có kết quả.')
   const percent=n=>Math.max(0,Math.min(100,Number(n)||0))
   r.feedback.push({author:a.id,note,at:engTime(),version:r.artifact?.commit||r.briefVersion,dev:r.dev,screen:engText(d.screen,40),x:percent(d.x),y:percent(d.y),w:percent(d.w),h:percent(d.h),file})
   if(file)r.files.push(file)
   if(a.manager&&['waiting','approved'].includes(r.state))r.state='changes'
   return engSave(db,r,a.id,'Góp ý',note,r.lease||'',r.until_ms||0)
  }
  if(!a.manager)return no()
  if(['analyzing','planning','reading','coding','testing','review'].includes(r.state))return fail(409,'Đang chạy, vui lòng đợi điểm lưu.')
  if(d.op==='approve'){
   const t=r.artifact,health=await engHealth(db)
   if(r.state!=='waiting'||!t?.build||!t.diff||!t.checks?.length||t.checks.some(c=>!c.ok)||!t.review?.ok||t.review.by===r.dev||
      t.base!==health.base||!health.engine||r.briefVersion!==release)return fail(409,'Cần bản gốc hiện hành, build, kiểm thử và review độc lập hợp lệ.')
   r.state='approved';r.approval={by:a.id,commit:t.commit,at:engTime()}
  }else if(d.op==='decline')r.state='declined'
  else if(d.op==='close'&&r.state==='advisory')r.state='closed'
  else if(d.op==='plan')r.state='planned'
  else if(d.op==='later')r.state='later'
  else if(d.op==='revise'||d.op==='start'){
   if(d.op==='revise'&&!note)return fail(400,'Nhập nội dung cần sửa.')
   if(r.artifact)r.history.push({commit:r.artifact.commit,base:r.artifact.base,at:r.updated,diff:r.artifact.diff,css:r.artifact.css})
   r.history=r.history.slice(-8);r.artifact=null;r.approval=null
   r.attempt=0;r.state='queued';r.reason='';r.step=0;r.briefVersion=release
   if(note)r.revisionNote=note
  }else return fail()
  return engSave(db,r,a.id,d.op,note)
 }
 if(!a.manager)return no()
 if(path==='settings'){
  const {level,minutes,budget,intervals,paused}=d
  if(![1,2,3,4].includes(level)||!Number.isSafeInteger(budget)||budget<0||!Number.isInteger(minutes)||minutes<1||minutes>30||
    !Array.isArray(intervals)||intervals.length!==5||!intervals.every(x=>Number.isInteger(x)&&x>=5&&x<=60000)||typeof paused!=='boolean')return fail()
  const scope=engText(d.scope),rollback=engText(d.rollback)
  if(level===4&&(!scope||!rollback))return fail(400,'Cần phạm vi và kế hoạch quay lui. Chưa cấp quyền tự phát hành.')
  await engRecord(db,'settings','settings',a.id,{level,minutes,budget,intervals,paused,scope,rollback})
  await engRecord(db,id(),'report',a.id,{title:'Thay đổi chính sách · Cấp '+level,body:JSON.stringify({level,scope,rollback,budget,minutes,paused,intervals})})
  return json({ok:true})
 }
 if(['repo','doc','proposal'].includes(path)){
  const item={title:engText(d.title,140),body:engRedact(d.body),project:engText(d.project,70),module:engText(d.module,100),version:engText(d.version,80),
   source:engText(d.source,150),reviewer:engText(d.reviewer,90),category:engText(d.category,60),priority:engText(d.priority,20)}
  if(!item.title)return fail()
  if(path==='repo'){
   if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(d.repo))return fail(400,'Nhập kho ở dạng chủ-kho/tên-kho.')
   item.repo=d.repo
  }
  const key=id()
  await engRecord(db,key,path,a.id,item)
  return json({id:key})
 }
 return fail(404)
}
async function engineeringRelay(request,env,op){
 const db=env.DB,now=engTime(),body=await request.json()
 const cfg=await engGet(db,'settings')||engDefault
 if(op==='engineering-poll'){
  const info={at:now,base:engText(body.base,64),model:engText(body.model,60),linked:['sang',...(body.tiny?['tinypop']:[])]}
  const last=await engGet(db,'engine')
  if(!last||now-last.at>45000||last.base!==info.base)await engRecord(db,'engine','status','system',info)
  if(cfg.paused)return json({paused:true})
  const maintenance=await engGet(db,'maintenance')||{}
  const due=cfg.intervals.findIndex((t,i)=>now-(maintenance[i]||0)>=t*60000)
  if(due>=0){
   maintenance[due]=now
   await engRecord(db,'maintenance','clock','system',maintenance)
   const health=await engHealth(db)
   const groups=(await db.prepare('SELECT state,kind,COUNT(*) n FROM engineering_requests GROUP BY state,kind').all()).results
   const issues=groups.filter(g=>['blocked','failed','conflict'].includes(g.state)).reduce((s,v)=>s+v.n,0)
   const note=(health.relay?'Worker Agency hoạt động':'Worker Agency thiếu tín hiệu')+' · '+health.queue+' lệnh chờ · '+issues+' yêu cầu kỹ thuật cần hỗ trợ.'
   await engRecord(db,due===0?'lastHealth':id(),'report','system',{title:['Kiểm tra hệ thống','Báo cáo giờ','Báo cáo ngày','Báo cáo tuần','Báo cáo tháng'][due],body:note,groups,health})
   if(issues||!health.relay)await engRecord(db,'repairQueue','proposal','system',{title:'Kiểm tra luồng xử lý bị gián đoạn',body:note+' Kiểm tra kết nối và nguyên nhân chặn trước khi chạy lại. Xác nhận bằng số yêu cầu chờ.',category:'Vận hành',priority:'P1'})
  }
  const row=await db.prepare("SELECT * FROM engineering_requests WHERE state='queued' OR (lease<>'' AND until_ms<?) ORDER BY CASE json_extract(data,'$.priority') WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 ELSE 2 END,created LIMIT 1").bind(now).first()
  if(!row)return json({idle:true})
  const r=engRead(row)
  if(row.lease&&++r.attempt>=3){
   r.state='failed';r.reason='Hết thời gian xử lý 3 lần. Cần Tech Lead xem xét.'
   await engSave(db,r,'engine','Dừng tác vụ',r.reason)
   return json({idle:true})
  }
  const lease=id()
  r.state='analyzing';r.step=0
  const result=await engSave(db,r,'engine','CTO tiếp nhận','',lease,now+cfg.minutes*60000)
  if(!result.ok)return json({idle:true})
  const insights=r.kind==='analysis'?{health:await engHealth(db),counts:(await db.prepare('SELECT kind,state,COUNT(*) AS n FROM engineering_requests GROUP BY kind,state').all()).results}:null
  return json({task:{insights,id:r.id,project:r.project,dev:r.dev,kind:r.kind,brief:r.brief,note:r.revisionNote||'',feedback:r.feedback.slice(-2).map(f=>f.note),criteria:r.criteria,attempt:r.attempt,base:info.base,files:r.files.length},lease,config:cfg})
 }
 if(op!=='engineering-step')return fail(404)
 const row=await db.prepare("SELECT * FROM engineering_requests WHERE id=? AND lease=? AND lease<>'' AND until_ms>=?").bind(body.id,body.lease,now).first()
 if(!row)return engConflict()
 const r=engRead(row),phase=body.state
 const transitions={analyzing:['planning'],planning:['reading','advisory'],reading:['coding','advisory'],coding:['testing'],testing:['review'],review:['waiting']}
 if(!['blocked','failed'].includes(phase)&&!transitions[r.state]?.includes(phase))return engConflict()
 if(cfg.paused||cfg.level===1&&['coding','testing','review','waiting'].includes(phase)||Number(body.cost||0)>cfg.budget){
  r.state='blocked';r.reason='Dừng theo chính sách tự chủ hoặc hạn mức chi phí.'
  return engSave(db,r,'system','Chặn theo chính sách',r.reason)
 }
 r.state=phase
 if(body.analysis)r.analysis=engRedact(body.analysis)
 r.reason=engRedact(body.reason)
 r.step=({planning:1,reading:2,coding:3,testing:4,review:5,waiting:6})[phase]??r.step
 if(body.artifact)r.artifact=body.artifact
 if(phase==='failed'){
  if(r.kind!=='bug'&&!r.bugId)r.bugId='BUG-'+r.id.slice(0,10)
  r.attempt++
  r.failureLog=[...(r.failureLog||[]),{at:now,reason:r.reason,checks:r.artifact?.checks||[]}].slice(-3)
  if(r.attempt<3&&body.retryable)r.state='queued'
  else r.reason+=' · Chuyển Tech Lead xem xét.'
 }
 if(phase==='waiting'){
  const t=r.artifact
  if(!t?.checks?.length||!t.checks.every(x=>x.ok)||!t.build||!t.commit||!t.review?.ok||t.review.by===r.dev||!t.diff||!t.base)return engConflict()
  const conflict=await db.prepare("SELECT id FROM engineering_requests WHERE id<>? AND project=? AND state IN ('waiting','approved') AND json_extract(data,'$.artifact.file')=?").bind(r.id,r.project,t.file).first()
  if(conflict){r.state='conflict';r.reason='Cùng sửa '+t.file+' với '+conflict.id+' · Chờ tích hợp.'}
 }
 const end=['blocked','failed','advisory','waiting'].includes(phase)
 return engSave(db,r,'engine',r.state,r.reason||engText(body.note),end?'':body.lease,end?0:row.until_ms)
}
