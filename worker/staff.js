// Local sign-ins apply to the team board only. They never establish a Sites identity.
const staffCookie = '__Host-sang_staff'
const staffLifetime = 8 * 3600
const staffRandom = n => staffHex(crypto.getRandomValues(new Uint8Array(n)))
const staffHex = bytes => Array.from(bytes, b => b.toString(16).padStart(2,'0')).join('')
function staffUsername(value) {
  const name = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return /^[a-z0-9][a-z0-9._-]{2,39}$/.test(name) ? name : ''
}
function staffStrong(password,username) {
  return typeof password === 'string' && password.trim().length >= 12 && password.length <= 128 &&
    password.trim().toLowerCase() !== username && !/^(.)\1+$/.test(password)
}
async function staffHash(password, salt) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  // Workers WebCrypto caps each PBKDF2 invocation at 100,000 iterations.
  const bits = await crypto.subtle.deriveBits({
    name:'PBKDF2', hash:'SHA-256', salt:encoder.encode(salt), iterations:100000
  }, key, 256)
  return staffHex(new Uint8Array(bits))
}
function staffEqual(a,b) {
  if (!a || !b || a.length !== b.length) return false
  let diff = 0
  for (let i=0;i<a.length;i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff===0
}
async function staffSave(db, data, name, now, menus) {
  const {agency,tiny,password,admin} = data, username=staffUsername(data.username)
  const update = data.id !== undefined
  if (!username) return fail(400,'Dùng 3–40 ký tự chữ cái không dấu, số, dấu chấm, gạch dưới hoặc gạch ngang. Bắt đầu bằng chữ hoặc số.')
  if (update && (typeof data.id !== 'string' || !lab17Token.test(data.id) ||
      !Number.isInteger(data.revision) || typeof data.enabled !== 'boolean')) return fail()
  const key = update ? data.id : id()
  const reset = password !== '' && password !== undefined
  if ((!update || reset) && !staffStrong(password,username))
    return fail(400,'Đặt mật khẩu từ 12 đến 128 ký tự, khác tên đăng nhập và tránh lặp một ký tự.')
  const salt = reset ? staffRandom(24) : null
  const hash = reset ? await staffHash(password,salt) : null
  const principal = 'local:' + key
  // One atomic statement. Preserve the member ID, assignments and history on conversion.
  const result = update
    ? await db.prepare(`UPDATE OR IGNORE team_accounts SET name=?,agency=?,tiny=?,enabled=?,admin=COALESCE(?,admin),menu_permissions=COALESCE(?,menu_permissions),
        principal=?,username=?,password_salt=COALESCE(?,password_salt),password_hash=COALESCE(?,password_hash),
        joined=CASE WHEN username IS NULL THEN NULL ELSE joined END,revision=revision+1
        WHERE id=? AND revision=? AND (username IS NOT NULL OR ? IS NOT NULL)`)
        .bind(name,agency,tiny,+data.enabled,admin??null,menus,principal,username,salt,hash,key,data.revision,hash).run()
    : await db.prepare(`INSERT OR IGNORE INTO team_accounts
        (id,name,email,principal,agency,tiny,created,username,password_salt,password_hash,admin,menu_permissions) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(key,name,principal,principal,agency,tiny,now,username,salt,hash,admin||0,menus??'{}').run()
  if (result.meta.changes) return json({id:key},update?200:201)
  if (await db.prepare('SELECT 1 FROM team_accounts WHERE username=? AND id<>?').bind(username,key).first())
    return fail(409,'Tên đăng nhập đã được sử dụng. Hãy chọn tên khác.')
  return fail(409,'Kiểm tra mật khẩu mới hoặc tải lại danh sách thành viên rồi thử lại.')
}
function staffResponse(token='') {
  const cookie = staffCookie+'='+token+'; Path=/; Max-Age='+(token?staffLifetime:0)+'; HttpOnly; Secure; SameSite=Strict'
  return Response.json({ok:true},{headers:{...headers,'Set-Cookie':cookie}})
}
async function staffSessionKey(request) {
  const token = (request.headers.get('cookie')||'').split(/;\s*/).find(v=>v.startsWith(staffCookie+'='))?.slice(staffCookie.length+1)
  return /^[a-f0-9]{64}$/.test(token||'') ? lab17Digest(token) : null
}
async function staffAttempt(db,key,now,max) {
  const bucket = await lab17Digest(key)
  const current = await db.prepare(`INSERT INTO staff_limits(bucket,attempts,expires) VALUES(?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END,
      expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING attempts`)
    .bind(bucket,now+900000,now,now).first()
  return current.attempts <= max ? bucket : null
}
async function staffLogin(request,db,values,now) {
  const username = staffUsername(values.username)
  const password = values.password
  const bad = () => fail(401,'Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đã bị khóa.')
  const slow = () => fail(429,'Đã thử đăng nhập quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.')
  const ip = request.headers.get('cf-connecting-ip') || 'unknown'
  if (!await staffAttempt(db,'ip:'+ip,now,60)) return slow()
  if (!username || typeof password!=='string' || !password || password.length>128) return bad()
  const bucket = await staffAttempt(db,'username:'+username,now,8)
  if (!bucket) return slow()
  const member = await db.prepare('SELECT id,revision,enabled,password_salt,password_hash FROM team_accounts WHERE username=?')
    .bind(username).first()
  const hash = await staffHash(password,member?.password_salt || staffRandom(24))
  const match = staffEqual(hash,member?.password_hash || '0'.repeat(64))
  if (!match || !member?.enabled) return bad()
  const token = staffRandom(32)
  const previous = await staffSessionKey(request)
  const result = await db.batch([
    db.prepare(`INSERT INTO staff_sessions(token_hash,member,account_revision,expires)
      SELECT ?,id,revision,? FROM team_accounts WHERE id=? AND revision=? AND enabled=1`)
      .bind(await lab17Digest(token),now+staffLifetime*1000,member.id,member.revision),
    db.prepare('UPDATE team_accounts SET joined=? WHERE id=? AND revision=? AND joined IS NULL').bind(now,member.id,member.revision),
    db.prepare('DELETE FROM staff_limits WHERE bucket=? OR expires<=?').bind(bucket,now),
    db.prepare('DELETE FROM staff_sessions WHERE token_hash=? OR expires<=?').bind(previous,now)
  ])
  return result[0].meta.changes ? staffResponse(token) : bad()
}
function teamSameOrigin(request,url) {
  const origin=request.headers.get('origin'), site=request.headers.get('sec-fetch-site')
  return request.headers.get('x-sang')==='1' && (!site || site==='same-origin' || site==='none') &&
    (!origin || origin===url.origin || origin==='https://workspace.example.invalid') &&
    request.headers.get('content-type')?.split(';')[0].trim()==='application/json'
}
async function staffMember(db,key,now=Date.now()){
  return key && await db.prepare(`SELECT a.id,a.name,a.agency,a.tiny,a.principal,a.enabled,a.revision,a.admin,a.menu_permissions
      FROM staff_sessions s JOIN team_accounts a ON a.id=s.member
      WHERE s.token_hash=? AND s.expires>? AND s.account_revision=a.revision
      AND a.enabled=1 AND a.username IS NOT NULL`).bind(key,now).first()
}
async function staffAPI(request, env, url) {
  const action=url.pathname.slice('/staff-api/'.length)
  const post=request.method==='POST', db=env.DB, now=Date.now()
  if (!teamSameOrigin(request,url) || (!post && request.method!=='GET')) return fail(403)
  const key=await staffSessionKey(request)
  if (post && action==='logout') {
    if (key) await db.prepare('DELETE FROM staff_sessions WHERE token_hash=?').bind(key).run()
    return staffResponse()
  }
  if (post && action==='login') {
    if (Number(request.headers.get('content-length'))>2048) return fail(413)
    const raw=await request.text()
    if (raw.length>2048) return fail(413)
    let values
    try { values=JSON.parse(raw) } catch { return fail() }
    if (!values || typeof values!=='object' || Array.isArray(values)) return fail()
    return staffLogin(request,db,values,now)
  }
  // Never accept an identity from the browser or use the CEO's Sites cookie on this route.
  const member = await staffMember(db,key,now)
  if (!member) return fail(401,'Vui lòng đăng nhập lại.')
  if (!(post?['assign','change',...(member.admin?['account']:[])]:['state','detail']).includes(action)) return fail(403)
  url.pathname='/team-api/'+action
  return teamAPI(request,env,url,member.principal,member)
}
const staffAssets=new Set(['/hub.css','/team.css','/collaboration.js','/sang-lab-os.svg','/favicon.png','/font4.ttf','/font6.ttf'])
function boardAsset(name) {
  const [type,base64]=files[name]
  const bytes=Uint8Array.from(atob(base64),ch=>ch.charCodeAt(0))
  return new Response(bytes,{headers:{...headers,'Content-Type':type+(type.startsWith('text/')?'; charset=utf-8':''),
    'Content-Security-Policy':"default-src 'none'; worker-src 'self'; manifest-src 'self'; frame-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; media-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow'}})
}
