// Only the existing signed-in office owner may load the new company. All old routes keep their isolation.
// This Worker handles the durable front door. Only the Python process evaluates typed business commands.
async function lab17Digest(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('')
}
const lab17Clock = () => Date.now()
const lab17Token = /^[a-f0-9]{32}$/
const lab17Media = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  png: 'image/png',
  mp4: 'video/mp4',
  webm: 'video/webm',
}
const lab17Reader = (env) => env.DB.prepare('SELECT * FROM lab17_runtime WHERE id=1').first()
const lab17Wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function lab17Send(bucket, key, name = '', inline = false, request) {
  const range = request?.headers.get('range')
  const item = await bucket.get(key, range ? { range: request.headers } : undefined)
  if (!item) return fail(404, 'Tệp chưa sẵn sàng.')
  const mime = inline && lab17Media[name.split('.').at(-1).toLowerCase()]
  const h = {
    ...headers,
    'Content-Type': mime || 'application/octet-stream',
    'Content-Disposition':
      (mime ? 'inline' : 'attachment') +
      "; filename*=UTF-8''" +
      encodeURIComponent(name || 'download').replace(/'/g, '%27'),
    'Accept-Ranges': 'bytes',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  }
  if (item.range?.length) {
    const start = item.range.offset || 0
    h['Content-Range'] = 'bytes ' + start + '-' + (start + item.range.length - 1) + '/' + item.size
  }
  return new Response(item.body, { headers: h, status: h['Content-Range'] ? 206 : 200 })
}
async function lab17Agent(request, env, url) {
  const token = request.headers.get('x-sang-worker')
  if (request.method !== 'POST' || !token || (await lab17Digest(token)) !== lab17Service) return fail(403)
  const db = env.DB,
    bucket = env.BUCKET,
    op = url.pathname.slice('/lab-worker/'.length),
    now = lab17Clock()
  const { generation: gen, ref, space } = Object.fromEntries(url.searchParams)
  const name = space === '1' ? 'demo' : 'live'
  if (op.startsWith('engineering-')) return await engineeringRelay(request,env,op)
  if (op === 'status') {
    const state = await lab17Reader(env)
    return json({
      release,
      generation: state?.generation || null,
      previous: state?.previous || null,
      storage: !!bucket,
      pulse: state?.pulse || 0,
    })
  }
  if (op === 'verify') {
    const state = await lab17Reader(env)
    if (!state?.generation) return fail(503)
    const current = await bucket.get('state/' + state.generation)
    const saved = await bucket.head('database/' + state.generation)
    const data = (await current.json()).live
    const old = await db.prepare("SELECT COUNT(*) AS n FROM lab17_original WHERE scope='jobs'").first()
    const office = await db.prepare('SELECT owner,rev FROM office_state').all()
    let match = false
    for (const row of office.results) {
      if ((await lab17Digest(row.owner)) === lab17Owner) {
        const snap = await db
          .prepare(
            "SELECT count(*) AS n FROM lab17_original b JOIN office_state s ON s.owner=b.ref WHERE b.scope='office' AND b.revision=s.rev AND b.body=s.data AND b.ref=?",
          )
          .bind(row.owner)
          .first()
        match = snap.n === 1
      }
    }
    return json({
      release,
      active: state.pulse > now - 90000,
      backup: !!saved,
      unchanged: match,
      originalJobs: old.n,
      departments: data.boot.departments.length,
      agents: Object.keys(data.boot.roles).length,
      templates: Object.keys(data.boot.templates).length,
      hasDashboard: !!data.dayReport,
    })
  }
  if (op === 'backup-office') {
    // Snapshot once. No write to any pre-existing table.
    const office = await db.prepare('SELECT owner FROM office_state').all()
    let who = null
    for (const row of office.results) if ((await lab17Digest(row.owner)) === lab17Owner) who = row.owner
    if (!who) return fail(404)
    await db.batch([
      db
        .prepare(
          "INSERT OR IGNORE INTO lab17_original(scope,ref,revision,body) SELECT 'office',owner,rev,data FROM office_state WHERE owner=?",
        )
        .bind(who),
      db
        .prepare(
          "INSERT OR IGNORE INTO lab17_original(scope,ref,revision,body) SELECT 'jobs',id,updated,json_object('owner',owner,'status',status,'created',created,'payload',payload) FROM assignments WHERE owner=?",
        )
        .bind(who),
    ])
    return json(
      (await db.prepare('SELECT scope,count(*) AS n FROM lab17_original GROUP BY scope').all()).results,
    )
  }
  if (op === 'poll') {
    const state = await lab17Reader(env)
    if (!state?.generation || gen !== state.generation) return fail(409, 'Cần kiểm tra phiên bản dữ liệu.')
    if (state.pulse < now - 30000) {
      await db.prepare('UPDATE lab17_runtime SET pulse=? WHERE id=1 AND generation=?').bind(now, gen).run()
      const expired = await db
        .prepare(
          'SELECT ticket,command,result FROM lab17_requests WHERE finished IS NOT NULL AND finished<? LIMIT 64',
        )
        .bind(now - 86400000)
        .all()
      if (expired.results.length) {
        const keys = expired.results.flatMap((r) => [
          ...(r.command === ':export' ? ['exports/' + r.ticket] : []),
          ...(r.command === ':upload' ? ['upload/' + r.ticket] : []),
          ...(r.result === '@' ? ['answer/' + r.ticket] : []),
        ])
        if (keys.length) await bucket.delete(keys)
        await db
          .prepare('DELETE FROM lab17_requests WHERE ticket IN (SELECT value FROM json_each(?))')
          .bind(JSON.stringify(expired.results.map((r) => r.ticket)))
          .run()
      }
    }
    const job = await db
      .prepare(
        'SELECT ticket,owner,demo,nonce,command,args FROM lab17_requests WHERE finished IS NULL ORDER BY created,rowid LIMIT 1',
      )
      .first()
    if (!job) return json({ idle: true })
    if ((await lab17Digest(job.owner)) !== lab17Owner) return fail(403)
    return json({
      ticket: job.ticket,
      demo: job.demo,
      nonce: job.nonce,
      command: job.command,
      args: JSON.parse(job.args),
    })
  }
  if (op === 'complete') {
    const { ticket, code, result } = await request.json()
    if (!lab17Token.test(ticket) || !Number.isInteger(code) || code < 200 || code > 599) return fail(400)
    const body = JSON.stringify(result)
    if (body.length > 450000) {
      await bucket.put('answer/' + ticket, body)
    }
    await db
      .prepare(
        "UPDATE lab17_requests SET finished=?,code=?,result=?,args='{}' WHERE ticket=? AND finished IS NULL AND EXISTS(SELECT 1 FROM lab17_runtime WHERE id=1 AND generation=?)",
      )
      .bind(now, code, body.length > 450000 ? '@' : body, ticket, gen)
      .run()
    return json({ ok: true })
  }
  if (op === 'upload-read' && lab17Token.test(ref)) return lab17Send(bucket, 'upload/' + ref)
  if (op === 'export-put' && lab17Token.test(ref)) {
    await bucket.put('exports/' + ref, request.body)
    return json({ ok: true })
  }
  if (op === 'file-get' && /^[0-9a-f]{64}$/.test(ref)) return lab17Send(bucket, 'files/' + name + '/' + ref)
  if (op === 'file-put' && /^[0-9a-f]{64}$/.test(ref)) {
    const fid = url.searchParams.get('fid'),
      filename = url.searchParams.get('filename')
    if (!/^[0-9a-f]{24}$/.test(fid) || !filename || filename.length > 230) return fail(400)
    if (!(await bucket.head('files/' + name + '/' + ref)))
      await bucket.put('files/' + name + '/' + ref, request.body)
    await db
      .prepare('INSERT OR IGNORE INTO lab17_files(demo,ref,name,digest) VALUES(?,?,?,?)')
      .bind(+(space === '1'), fid, filename, ref)
      .run()
    return json({ ok: true })
  }
  if (!lab17Token.test(gen)) return fail(400)
  if (op === 'store' || op === 'database') {
    await bucket.put((op === 'store' ? 'state/' : 'database/') + gen, request.body)
    return json({ ok: true })
  }
  if (op === 'restore') return lab17Send(bucket, 'database/' + gen)
  if (op === 'publish') {
    const last = await lab17Reader(env),
      prior = url.searchParams.get('prior') || null
    if (last?.generation === gen) return json({ ok: true })
    if ((last?.generation || null) !== prior) return fail(409)
    if (!(await bucket.head('database/' + gen)) || !(await bucket.head('state/' + gen))) return fail(409)
    const change = await db
      .prepare(
        'INSERT INTO lab17_runtime(id,pulse,generation,release) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET pulse=excluded.pulse,previous=generation,generation=excluded.generation,release=excluded.release WHERE generation=?',
      )
      .bind(now, gen, release, prior)
      .run()
    if (!change.meta.changes) return fail(409)
    if (last?.previous && last.previous !== gen)
      await bucket.delete(['database/' + last.previous, 'state/' + last.previous])
    return json({ ok: true })
  }
  return fail(404)
}
async function lab17Client(request, env, u, owner, actor) {
  if ((await lab17Digest(owner)) !== lab17Owner)
    return fail(403, 'Vui lòng sử dụng tài khoản của chủ văn phòng.')
  const db = env.DB,
    bucket = env.BUCKET,
    path = u.pathname
  const demo = +(request.headers.get('x-demo') === '1' || u.searchParams.get('demo') === '1'),
    name = demo ? 'demo' : 'live'
  const state = await lab17Reader(env),
    now = lab17Clock(),
    online = state?.pulse > now - 90000
  if (!state?.generation) return fail(503, 'Máy chủ v17 đang khởi động. Có thể mở văn phòng cũ.')
  if (request.method === 'GET' && path.startsWith('/v1/files/')) {
    const record = await db
      .prepare('SELECT name,digest FROM lab17_files WHERE demo=? AND ref=?')
      .bind(demo, path.slice('/v1/files/'.length))
      .first()
    if (!record) return fail(404)
    return lab17Send(
      bucket,
      'files/' + name + '/' + record.digest,
      record.name,
      u.searchParams.get('inline') === '1',
      request,
    )
  }
  if (request.method === 'GET' && ['/v1/state', '/v1/boot'].includes(path)) {
    const item = await bucket.get('state/' + state.generation)
    if (!item) return fail(503, 'Chưa thể đọc bản đồng bộ.')
    const data = (await item.json())[name]
    if (path === '/v1/boot') return json({...data.boot,engineering:engRoster})
    const current = data.state
    current.hosted = { online, release, at: current.at }
    if (online) current.workers = current.workers.map((w) => ({ ...w, seen: state.pulse / 1000 }))
    else current.workers = []
    if (!demo) {
      const old = await db.prepare('SELECT rev,data FROM office_state WHERE owner=?').bind(owner).first()
      const jobs = await db
        .prepare(
          "SELECT payload,status FROM assignments WHERE owner=? AND id NOT GLOB 'c_*' ORDER BY created DESC LIMIT 60",
        )
        .bind(owner)
        .all()
      current.older = {
        rev: old?.rev,
        projects: old ? JSON.parse(old.data).projects : config.projects,
        jobs: jobs.results.map((row) => publicJob({ ...JSON.parse(row.payload), status: row.status })),
      }
    }
    current.viewer=actor
    if(!demo)await addEngineering(db,current)
    current.dayReport = data.dayReport
    return json(current)
  }
  const fileExport =
    request.method === 'GET' && path.match(/^\/v1\/export\/([a-z_]{1,30})\/(xlsx|pdf|docx|pptx|csv|zip|json)$/)
  const action = path.match(/^\/v1\/do\/([a-z_.]{1,48})$/)
  const upload = path === '/v1/upload'
  if (!fileExport && (!(upload || action) || request.method !== 'POST')) return fail(404)
  if (
    !fileExport &&
    (request.headers.get('x-sang') !== '1' ||
      request.headers.get('sec-fetch-site') === 'cross-site' ||
      (request.headers.has('origin') &&
        request.headers.get('origin') !== u.origin &&
        request.headers.get('origin') !== 'https://workspace.example.invalid'))
  )
    return fail(403)
  if (!online) return fail(503, 'Máy xử lý đang nghỉ. Các thay đổi chưa được ghi. Vui lòng thử lại sau.')
  const ticket = id(),
    nonce = fileExport ? ticket : request.headers.get('idempotency-key')
  if (!/^[a-zA-Z0-9_-]{16,80}$/.test(nonce || '')) return fail(400, 'Thiếu mã chống ghi trùng.')
  let args, command
  if (fileExport) {
    command = ':export'
    args = { kind: fileExport[1], format: fileExport[2], query: Object.fromEntries(u.searchParams) }
  } else if (upload) {
    if (Number(request.headers.get('content-length') || 0) > 26 * 1024 * 1024)
      return fail(413, 'Tệp online tối đa 25 MiB.')
    const form = await request.formData(),
      file = form.get('file')
    if (!file?.size || file.size > 25 * 1024 * 1024) return fail(413, 'Tệp online tối đa 25 MiB.')
    args = { filename: file.name || 'upload', size: file.size, rights: form.get('rights') === 'true' }
    for (const field of ['project', 'client', 'brand', 'source'])
      args[field] = String(form.get(field) || '').slice(0, 600)
    command = ':upload'
    const raw = await file.arrayBuffer()
    args.sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', raw)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
    await bucket.put('upload/' + ticket, raw)
  } else {
    if (!request.headers.get('content-type')?.includes('application/json')) return fail(415)
    command = action[1]
    args = await request.json()
    if (!args || typeof args !== 'object' || Array.isArray(args)) return fail()
  }
  if(!actor.founder && ['config','settings'].includes(command) && args.ceo!==undefined){
    const previous=await bucket.get('state/'+state.generation)
    if(args.ceo!==(await previous.json())[name].state.settings.ceo)return fail(403,'Chủ sở hữu được bảo vệ.')
  }
  const body = JSON.stringify(args)
  if (new TextEncoder().encode(body).length > 1500000) return fail(413, 'Dữ liệu vượt giới hạn trực tuyến.')
  const signature = await lab17Digest(command + ':' + body)
  await db
    .prepare(
      'INSERT OR IGNORE INTO lab17_requests(ticket,owner,demo,nonce,fingerprint,command,args,created) VALUES(?,?,?,?,?,?,?,?)',
    )
    .bind(ticket, owner, demo, nonce, signature, command, body, now)
    .run()
  for (let i = 0; i < 35; i++) {
    await lab17Wait(i < 6 ? 450 : 1350)
    const row = await db
      .prepare(
        'SELECT ticket,fingerprint,finished,code,result FROM lab17_requests WHERE owner=? AND demo=? AND nonce=?',
      )
      .bind(owner, demo, nonce)
      .first()
    if (!row || row.fingerprint !== signature) return fail(409, 'Mã yêu cầu đã dùng.')
    if (row.finished) {
      if (upload) await bucket.delete('upload/' + ticket)
      const value =
        row.result === '@' ? await (await bucket.get('answer/' + row.ticket)).json() : JSON.parse(row.result)
      if (fileExport && row.code === 200)
        return lab17Send(bucket, 'exports/' + row.ticket, 'SANG-' + fileExport[1] + '.' + fileExport[2])
      return json(value, row.code)
    }
  }
  return fail(504, 'Yêu cầu đã xếp hàng. Kiểm tra trạng thái trước khi gửi lại.')
}
