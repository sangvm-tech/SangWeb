// The Site asserts identity. An invited email may claim its row once.
// All subsequent access follows that Site-specific principal, never a URL parameter.
function teamMail(request) {
  return (request.headers.get('oai-authenticated-user-email') || '').trim().toLowerCase()
}
async function teamAccount(db, principal, email) {
  return db.prepare(
    'SELECT id,name,agency,tiny,principal,enabled,revision,admin,menu_permissions FROM team_accounts WHERE username IS NULL AND (principal=? OR (principal IS NULL AND email=?)) ORDER BY joined DESC LIMIT 1'
  ).bind(principal, email).first()
}
async function teamAPI(request, env, url, principal, local=null) {
  const db = env.DB, email = teamMail(request), now = Date.now()
  const founder = !local && await lab17Digest(principal) === lab17Owner
  const member = founder ? null : local || await teamAccount(db, principal, email)
  const owner = founder || !!(member?.enabled && member.principal && member.admin)
  const deny = () => fail(403, 'Tài khoản chưa được cấp quyền hoặc quyền đã bị thu hồi.')
  const conflict = () => fail(409, 'Thông tin đã thay đổi. Hãy tải lại trước khi tiếp tục.')
  if (!owner && !member?.enabled) return deny()
  const action = url.pathname.slice('/team-api/'.length)
  const get = request.method === 'GET'
  if (!get && (request.method !== 'POST' || !teamSameOrigin(request,url))) return deny()
  let data = {}
  if (!get) {
    const raw = await request.text()
    if (raw.length > 20000) return fail(413,'Nội dung quá dài.')
    try { data = JSON.parse(raw) } catch { return fail() }
    if (!data || typeof data !== 'object' || Array.isArray(data)) return fail()
  }
  const user = founder ? {id:'ceo', name:'CEO', agency:2, tiny:2} : member
  const self = {id:user.id, name:user.name, agency:user.agency, tiny:user.tiny, owner,founder,local:!!local}
  if (!owner && !member.principal) {
    if (get && action === 'state') return json({self, pending:true, email})
    if (get || action !== 'accept' || !email || data.id !== member.id) return deny()
    const accepted = await db.prepare(
      'UPDATE team_accounts SET principal=?,joined=?,revision=revision+1 WHERE id=? AND email=? AND enabled=1 AND principal IS NULL AND revision=?'
    ).bind(principal, now, member.id, email, member.revision).run()
    return accepted.meta.changes ? json({ok:true}) : conflict()
  }
  const validId = k => typeof k === 'string' && lab17Token.test(k)
  const clean = (value,max) => typeof value === 'string' && value.trim().length <= max ? value.trim() : ''
  if (!get && action === 'account') {
    if (!owner) return deny()
    if (data.id==='ceo'||data.id===user.id || (data.admin!==undefined&&![0,1].includes(data.admin)))return deny()
    if(data.admin===1){data.agency=2;data.tiny=2}
    const name=clean(data.name,64), {agency,tiny} = data
    if (!name || ![agency,tiny].every(x => [0,1,2].includes(x)) || !(agency || tiny))
      return fail(400,'Nhập tên và cấp quyền cho ít nhất một bên.')
    const menus = data.menus===undefined ? null : verifiedMenus(data.menus)
    if (menus===false) return fail(400,'Phân quyền danh mục không hợp lệ. Hãy tải lại danh sách.')
    if (data.username != null || data.password !== undefined) return staffSave(db,data,name,now,menus)
    if (data.id !== undefined) {
      if (!validId(data.id) || !Number.isInteger(data.revision) || typeof data.enabled !== 'boolean') return fail()
      const change=await db.prepare(
        'UPDATE team_accounts SET name=?,agency=?,tiny=?,enabled=?,admin=COALESCE(?,admin),menu_permissions=COALESCE(?,menu_permissions),revision=revision+1 WHERE id=? AND revision=?'
      ).bind(name,agency,tiny,+data.enabled,data.admin??null,menus,data.id,data.revision).run()
      return change.meta.changes ? json({ok:true}) : conflict()
    }
    const mail=clean(data.email,254).toLowerCase()
    if (mail===email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail))
      return fail(400,'Dùng email đăng nhập ChatGPT của người nhận việc.')
    const key=id()
    const insert=await db.prepare(
      'INSERT OR IGNORE INTO team_accounts(id,name,email,agency,tiny,created,menu_permissions,admin) VALUES(?,?,?,?,?,?,?,?)'
    ).bind(key,name,mail,agency,tiny,now,menus??'{}',data.admin||0).run()
    return insert.meta.changes ? json({id:key},201) : fail(409,'Email đã có tài khoản. Mở tài khoản để sửa quyền.')
  }
  // Only the two literal, checked column names below are interpolated into SQL.
  const scope = url.searchParams.get('scope') || (user.agency ? 'agency' : 'tiny')
  if (scope !== 'agency' && scope !== 'tiny') return fail()
  const level=user[scope]
  if (!level) return deny()
  const allowed = owner ? '1' : level===2 ? '(w.assignee=? OR w.author=?)' : 'w.assignee=?'
  const params = owner ? [] : level===2 ? [user.id,user.id] : [user.id]
  const select = `SELECT w.*, r.name AS receiver, COALESCE(a.name,'CEO') AS sender
      FROM team_work w JOIN team_accounts r ON r.id=w.assignee LEFT JOIN team_accounts a ON a.id=w.author
      WHERE w.scope=? AND ${allowed}`
  function visible(w) {
    const {event_key,since_revision,project,source,...row}=w
    return {...row, ...(owner?{project,source}:{}),
      manage:owner || (level===2 && w.author===user.id), mine:w.assignee===user.id}
  }
  if (get && action==='state') {
    const accounts = owner ? (await db.prepare(
      'SELECT id,menu_permissions,admin,username,CASE WHEN username IS NULL THEN email END AS email,name,agency,tiny,enabled,revision,joined FROM team_accounts ORDER BY enabled DESC,name'
    ).all()).results : []
    const targets = level!==2 ? [] : (await db.prepare(
      `SELECT id,name FROM team_accounts WHERE enabled=1 AND ${scope}>0 AND id<>? ORDER BY name`
    ).bind(user.id).all()).results
    const tasks=(await db.prepare(select+' ORDER BY w.updated DESC,w.id').bind(scope,...params).all()).results
    const catalog=owner ? memberLibrary.menuCatalog : activeMenus(user)
    const members=accounts.map(({menu_permissions,...a})=>({...a,menus:storedMenus(menu_permissions)}))
    return json({self,scope,catalog,accounts:members,targets,tasks:tasks.map(w=>{
      const {brief,...item}=visible(w)
      return item
    })})
  }
  if (get && action==='detail') {
    const key=url.searchParams.get('id')
    if (!validId(key)) return fail(404)
    const row=await db.prepare(select+' AND w.id=?').bind(scope,...params,key).first()
    if (!row) return fail(404,'Không tìm thấy việc trong phạm vi này.')
    const events=(await db.prepare(
      'SELECT revision,name,verb,note,created FROM team_events WHERE work_id=? AND revision>=? AND revision<=? ORDER BY revision'
    ).bind(key,visible(row).manage?1:row.since_revision,row.revision).all()).results
    return json({task:visible(row),events})
  }
  if (get || !['assign','change'].includes(action)) return fail(404)
  const eventKey=id()
  // Re-check live grants in the write statement to cover revocation during a request.
  const grant=owner?'1':`EXISTS (SELECT 1 FROM team_accounts WHERE id=? AND principal=? AND enabled=1 AND revision=? AND ${scope}>=?)`
  const grantArgs=required=>owner?[]:[user.id,principal,user.revision,required]
  const target=`EXISTS (SELECT 1 FROM team_accounts WHERE id=? AND enabled=1 AND ${scope}>0)`
  const validReceiver=validId(data.assignee) && data.assignee!==user.id
  async function save(stm,key,verb,note,created=false) {
    // One D1 transaction. A lost optimistic race cannot append a spurious event.
    const event=db.prepare(`INSERT INTO team_events(work_id,revision,actor,name,verb,note,created)
       SELECT id,revision,?,?,?,?,? FROM team_work WHERE id=? AND event_key=?`)
      .bind(user.id,user.name,verb,note,now,key,eventKey)
    const result=await db.batch([stm,event])
    return result[0].meta.changes ? json({id:key},created?201:200) : conflict()
  }
  if (action==='assign') {
    if (level!==2) return deny()
    const title=clean(data.title,160), brief=clean(data.brief,5000), due=data.due||''
    if (!validReceiver || !title || !brief || !['normal','urgent'].includes(data.priority) || !validId(data.id))
      return fail(400,'Hãy chọn người nhận và nhập đầy đủ yêu cầu.')
    if (due && (typeof due!=='string' || !/^\d{4}-\d\d-\d\d$/.test(due) ||
        !Number.isFinite(Date.parse(due)) || new Date(due).toISOString().slice(0,10)!==due))
      return fail(400,'Ngày hẹn không hợp lệ.')
    const project=data.project||'', source=data.source||''
    if (project || source) {
      if (!owner || !project || typeof project!=='string' || typeof source!=='string') return deny()
      const runtime=await lab17Reader(env)
      const snapshot=runtime?.generation && await env.BUCKET.get('state/'+runtime.generation)
      const state=snapshot && (await snapshot.json()).live.state
      if (!state?.projects.some(p=>p.id===project && !!p.tiny===(scope==='tiny')) ||
          (source && !state.tasks.some(t=>t.id===source && t.project===project)))
        return fail(400,'Dự án không thuộc phạm vi này.')
    }
    const stm=db.prepare(`INSERT OR IGNORE INTO team_work
      (id,scope,author,assignee,title,brief,due,priority,project,source,created,updated,event_key)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${grant} AND ${target}`)
      .bind(data.id,scope,user.id,data.assignee,title,brief,due,data.priority,project,source,now,now,eventKey,
            ...grantArgs(2),data.assignee)
    return save(stm,data.id,'assign','',true)
  }
  const key=data.id, verb=data.verb, note=clean(data.note,5000)
  if (!validId(key) || !Number.isInteger(data.revision) || typeof verb!=='string' || (data.note && !note)) return fail()
  const w = await db.prepare(select+' AND w.id=?').bind(scope,...params,key).first()
  if (!w) return deny()
  if (w.revision!==data.revision) return conflict()
  const {manage,mine}=visible(w)
  const open=!['done','cancelled'].includes(w.status)
  const moves={
    start:[mine && w.status==='assigned','doing'],
    submit:[mine && ['assigned','doing','changes'].includes(w.status),'review'],
    approve:[manage && w.status==='review','done'],
    revise:[manage && w.status==='review','changes'],
    comment:[open,w.status],
    cancel:[manage && open,'cancelled'],
    transfer:[manage && open && validReceiver && data.assignee!==w.assignee && data.assignee!==w.author,'assigned']
  }
  if (!Object.hasOwn(moves,verb) || !moves[verb][0]) return deny()
  if (['submit','revise','comment'].includes(verb) && !note) return fail(400,'Cần nhập nội dung.')
  const transfer=verb==='transfer'
  const stmt=db.prepare(`UPDATE team_work SET status=?,updated=?,event_key=?,revision=revision+1
    ${transfer?',assignee=?,since_revision=revision+1':''} WHERE id=? AND scope=? AND revision=? AND ${grant}
    ${transfer?' AND '+target:''}`)
    .bind(moves[verb][1],now,eventKey,...(transfer?[data.assignee]:[]),key,scope,w.revision,
          ...grantArgs(mine?1:2),...(transfer?[data.assignee]:[]))
  return save(stmt,key,verb,note)
}
