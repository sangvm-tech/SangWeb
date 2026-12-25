// The account level gates the whole workspace. A group can be paused
// independently while its selected children remain stored on the account.
function verifiedMenus(value) {
  const record=x=>x!==null && typeof x==='object' && !Array.isArray(x)
  if (!record(value)) return false
  const clean={}
  for (const [scope,grants] of Object.entries(value)) {
    if (!Object.hasOwn(memberLibrary.menuCatalog,scope) || !record(grants)) return false
    const catalog=memberLibrary.menuCatalog[scope]
    clean[scope]={}
    for (const [key,grant] of Object.entries(grants)) {
      const group=catalog.find(g=>g.id===key)
      if (!group || !record(grant) || Object.keys(grant).length!==2 ||
          typeof grant.on!=='boolean' || !Array.isArray(grant.items)) return false
      const items=group.items.map(x=>x.id).filter(id=>grant.items.includes(id))
      if (items.length!==grant.items.length || (grant.on && !items.length)) return false
      clean[scope][key]={on:grant.on,items}
    }
  }
  return JSON.stringify(clean)
}
function storedMenus(raw) {
  try {
    const clean=verifiedMenus(JSON.parse(raw))
    return clean ? JSON.parse(clean) : {}
  } catch { return {} }
}
function activeMenus(member) {
  const saved=storedMenus(member.menu_permissions)
  const result={}
  for(const [scope,groups] of Object.entries(memberLibrary.menuCatalog)){
    if(![1,2].includes(member[scope])) continue
    result[scope]=[]
    for(const group of groups){
      const grant=saved[scope]?.[group.id]
      if(!grant?.on) continue
      const items=group.items.filter(x=>grant.items.includes(x.id))
      if(items.length)result[scope].push({name:group.name,items})
    }
  }
  return result
}
async function memberPage(request,env,url,member,api){
  if (!member) return fail(401,'Vui lòng đăng nhập lại.')
  const query=url.searchParams, view=query.get('view')
  const flag=query.get('tiny')??(view==='dashboard'?'1':'0')
  if(request.method!=='GET' || query.getAll('view').length!==1 || query.getAll('tiny').length>1 ||
     !['1','0'].includes(flag) || query.has('scope') || query.has('demo')) return fail(400)
  const scope=flag==='1'?'tiny':'agency', catalog=activeMenus(member)
  if (!catalog[scope]?.some(g=>g.items.some(x=>x.id===view))) {
    if(!api)return new Response('<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Giới hạn truy cập</title><link rel="stylesheet" href="/hub.css"><main><section class="box"><h2>Bạn chưa có quyền xem mục này.</h2><a href="/team">Về bảng giao việc</a></section></main></html>',{status:403,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
    return fail(403,'Bạn chưa có quyền xem mục này.')
  }
  if(!api) return boardAsset('/member-hub.html')
  const revision=member.id+'-'+member.revision
  if(url.pathname==='/member-api/access')return json({revision})
  const run=await lab17Reader(env)
  const snapshot=run?.generation && await env.BUCKET.get('state/'+run.generation)
  if(!snapshot)return fail(503,'Dữ liệu chưa sẵn sàng. Vui lòng thử lại sau.')
  const {live}=await snapshot.json()
  const result=memberData(live,scope,view)
  if(!result)return fail(403,'Chưa có chế độ xem an toàn cho mục này.')
  return json({revision,name:member.name,scope,view,catalog,at:live.state.at,...result})
}
// Menu access never authorizes the manager snapshot, mutations or raw files.
// Use explicit scalar projections. Missing or unrecognized project IDs stay private.
function memberData({state:s,boot:b,dayReport:day={}},scope,view){
  const tiny=scope==='tiny'
  const rows=k=>Array.isArray(s[k])?s[k]:[]
  const projects=rows('projects').filter(p=>p.tiny===tiny)
  const allowed=new Set(projects.map(p=>p.id))
  const belongs=x=>!!x.project&&allowed.has(x.project)
  const shopKinds='products materials orders shipments returns production printers customers tickets categories requests promotions webstats alerts sync stock_movements rules'.split(' ')
  const inShop=x=>!x.project||belongs(x)
  const direct=x=>String(x.channel||x.node?.channel||'').startsWith('dm-')
  const tasks=rows('tasks').filter(t=>belongs(t)&&!direct(t))
  const roles=Object.values(b.roles||{}).filter(x=>(Number(x.department)===21)===tiny)
  const titleFor=new Map(tasks.map(t=>[t.id,t.title]))
  const privateTasks=new Set(rows('tasks').filter(direct).map(t=>t.id).filter(Boolean))
  const fields={
    projects:'title state deadline template brief',
    tasks:'title status assigned_agent deadline progress',
    handoffs:'title agent status progress created',
    messages:'created by title body', meetings:'title objective created state',
    agents:'name title department', officeLive:'department name title',
    approvals:'task decision created', reviews:'task version score created',
    content:'date title platform phase status body', sources:'title published verified text',
    memory:'title scope verified text', community:'name rules body', kol:'name quote body',
    campaigns:'name date status body', events:'name date body', releases:'name status created',
    clients:'name industry contact', brands:'name audience tone guideline',
    reports:'title created summary', deliverables:'title agent version created body',
    promotions:'name state start end', categories:'name theme layout',
    returns:'order state created', tickets:'name tag state created',
    rules:'title enabled priority threshold', audit:'stamp action',
    notifications:'title created', integrations:'name status tested',
    settings:tiny?'brand mode':'mode model parallel rounds',
    approve:'title status created', builder:'template steps body',
    sync:'enabled last_success failures', cost:'name unit suggested',
    dashboard:'metric value', home:'metric value', assistant:'metric value',
    assets:'name kind size rights',products:'id name category price available reserved',
    materials:'id name group unit_cost available minimum',orders:'id status total method payment deadline',
    production:'sku qty start end state',printers:'name model nozzle maintenance',shipments:'id order state',
    requests:'kind ref state',customers:'name phone consent',expenses:'date name category amount',
    stock_movements:'stamp sku delta held locked ref',usage:'agent model cost created',
    alerts:'title agent created',webstats:'name sku views purchases',ads:'name budget spend clicks orders',
    channels:'name body',runs:'template scope created',workflows:'name updated'
  }
  const keys=fields[view]?.split(' ')
  if(!keys)return null
  let list
  switch(view){
    case 'home':
      list=[{metric:'Dự án đang chạy',value:projects.filter(p=>p.state==='active').length},
            {metric:'Công việc đang làm',value:tasks.filter(t=>t.status==='IN_PROGRESS').length},
            {metric:'Chờ duyệt',value:tasks.filter(t=>t.status==='WAITING_CEO').length},
            {metric:'Công việc hoàn tất',value:tasks.filter(t=>t.status==='COMPLETED').length}]
      break
    case 'dashboard': case 'assistant':
      list=[{metric:'Đơn hàng hôm nay',value:day.orders},
            {metric:'Doanh thu hôm nay',value:day.revenue},
            {metric:'Đơn đang mở',value:day.pending?.length},
            {metric:'Sản phẩm cần in',value:day.printing}]
      break
    case 'projects': list=projects;break
    case 'tasks': list=tasks;break
    case 'approve':
      list=tasks.filter(t=>t.status==='WAITING_CEO')
      if(tiny)list=list.concat(rows('requests').filter(x=>inShop(x)&&x.state==='pending')
        .map(x=>({title:'Đề nghị · '+x.kind,status:x.state,created:x.created})))
      break
    case 'agents': case 'officeLive':
      list=roles.map(x=>({...x,department:b.departments?.find(d=>+d.id===+x.department)?.name||x.department}))
      break
    case 'builder':
      list=Object.entries(b.templates||{}).filter(([k])=>k.startsWith('TinyPop')===tiny)
        .map(([template,path])=>({template,steps:path.length,body:path.map(x=>x.title).join(' → ')}))
      break
    case 'clients':case 'brands':case 'workflows':
      list=rows(view).filter(inShop)
      break
    case 'memory':
      list=rows(view).filter(x=>x.scope!=='ceo' && (x.project?belongs(x):(x.scope==='tiny')===tiny))
      break
    case 'messages':
      list=rows(view).filter(x=>belongs(x)&&(!x.channel||x.channel==='chung'))
      break
    case 'channels': list=rows(view).filter(x=>belongs(x)&&!direct(x));break
    case 'reports': case 'expenses':
      list=rows(view).filter(x=>x.project?belongs(x):tiny && (view==='expenses'||x.agent===77))
      break
    case 'cost':
      list=rows('products').filter(inShop).map(x=>({name:x.name,unit:x.cost?.unit,suggested:x.cost?.suggested}))
      break
    case 'integrations':
      list=(b.connectors||[]).map(name=>{
        const row=rows(view).find(x=>x.name===name)
        return {name,status:row?.status||'Chưa kiểm tra',tested:row?.tested}
      })
      break
    case 'sync': list=[s.exchange||{}];break
    case 'settings': list=[s.settings||{}];break
    case 'notifications': case 'audit': {
      const refs=new Set(allowed)
      for(const kind of [...(tiny?shopKinds:[]),'tasks','assets','meetings','content','campaigns']){
        for(const row of rows(kind))if(belongs(row)||(tiny&&shopKinds.includes(kind)&&!row.project))refs.add(row.id)
      }
      list=rows(view).filter(x=>x.project?belongs(x):x.ref&&refs.has(x.ref))
      break
    }
    default:
      list=rows(view).filter(x=>tiny && shopKinds.includes(view)?inShop(x):belongs(x))
  }
  return {keys,rows:list.filter(x=>!direct(x) && !privateTasks.has(x.task) && !privateTasks.has(x.ref)).map(x=>keys.map(key=>{
    let value=x[key]
    if(key==='task')value=titleFor.get(value)
    if(key==='summary' && value && typeof value==='object'){
      if(Array.isArray(value))value=value.length+' hạng mục trong báo cáo'
      else {
        const metrics={completed:'Công việc hoàn tất',files:'Số tệp',revisions:'Lần sửa',orders:'Đơn hàng',revenue:'Doanh thu (₫)',printing:'Cần in'}
        value=Object.entries(metrics).filter(([k])=>Number.isFinite(value[k])).map(([k,label])=>label+' · '+value[k]).join('\n')
      }
    }
    if(key==='assigned_agent'||key==='agent')value=b.roles?.[value]?.name||value
    if(typeof value==='string')return value.slice(0,10000)
    return ['number','boolean'].includes(typeof value)?value:null
  }))}
}
