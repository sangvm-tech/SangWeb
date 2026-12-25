// Private stdin/stdout transport. No network listener or visitor identity headers.
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { createInterface } from 'node:readline'
import { createContext, runInContext } from 'node:vm'
const db = new DatabaseSync(process.argv[2], { timeout: 10000 })
db.exec('PRAGMA journal_mode=WAL')
if (!db.prepare("SELECT 1 FROM sqlite_master WHERE name='assignments'").get())
  db.exec(
    readFileSync('drizzle/0000_workspace.sql', 'utf8')
      .replaceAll('CREATE TABLE ', 'CREATE TABLE IF NOT EXISTS ')
      .replace('CREATE INDEX ', 'CREATE INDEX IF NOT EXISTS '),
  )
const DB = {
  prepare(sql) {
    const q = db.prepare(sql)
    return {
      bind(...p) {
        this.p = p
        return this
      },
      all() {
        return { results: q.all(...this.p) }
      },
      first() {
        return q.get(...(this.p || []))
      },
      run() {
        return { meta: q.run(...this.p) }
      },
    }
  },
}
const ctx = createContext({
  Response,
  Request,
  URL,
  TextEncoder,
  crypto,
  console,
  files: {},
  release: 'local',
  config: JSON.parse(readFileSync('worker/office.json', 'utf8')),
})
for (const n of ['chat', 'meeting-chat', 'agency17', 'staff', 'engineering', 'index'])
  runInContext(readFileSync('worker/' + n + '.js', 'utf8').replace('export default {', 'var app={'), ctx)
for await (const line of createInterface({ input: process.stdin })) {
  try {
    const { path, owner, body } = JSON.parse(line)
    // The private Python adapter already checks CEO access and selects an isolated workspace.
    // It must not expose any of the hosted identity or team routes.
    if (!path.startsWith('/runner/') && !/^\/api\/[a-z-]+(?:\?|$)/.test(path)) throw Error('Unknown local route')
    ctx.lab17Owner = await ctx.lab17Digest(owner || '')
    const r = path.startsWith('/runner/')
      ? await ctx.runQueue(DB, path, body, Date.now())
      : await ctx.app.fetch(
          new Request('http://localhost' + path, {
            headers: { 'oai-authenticated-user-id': owner, 'x-nep': '1', 'content-type': 'application/json' },
            method: body ? 'POST' : 'GET',
            body: body ? JSON.stringify(body) : undefined,
          }),
          { DB },
        )
    console.log(JSON.stringify([r.status, await r.json()]))
  } catch {
    console.log(JSON.stringify([500, { error: 'Lỗi xử lý văn phòng' }]))
  }
}
