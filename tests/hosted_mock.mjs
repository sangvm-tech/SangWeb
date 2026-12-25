// Execute built Worker using the real SQLite engine and fixture-only in-memory object store.
import vm from 'node:vm'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createInterface } from 'node:readline'
const sha = (t) => createHash('sha256').update(t).digest('hex')
const code = readFileSync('dist/server/index.js', 'utf8')
  .replace(/const lab17Owner\s*=\s*["'][a-z0-9]+["']/, 'const lab17Owner="' + sha('qa') + '"')
  .replace(/const lab17Service\s*=\s*["'][a-z0-9]+["']/, 'const lab17Service="' + sha('test') + '"')
  .replace("catch(err){return fail(500,", "catch(err){console.error(err.stack);return fail(500,")
  .replace('export default {', 'var app={')
const ctx = vm.createContext({ console, crypto, URL, Response, Headers, Request, TextEncoder, TextDecoder, atob, setTimeout })
vm.runInContext(code, ctx)
const db = new DatabaseSync(':memory:')
db.exec(readFileSync('drizzle/0000_workspace.sql', 'utf8'))
db.prepare('INSERT INTO office_state VALUES(?,?,?)').run(
  'qa',
  7,
  JSON.stringify({ projects: [{ name: 'Kiểm thử di sản', tasks: [] }], extra: [], profile: {} }),
)
db.exec(readFileSync('drizzle/0001_agency17.sql', 'utf8'))
db.exec(readFileSync('drizzle/0002_team.sql', 'utf8'))
db.exec(readFileSync('drizzle/0003_staff.sql', 'utf8'))
db.exec(readFileSync('drizzle/0004_engineering.sql', 'utf8'))
db.exec(readFileSync('drizzle/0005_menu_permissions.sql', 'utf8'))
db.exec(readFileSync('drizzle/0006_site_releases.sql', 'utf8'))
const DB = {
  prepare(sql) {
    const q = db.prepare(sql)
    return {
      p: [],
      bind(...p) {
        this.p = p
        return this
      },
      all() {
        return { results: q.all(...this.p) }
      },
      first() {
        return q.get(...this.p)
      },
      run() {
        return { meta: q.run(...this.p) }
      },
    }
  },
  batch(stmt) {
    db.exec('BEGIN')
    try {
      const rows = stmt.map((q) => q.run())
      db.exec('COMMIT')
      return rows
    } catch(e) { db.exec('ROLLBACK'); throw e }
  },
}
const stored = new Map()
const BUCKET = {
  async put(k, v) {
    stored.set(k, Buffer.from(await new Response(v).arrayBuffer()))
  },
  async head(k) {
    return stored.has(k)
  },
  async get(k) {
    if (!stored.has(k)) return null
    return { json: () => JSON.parse(stored.get(k)), body: stored.get(k) }
  },
  async delete(keys) {
    for (const k of [keys].flat()) stored.delete(k)
  },
}
const pending = []
const cookies = new Map()
async function call(d) {
  const body = d.body ? Buffer.from(d.body, 'base64') : undefined
  const headers = d.service
    ? { 'x-sang-worker': d.service }
    : {
        'oai-authenticated-user-id': d.owner || 'qa',
        'oai-authenticated-user-email': d.email || (d.owner || 'qa')+'@example.test',
        'X-Sang': '1',
        'X-Demo': d.demo ? '1' : '0',
        'Idempotency-Key': d.id || crypto.randomUUID(),
        'Content-Type': 'application/json',
      }
  if (d.anonymous) {
    delete headers['oai-authenticated-user-id']
    delete headers['oai-authenticated-user-email']
  }
  if (d.jar && cookies.has(d.jar)) headers.cookie=cookies.get(d.jar)
  if (d.origin) headers.origin=d.origin
  if (d.jar && d.clone) cookies.set(d.clone,headers.cookie)
  if (d.expire && headers.cookie) db.prepare('UPDATE staff_sessions SET expires=0 WHERE token_hash=?').run(sha(headers.cookie.split('=')[1]))
  let data = body
  if (d.file) {
    delete headers['Content-Type']
    data = new FormData()
    data.append('file', new Blob(['fixture test file']), 'sample.txt')
    data.append('rights', 'true')
    data.append('source', 'fixture')
  }
  const r = await ctx.app.fetch(
    new Request('https://example.test' + d.path, { headers, body: data, method: data ? 'POST' : 'GET' }),
    { DB, BUCKET },
  )
  const cookie = r.headers.get('set-cookie')
  if (d.jar && cookie) {
    if (!/^__Host-sang_staff=[a-f0-9]*; Path=\/; Max-Age=(0|28800); HttpOnly; Secure; SameSite=Strict$/.test(cookie))
      throw Error('Missing secure cookie attributes')
    cookies.set(d.jar,cookie.split(';')[0])
  }
  return { status: r.status, body: Buffer.from(await r.arrayBuffer()).toString('base64') }
}
if (process.argv.includes('--preview')) {
 // Only a test fixture. In-memory SQLite and mock R2, no access to the live relay.
 const {createServer}=await import('node:http')
 const cfg=JSON.parse(readFileSync("agency/roles.json","utf8"))
 const fixture={boot:{roles:cfg.agents,departments:cfg.departments},state:{role:"ceo",settings:{ceo:"QA"},agents:[],departments:[],projects:[],tasks:[],meetings:[],workers:[]}}
 stored.set('state/mock',Buffer.from(JSON.stringify({live:fixture,demo:fixture})))
 db.prepare("INSERT INTO lab17_runtime(id,pulse,generation) VALUES(1,?,'mock')").run(Date.now())
 const option=(name,d)=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:d
 createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://localhost')
   if(u.pathname==='/'||u.pathname==='/hub'){res.writeHead(302,{location:'/engineering'});res.end();return}
   if(u.pathname.startsWith('/lab-worker/')||u.pathname.startsWith('/runner/')||req.method!=='GET'&&!/^\/(eng-api|team-api)\//.test(u.pathname)){res.writeHead(403);res.end();return}
   const headers={'oai-authenticated-user-id':'qa','oai-authenticated-user-email':'qa@example.test','Content-Type':'application/json','X-Sang':'1'}
   const data=[]
   for await(const bytes of req)data.push(bytes)
   const response=await ctx.app.fetch(new Request(u,{headers,method:req.method,body:data.length?Buffer.concat(data):undefined}),{DB,BUCKET})
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))
  }catch{res.writeHead(500);res.end()}
 }).listen(Number(option('--port',4173)),option('--host','127.0.0.1'))
} else for await (const line of createInterface({ input: process.stdin })) {
  const d = JSON.parse(line)
  if (d.wait) {
    console.log(JSON.stringify(await pending.shift()))
    continue
  }
  if (d.start) {
    pending.push(call(d))
    await new Promise((r) => setTimeout(r, 35))
    console.log('{}')
    continue
  }
  console.log(JSON.stringify(await call(d)))
}
