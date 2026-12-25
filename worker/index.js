const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
const json=(v,status=200)=>Response.json(v,{status,headers})
const fail=(s=400,error='Yêu cầu không hợp lệ.')=>json({error},s)
const active=['queued','planning','running','reporting']
const ok=(t,max)=>typeof t==='string'&&t.length<=max
function validState(d){
 const {projects:p,extra:e,profile:a}=d
 return Number.isInteger(d.rev)&&Array.isArray(e)&&e.length<=16&&e.every(x=>ok(x.name,32)&&ok(x.skill,220))&&
  a&&ok(a.name||'',40)&&ok(a.notes||'',500)&&Array.isArray(p)&&p.length<=500&&p.every(x=>
   typeof x.id==='string'&&/^[a-z0-9]{1,64}$/.test(x.id)&&ok(x.name,100)&&ok(x.notes,950)&&!x.url&&
   Array.isArray(x.team)&&[x.dept,...x.team].every(y=>Number.isInteger(y)&&y>=0&&y<12+e.length)&&
   Array.isArray(x.tasks)&&x.tasks.every(t=>ok(t.name,220)&&typeof t.done==='boolean'))
}
const id=()=>crypto.randomUUID().replaceAll('-','')
const verifier='unconfigured'
const serviceVerifier='unconfigured'
async function service(request,db,path,d,now){
 const key=request.headers.get('x-nep-runner')||''
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key))
 const proof=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
 if(proof!==verifier&&proof!==serviceVerifier)return fail(403)
 return runQueue(db,path,d,now)
}
async function runQueue(db,path,d,now){
 await db.prepare('INSERT OR REPLACE INTO inference (id,seen) VALUES (1,?)').bind(now).run()
 if(path==='/runner/poll'){
  if(d.busy)return json({active:!!await db.prepare('SELECT 1 FROM assignments WHERE id=? AND lease=?').bind(d.busy,d.lease).first()})
  const row=await db.prepare("SELECT id,owner,payload,updated FROM assignments WHERE status='queued' OR (status IN ('planning','running','reporting') AND updated<?) ORDER BY created,rowid LIMIT 1").bind(now-900000).first()
  if(!row)return json({})
  const job=JSON.parse(row.payload)
  if(chatId.test(row.id))await prepareChat(db,row.owner,job)
  const lease=id()
  const result=await db.prepare("UPDATE assignments SET lease=?,updated=MAX(updated+1,?),status='planning' WHERE id=? AND updated=? AND status IN ('queued','planning','running','reporting')").bind(lease,now,row.id,row.updated).run()
  return json(result.meta.changes?{job:runnerJob(job),lease}:{})
 }
 if(path==='/runner/result')return recordResult(db,d,now)
 return fail(404)
}
async function routeRequest(request,env){
  const u=new URL(request.url),path=u.pathname,db=env.DB,now=Date.now()
  let owner=request.headers.get('oai-authenticated-user-id')
  const post=request.method==='POST'
  try{
   if(path.startsWith('/lab-worker/'))return await lab17Agent(request,env,u)
   if(path.startsWith('/runner/')&&post){
    if(!request.headers.has('x-nep-runner'))return fail(403)
    return await service(request,db,path,await request.json(),now)
   }
   // Public entry points are allowlisted. A staff session never authorizes the office or the CEO API.
   const get=request.method==='GET'
   if(path.startsWith('/staff-api/'))return await staffAPI(request,env,u)
   if(get && path==='/version.json'){
     try{return json({version:await siteVersion(db),release})}
     catch{return fail(503,'Chưa đọc được phiên bản.')}
   }
   if(get && path==='/release.js')return officeAsset(path)
   if(get && (path==='/app'||path==='/app/'))return boardAsset('/install.html')
   if(get && ['/sw.js','/manifest.webmanifest','/sang-192.png','/sang-512.png','/apple-touch-icon.png','/sang-icon.svg','/install-code.svg','/mobile.js','/mobile.css','/install.css'].includes(path))return officeAsset(path)
   if(get && staffAssets.has(path))return boardAsset(path)
   if(get && (path==='/staff'||path==='/staff/'))return boardAsset('/staff.html')
   const home=['/','/hub','/hub.html'].includes(path)
   const teamPage=path==='/team'||path==='/team.html'
   // Resolve the caller on the server, including revocation on every request.
   const session=await staffSessionKey(request)
   const local=await staffMember(db,session)
   // On a shared browser, an active staff sign-in narrows access even when a Sites cookie remains.
   if(local)owner=null
   const isOwner=!!owner && await lab17Digest(owner)===lab17Owner
   const legacy=!isOwner && owner && !local ? await teamAccount(db,owner,teamMail(request)) : null
   const member=local || (legacy?.enabled && legacy.principal ? legacy : null)
   const manager=isOwner||!!member?.admin
   const actor={id:isOwner?'ceo':member?.id,name:isOwner?'Chủ văn phòng':member?.name,manager,founder:isOwner,local:!!local}
   const office=path==='/office' && u.searchParams.get('archive')!=='1'
   if(get && (home||teamPage||office||path==='/engineering')&&!manager&&!member&&!legacy?.enabled)
      return boardAsset('/staff.html')
   if(path==='/member-api/view'||path==='/member-api/access')return await memberPage(request,env,u,member,true)
   if(!manager && member && get){
     if(home && u.searchParams.has('view'))return await memberPage(request,env,u,member,false)
     if(['/menu-catalog.js','/member-hub.js','/member-hub.css'].includes(path))return boardAsset(path)
   }
   if(get && (teamPage||home&&!manager)){
     if(local&&!isOwner)return boardAsset('/staff.html')
     if(isOwner||legacy?.enabled)return boardAsset('/team.html')
   }
   if(path.startsWith('/team-api/'))return owner ? await teamAPI(request,env,u,owner) : fail(401)
   if(manager||member){
    if(path.startsWith('/eng-api/'))return await engineeringAPI(request,env,u,actor)
    if(get && path==='/engineering')return boardAsset('/engineering.html')
    if(get && ['/engineering.css','/engineering.js'].includes(path))return boardAsset(path)
    if(get && path.startsWith('/visit/'))return await officeView(env,path,actor)
    if(!manager && get && (office||officeAssets.has(path)))return officeAsset(office?'/visitor.html':path)
    if(!manager && post && ['/api/weather','/api/places'].includes(path) && request.headers.get('x-nep')==='1')return await meteo(path,await request.json())
   }
   if(manager&&!isOwner){
     // The v17 relay and legacy records use one stable workspace key. Never accept this key from a client.
     const rows=(await db.prepare('SELECT owner FROM office_state').all()).results
     owner=null
     for(const row of rows)if(await lab17Digest(row.owner)===lab17Owner){owner=row.owner;break}
     if(!owner)return fail(503,'Chưa tìm thấy văn phòng gốc.')
   }
   if(!owner){
    if(get && (home||teamPage||path==='/office'))return boardAsset('/staff.html')
    return fail(401,'Bạn cần đăng nhập.')
   }
   if(!manager)return fail(403,'Tài khoản này không có quyền quản lý.')
   if(path.startsWith('/v1/'))return await lab17Client(request,env,u,owner,actor)
   if(!post){
    const index=home && (path!=='/'||!!(await lab17Reader(env))?.generation)
    const resource=files[index?'/hub.html':(['/', '/office','/hub','/hub.html'].includes(path)?'/index.html':path)]
    if(resource){
      const [type,data]=resource
      const raw=atob(data), bytes=new Uint8Array(raw.length)
      for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
      return new Response(bytes,{headers:{...headers,'Content-Type':type+(type.startsWith('text/')?'; charset=utf-8':'')}})
    }
    if(path==='/api/config'){
     const {projects,...c}=config
     return json(c)
    }
    if(path==='/api/state'){
     const row=await db.prepare('SELECT rev,data FROM office_state WHERE owner=?').bind(owner).first()
     return json(row?{rev:row.rev,...JSON.parse(row.data)}:{rev:0,projects:config.projects,profile:{},extra:[]})
    }
    if(path==='/api/chat')return await readChat(db,owner,u)
    if(path==='/api/jobs'){
     const rows=await db.prepare("SELECT status,payload FROM assignments WHERE owner=? AND id NOT GLOB 'c_*' ORDER BY created DESC").bind(owner).all()
     return json(rows.results.map(x=>publicJob({...JSON.parse(x.payload),status:x.status})))
    }
    if(path==='/api/ready'){
     const row=await db.prepare('SELECT seen FROM inference WHERE id=1').first()
     return json({release,ready:!!row&&row.seen>now-105000})
    }
    return fail(404)
   }
   if(request.headers.get('x-nep')!=='1'||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.startsWith('application/json'))return fail(403)
   const raw=await request.text()
   if(raw.length>(path==='/api/state'?500000:40000))return fail(413)
   const d=JSON.parse(raw)
   if(path==='/api/weather'||path==='/api/places')return await meteo(path,d)
   if(path==='/api/meeting')return await contribute(db,owner,d,now)
   if(path==='/api/chat')return await sendChat(db,owner,d,now)
   if(path==='/api/state'){
    if(!validState(d))return fail()
    const {projects,extra,profile}=d
    const changed=await db.prepare('INSERT INTO office_state(owner,rev,data) VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET data=excluded.data,rev=excluded.rev WHERE office_state.rev=?').bind(owner,d.rev+1,JSON.stringify({projects,extra,profile}),d.rev).run()
    return changed.meta.changes?json({rev:d.rev+1}):fail(409,'Dự án đã thay đổi. Tải lại để xem bản mới nhất.')
   }
   if(path==='/api/jobs'){
    if(!ok(d.brief,2200)||!d.brief.trim()||!ok(d.project,100)||!ok(d.projectId,70)||!ok(d.notes,1600)||!/^\d{1,2}$/.test(d.person)||!Array.isArray(d.extra)||d.extra.length>16||!Array.isArray(d.departments))return fail()
    const job={id:id(),model:config.model,created:now,project:d.project,projectId:d.projectId,brief:d.brief,person:d.person,notes:d.notes,departments:d.departments,extra:d.extra,status:'queued',tasks:[],error:'',report:''}
    // Allocate in the insert itself so simultaneous submissions and replays
    // use stable, alternating rooms without a separate reservation table.
    if(d.projectId&&String(d.person)==='0'){
     job.meetingChat={phase:'plan'}
     const row=await db.prepare(`INSERT INTO assignments (id,owner,created,status,payload,updated)
      VALUES (?,?,?,?,json_set(?, '$.meetingRoom', COALESCE((
       SELECT 5-json_extract(payload,'$.meetingRoom') FROM assignments
       WHERE owner=? AND id NOT GLOB 'c_*' AND json_extract(payload,'$.meetingRoom') IN (2,3)
       ORDER BY created DESC,rowid DESC LIMIT 1),2)),?) RETURNING payload`)
      .bind(job.id,owner,now,job.status,JSON.stringify(job),owner,now).first()
     return json(publicJob(JSON.parse(row.payload)),201)
    }
    await db.prepare('INSERT INTO assignments (id,owner,created,status,payload,updated) VALUES(?,?,?,?,?,?)').bind(job.id,owner,now,job.status,JSON.stringify(job),now).run()
    return json(publicJob(job),201)
   }
   if(typeof d.id!=='string'||!(/^[a-f0-9]{32}$/.test(d.id)||chatId.test(d.id)))return fail(400)
   const record=await db.prepare('SELECT status,payload,updated FROM assignments WHERE id=? AND owner=?').bind(d.id,owner).first()
   if(!record)return fail(404)
   const j=JSON.parse(record.payload)
   if(path==='/api/delete'&&!active.includes(record.status)){
    await db.prepare('DELETE FROM assignments WHERE id=? AND owner=? AND status=?').bind(d.id,owner,record.status).run()
    return json({})
   }
   if(path==='/api/stop'&&active.includes(record.status))j.status='stopped'
   else if(path==='/api/retry'&&['stopped','failed'].includes(record.status)){j.status='queued';j.error=''}
   else return fail(409)
   const changes=await db.prepare('UPDATE assignments SET lease=NULL,payload=?,updated=MAX(updated+1,?),status=? WHERE id=? AND owner=? AND status=? AND updated=?').bind(JSON.stringify(j),now,j.status,j.id,owner,record.status,record.updated).run()
   return changes.meta.changes?json({}):fail(409)
  }catch(err){return fail(500,'Không thể lưu hoặc tải dữ liệu. Hãy thử lại.')}
 }
const pageRoutes=new Set(['/','/hub','/hub.html','/index.html','/team','/team.html','/staff','/staff/','/staff.html',
  '/office','/visitor.html','/member-hub.html','/engineering','/engineering.html','/app','/app/','/install.html'])
export default {
 async fetch(request,env){
  const response=await routeRequest(request,env)
  if(request.method==='GET' && response.ok && response.headers.get('Content-Type')?.startsWith('text/html')
      && pageRoutes.has(new URL(request.url).pathname))return stampSitePage(response,env.DB)
  return response
 }
}
