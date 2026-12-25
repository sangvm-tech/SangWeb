'use strict'
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s))
const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  )
const fmt = (x) => (x == null ? 'Chưa có dữ liệu' : Number(x).toLocaleString('vi-VN'))
const cash = (x) => (x == null ? fmt(x) : fmt(x) + ' ₫')
const date = (x) =>
  x
    ? String(x).replace(
        /^(\d{4})-(\d\d)-(\d\d)(T(\d\d:\d\d).*)?$/,
        (_, y, m, d, t, h) => d + '/' + m + '/' + y + (h ? ' · ' + h : ''),
      )
    : 'Chưa đặt'
let roomId = 0,
  scene = null,
  still = false,
  channel = 'all',
  reply = '',
  queueFilter = {},
  activeMode = 'all'
let S,
  B,
  R,
  project = '',
  tiny = false,
  page = 'home',
  demo = sessionStorage.getItem('demo') === '1',
  period = { period: 'today' },
  draft = [],
  template = '',
  formSave,
  taskView = 'list',
  timer,
  renderSeq = 0
const view = $('#view'),
  modal = $('dialog')
const btn = (label, doit, style = '') =>
  `<button type="button" data-do="${esc(doit)}" class="${style}">${esc(label)}</button>`
const jump = (label, key) => btn(label, 'go/' + key, 'small ghost')
const link = (url, label) => `<a href="${esc(url)}" class="small">${esc(label)}</a>`
const tag = (x) =>
  `<span class="pill ${['COMPLETED', 'approved', 'active', 'done', 'paid'].includes(x) ? 'ok' : ['WAITING_CEO', 'BLOCKED', 'FAILED', 'WAITING_INPUT', 'pending'].includes(x) ? 'warn' : ''}">${esc(stateNames[x] || x)}</span>`
const row = (a, b = '') => `<div class="row">${a}<div class="bar">${b}</div></div>`
const bar = (...a) => `<div class="bar">${a.join('')}</div>`
const box = (title, body, action = '') =>
  `<section class="box">${row('<h2>' + esc(title) + '</h2>', action)}${body}</section>`
const title = (s, actions = '', sub = '') =>
  row(
    `<div><p class="eyebrow">${demo ? 'Dữ liệu thử · ' : ''}${tiny ? esc(S.settings.brand) : 'SANG LAB OS'}</p><h1>${esc(s)}</h1>${sub ? '<p>' + esc(sub) + '</p>' : ''}</div>`,
    actions,
  )
const empty = (s = 'Chưa có dữ liệu') => `<div class="empty">${esc(s)}</div>`
const pre = (x) => `<pre>${esc(typeof x === 'string' ? x : JSON.stringify(x, null, 2))}</pre>`
const details = (s, x) => `<details><summary>${esc(s)}</summary>${pre(x)}</details>`
const find = (kind, id) => (S[kind] || []).find((x) => x.id === id)
const current = () => find('projects', project)
const of = (k, p = project) => (S[k] || []).filter((x) => !p || x.project === p)
const pending = () => S.tasks.filter((t) => t.status === 'WAITING_CEO')
const requests = () => (S.requests || []).filter((x) => x.state === 'pending')
const people = () => AgencyTeam.people(B, S)
const who = (id) => people().find((x) => String(x.id) === String(id))
const person = (id) => {
  const a = who(id)||B.engineering?.people.find(p=>p.id===id)
  return a ? a.name + ' · ' + a.title : id || 'Chưa chọn'
}
const opts = (values, v = '', blank = '') =>
  (blank ? `<option value="">${esc(blank)}</option>` : '') +
  values
    .map((item) => {
      const [k, name] = Array.isArray(item) ? item : [item, item]
      return `<option value="${esc(k)}" ${String(v) === String(k) || (Array.isArray(v) && v.includes(k)) ? 'selected' : ''}>${esc(name)}</option>`
    })
    .join('')
const names = (k) => (S[k] || []).map((x) => [x.id, x.title || x.name || x.id])
const roles = () => people().map((x) => [x.id, x.id + ' · ' + person(x.id)])
const templates = () => [...Object.keys(B.templates), ...names('workflows')]
const url = (path, q = {}) => path + '?' + new URLSearchParams({ ...q, demo: +demo })
const filelinks = (ids) =>
  bar(...(ids || []).map((i) => link(url('/v1/files/' + i), '↓ ' + (find('assets', i)?.name || i))))
const exportsFor = (k, q = {}) =>
  S.role !== 'ceo'
    ? ''
    : bar(
        ...['xlsx', 'pdf', 'docx', 'pptx', 'csv'].map((f) =>
          link(url('/v1/export/' + k + '/' + f, q), f.toUpperCase()),
        ),
      )
const list = (key, x, a, b, c = '', style = '') =>
  `<button class="list ${style}" data-do="detail/${key}/${esc(x.id)}"><div>${esc(a)}<small>${esc(b)}</small></div>${c}</button>`
const metric = (a, b, c, act) =>
  `<button class="metric" data-do="${esc(act)}"><span>${esc(a)}</span><b>${esc(b)}</b><small>${esc(c)}</small></button>`
function toast(msg) {
  const el = $('#toast')
  ;(modal.open ? modal : document.body).append(el)
  el.textContent = msg
  el.hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => (el.hidden = true), 5000)
}
async function request(path, body, nonce = crypto.randomUUID()) {
  const isFile = body instanceof FormData
  const init = {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-Sang': '1',
      'X-Demo': String(+demo),
      'Idempotency-Key': nonce,
      ...(isFile ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body ? (isFile ? body : JSON.stringify(body)) : undefined,
  }
  let r
  try {
    r = await fetch(path, init)
  } catch (e) {
    if (!path.startsWith('/v1/do/') && !isFile) throw e
    r = await fetch(path, init)
  }
  if (r.status === 401) {
    location.replace('/signin-with-chatgpt?return_to=/')
    throw Error('Phiên đã hết hạn')
  }
  const v = await r.json().catch(() => {
    throw Error('Không đọc được phản hồi. Hãy tải lại để kiểm tra phiên đăng nhập.')
  })
  if (!r.ok) throw Error(v.error || 'Kiểm tra lại dữ liệu')
  return v
}
const op = (a, d = {}, n) => request('/v1/do/' + a, d, n)
function show(name, html) {
  $('#dt').textContent = name
  $('#inside').innerHTML = html
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function finish() {
  modal.close()
  formSave = null
}
function mapLink(id = '') {
  return link(url('/office', { room: id, project }), 'Văn phòng 3D')
}
const shopWebsite = `<a class="shopWebsite" href="https://store.example.invalid/" target="_blank" rel="noopener noreferrer" title="Mở website chính TinyPop trong thẻ mới">
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" aria-hidden="true"><path d="M3 10v10h18V10M2 9l2-6h16l2 6a3.35 3.35 0 0 1-6.66 0 3.35 3.35 0 0 1-6.68 0A3.35 3.35 0 0 1 2 9ZM9 20v-6h6v6M8.66 9l1-6M15.34 9l-1-6"/></svg>
  Website TinyPop<span class="srWeb"> (mở thẻ mới)</span></a>`
function teamPath(p, task) {
  const scope = (p ? p.tiny : tiny) ? 'tiny' : 'agency'
  const params = new URLSearchParams({scope})
  if (p) params.set('project',p.id)
  if (task) params.set('source',task.id)
  return '/team?' + params
}
function handOff(p, task) {
  return p && S.hosted && S.role==='ceo' && !demo ? link(teamPath(p, task),'Giao cho thành viên') : ''
}
function nav() {
  const left = $('#sidebar'),
    scroll = left.querySelector('nav')?.scrollTop || 0
  left.innerHTML = `<img src="/sang-lab-os.svg" alt="SANG LAB OS"><div class="switch">${btn('Agency', 'agency', tiny ? 'ghost' : 'active') + btn(S.settings.brand, 'tiny', tiny ? 'active' : 'ghost')}</div>${tiny ? shopWebsite : ''}<nav>${S.hosted && S.role==='ceo' && !demo ? `<a class="ghost teamNav" href="${teamPath()}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="7" r="3.5"/><path d="M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a3.5 3.5 0 0 1 0 7m2 2a5 5 0 0 1 4 5v2"/></svg>Thành viên & giao việc</a><a class="ghost teamNav" href="/engineering">Trung tâm kỹ thuật</a>` : ''}${[
    ...(S.role === 'viewer'
      ? [['Theo dõi', 'home projects tasks']]
      : [...(tiny ? shopGroups : groups), system]),
  ]
    .map(
      ([n, keys]) =>
        `<div class="eyebrow">${n}</div>` +
        keys
          .split(' ')
          .map(
            (k, i) =>
              `<button class="${page === k ? 'active' : 'ghost'}" data-do="go/${k}">${ico(i)}${labels[k]}</button>`,
          )
          .join(''),
    )
    .join(
      '',
    )}${S.role === 'ceo' ? mapLink(tiny ? 21 : '') : ''}${S.role === 'ceo' && !demo ? '<a class="ghost" href="/office?archive=1">Hồ sơ cũ · v15</a>' : ''}${S.hosted?'<a class="ghost teamNav installLink" href="/app"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4"/></svg>Cài app điện thoại</a>':''}</nav><div>${bar('<span class="avatar">' + esc(S.settings.ceo.slice(-4, -3).toUpperCase()) + '</span>', `<div><strong>${esc(S.viewer?.name||S.settings.ceo)}</strong><br><small>${S.viewer?.local?'Quản trị viên':esc(S.role.toUpperCase())} · Cloud ${globalThis.SangRelease?.label || ''}</small></div>`)}${btn('Đăng xuất', 'logout', 'ghost small')}</div>`
  left.querySelector('nav').scrollTop = scroll
  $('#top').innerHTML =
    `<button id="menu" aria-label="Mở menu" data-do="menu">☰</button><select aria-label="Dự án đang xem" id="project">${opts(names('projects'), project, 'Mọi dự án')}</select><div class="bar"><small class="clock">${date(S.at)}</small>${S.hosted&&!demo?'<span class="pill '+(S.hosted.online?'ok':'warn')+'">'+(S.hosted.online?'Live':'Bản lưu')+'</span>':''}${btn(demo ? 'DEMO · Thoát' : 'Thử nghiệm', 'demo', demo ? 'active' : 'ghost')}${btn('Duyệt · ' + (pending().length + requests().length), 'go/approve', 'active')}${btn('↻', 'refresh', 'ghost')}</div>`
  document.body.classList.toggle('tiny', tiny)
}
async function load() {
  const seq = ++renderSeq
  const data = await request('/v1/state')
  if (seq !== renderSeq) return
  if (!B || (data.departments || []).some(d => !B.departments.some(x => +x.id === +d.id)))
    B = await request('/v1/boot')
  const report =
    page === 'dashboard' && data.role !== 'viewer'
      ? data.dayReport && period.period === 'today' && !period.sku && !period.category && !period.channel
        ? data.dayReport
        : await op('report', period)
      : null
  if (seq !== renderSeq) return
  S = data
  R = report
  const entry = arrival
  arrival = null
  if (entry) {
    const dept = B.departments.find(x => +x.id === +entry.get('room'))
    if (dept) roomId = +dept.id
    if (find('projects', entry.get('project'))) project = entry.get('project')
    if (page === 'messages' && channels17().has(entry.get('channel'))) channel = entry.get('channel')
  }
  if (!current()) project = ''
  nav()
  render()
  if (entry && page === 'officeLive' && who(entry.get('employee'))) await handle('person/' + entry.get('employee'))
}
async function go(k) {
  page = k
  finish()
  document.body.classList.remove('open')
  await load()
  window.scrollTo(0, 0)
}
const mode = [
  ['semi', 'Bán tự động'],
  ['manual', 'Thủ công'],
  ['auto', 'Tự động nội bộ'],
]
function home() {
  const active = S.projects.filter((p) => p.state === 'active'),
    waiting = S.tasks.filter((t) => ['BLOCKED', 'WAITING_INPUT', 'FAILED'].includes(t.status))
  return `<section class="box hero"><div class="row"><div class="eyebrow">SANG LAB OS ${globalThis.SangRelease?.label || ''} · ${new Date().toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })}</div><div class="bar">${jump('Khu tự trị', 'officeLive')}${mapLink()}</div></div><h1>Chào ${esc(S.settings.ceo.split(' ').at(-1))}, hôm nay mình làm gì?</h1><p>Giao mục tiêu cho quản lý dự án. Bạn có thể bổ sung ngân sách, tài liệu và mốc duyệt trước khi chạy.</p><form id="quick"><textarea name="brief" aria-label="Yêu cầu cho giám đốc" required maxlength="8000" placeholder="Ví dụ, chuẩn bị nội dung ra mắt bộ móc khóa in 3D trên Facebook…"></textarea>${row(`<select name="template" aria-label="Chọn mẫu">${opts(templates(), '', 'Tự chọn quy trình')}</select>`, btn('Chi tiết', 'brief', 'ghost') + '<button class="primary">Giao dự án →</button>')}</form></section>
 <div class="stats">${metric('Dự án đang chạy', active.length, S.projects.length + ' dự án trong sổ', 'go/projects') + metric('Đang xử lý', S.tasks.filter((t) => ['IN_PROGRESS', 'REVISING'].includes(t.status)).length, S.tasks.filter((t) => t.status === 'READY').length + ' việc sẵn sàng', 'go/tasks') + metric('Cần bạn duyệt', pending().length + requests().length, 'Công việc và đề nghị', 'go/approve') + metric('Cần hỗ trợ', waiting.length, 'Thiếu đầu vào hoặc gặp lỗi', 'attention')}</div>
 <div class="two">${box('Dự án gần đây', S.projects.length ? projectRows(S.projects.slice(-5).reverse()) : previousWork(false) || empty('Chưa có dự án'), jump('Xem hết', 'projects')) + box('Việc cần chú ý', taskRows([...pending(), ...waiting].slice(0, 6)), jump('Mở danh sách', 'tasks'))}</div>
 ${departmentStats()}${box('Nhân sự & công cụ', '<p>' + (people().length+(B.engineering?45:0)) + ' hồ sơ AI thuộc ' + B.departments.length + ' phòng ban. Mỗi tiến trình chạy độc lập với trình duyệt.</p>' + bar(...['agency', 'media'].map((k) => tag(k + ' · ' + (S.workers.some((w) => w.channel === k && Date.now() / 1000 - w.seen < 90) ? 'vừa hoạt động' : 'chưa có tín hiệu')))), jump('Xem nhân sự', 'agents') + jump('Kiểm tra kết nối', 'integrations'))}`
}
function projectRows(ps) {
  return (
    ps
      .map((x) => {
        const t = of('tasks', x.id)
        return list(
          'projects',
          x,
          x.title,
          t.filter((y) => y.status === 'COMPLETED').length + '/' + t.length + ' việc · ' + date(x.deadline),
          tag(x.state),
        )
      })
      .join('') || empty('Bạn chưa có dự án trong phạm vi này')
  )
}
function taskRows(ts) {
  return (
    ts
      .map((t) => list('tasks', t, t.title, person(t.assigned_agent) + ' · v' + t.version, tag(t.status)))
      .join('') || empty()
  )
}
function tasks() {
  const ts = of('tasks')
  const panel =
    taskView === 'list'
      ? box('Phân công', taskRows(ts))
      : taskView === 'gantt'
        ? gantt(ts)
        : `<div class="board">${['Chờ', 'Đang làm', 'Chờ CEO', 'Xong']
            .map(
              (n, i) =>
                `<div class="lane"><h3>${n}</h3>${ts
                  .filter(
                    (t) =>
                      i ===
                      (t.status === 'COMPLETED'
                        ? 3
                        : t.status === 'WAITING_CEO'
                          ? 2
                          : ['IN_PROGRESS', 'REVISING', 'READY'].includes(t.status)
                            ? 1
                            : 0),
                  )
                  .map(
                    (t) =>
                      `<button data-do="detail/tasks/${t.id}">${esc(t.title)}<small>${esc(person(t.assigned_agent))}</small>${tag(t.status)}</button>`,
                  )
                  .join('')}</div>`,
            )
            .join('')}</div>`
  return (
    title('Công việc', btn('Giao việc hỗ trợ', 'support', 'primary')) +
    row(
      bar(
        ...[
          ['list', 'Danh sách'],
          ['board', 'Kanban'],
          ['gantt', 'Gantt'],
        ].map(([k, n]) => btn(n, 'layout/' + k, k === taskView ? 'active' : '')),
      ),
      exportsFor('tasks', { project }),
    ) +
    panel
  )
}
const schemas = {
  clients: 'name! industry contact',
  brands: 'name! client! audience tone products usp colors website guideline:* avoid:*',
  messages: 'title! body:*! channel task files mention',
  channels: 'name! body:*',
  sources: 'title! url! text:*! published:date confidence verified:?',
  memory: 'title! scope! target client brand text:*! source! verified:?',
  content:
    'title! date:date platform campaign phase pillar audience angle hook body:* cta hashtags visual asset discussion:* author reviewer',
  customers: 'name! phone consent:?',
  tickets: 'name! customer body:*! tag! negative:? state',
  campaigns: 'name! date:date body:* status',
  community: 'name! url rules:* body:*',
  kol: 'name! url quote:# source body:*',
  ads: 'name! budget:# spend:# clicks:# views:# orders:# revenue:#',
  events: 'name! date:date body:*',
  releases: 'name! status body:*',
  webstats: 'name! sku! views:#! purchases:#! visits:# carts:# checkout_error:? source!',
  categories: 'name! theme color banner font layout',
  printers: 'name! model material allowed nozzle color layer kw:# change_minutes:# maintenance:?',
  expenses: 'name! category! amount:#! date:date! proof!',
  materials: 'sku! name! group! unit_cost:#! stock:# minimum:# spec:json',
  products: 'sku! name! category! price:# minimum:# description:* spec:json images:json bom:json recipe:json',
  orders: 'customer method! channel deadline:date sku qty:# lines:json',
  promotions: 'name! terms:*!',
}
const scoped =
  'messages meetings assets sources content campaigns community kol events ads releases reports memory reviews approvals deliverables runs usage expenses'.split(
    ' ',
  )
function cell(k, v) {
  if (v == null) return '—'
  if (k === 'client') return esc(find('clients', v)?.name || v)
  if (k === 'agent') return esc(person(v))
  if (k === 'task') return esc(find('tasks', v)?.title || v)
  if (['created', 'stamp', 'date', 'updated', 'deadline', 'start', 'end', 'at'].includes(k)) return esc(date(v))
  if (['total', 'price', 'unit_cost', 'amount', 'cost', 'budget', 'spend'].includes(k)) return cash(v)
  if (['status', 'state', 'payment'].includes(k)) return tag(v)
  if (typeof v === 'boolean') return v ? 'Có' : 'Không'
  return esc(String(v).slice(0, 150))
}
function table(k, xs) {
  const fields = (columns[k] || 'name created').split(' ')
  return !xs.length
    ? empty()
    : `<div class="scroll"><table><thead><tr>${fields.map((f) => '<th>' + esc(fieldNames[f] || f) + '</th>').join('')}<th></th></tr></thead><tbody>${xs.map((x) => `<tr>${fields.map((f) => '<td>' + cell(f, x[f]) + '</td>').join('')}<td>${x.id ? btn('Mở', 'detail/' + k + '/' + x.id, 'small') : ''}</td></tr>`).join('')}</tbody></table></div>`
}
function ledger(k) {
  const xs = of(k, scoped.includes(k) && !(tiny && k === 'expenses') ? project : '')
    .slice()
    .reverse()
  if (k === 'content') xs.sort((a, b) => String(a.date).localeCompare(String(b.date)))
  let extra =
    {
      content:
        S.role === 'ceo' && project
          ? btn('Giao viết bài', 'draftPosts', 'primary') +
            link(url('/v1/export/editorial/xlsx', { project }), '↓ Kế hoạch và báo cáo')
          : '',
      assets: btn('↑ Tải tệp', 'upload', 'primary'),
      sync:
        btn('Nhập gói đã ký', 'import', 'primary') +
        (!demo ? link(url('/v1/export/shop/json'), 'Xuất tiến độ') : ''),
      alerts: btn('Rà soát', 'watch'),
      meetings: btn('Mở cuộc họp', 'meeting', 'primary'),
      messages: btn('Mở cuộc họp', 'meeting'),
      materials: btn('Nhập / xuất', 'stock'),
      products: btn('Nhập / xuất', 'stock'),
      memory: btn('Tìm toàn văn', 'search'),
    }[k] || ''
  if (schemas[k]) extra += btn('＋ Thêm', 'new/' + k, 'primary')
  if (k === 'reports' && tiny)
    extra += btn('Đối soát kho và tiền', 'reconcile') + btn('Lưu báo cáo', 'saveReport', 'primary')
  const sub =
    k === 'sync'
      ? 'Có thể đối soát bằng tệp ký hoặc bật đồng bộ trên máy chủ.'
      : k === 'materials'
        ? 'Nhựa theo gram, đơn giá theo kg. Các vật tư khác tính theo đơn vị.'
        : k === 'messages'
          ? 'Tin nhắn và bàn giao của dự án. Mở phòng họp để góp ý trước khi chốt.'
          : ''
  const exports = ['sync', 'stock_movements', 'audit'].includes(k)
    ? ''
    : exportsFor(k, scoped.includes(k) && !(tiny && k === 'expenses') ? { project } : {})
  return (
    title(labels[k], extra, sub) +
    (k === 'sync'
      ? syncPanel()
      : k === 'production'
        ? schedulePanel()
        : k === 'alerts'
          ? bar(jump('Quy tắc', 'rules'), jump('Việc liên phòng', 'handoffs'))
          : '') +
    box(
      xs.length + ' bản ghi',
      table(k, xs),
      '<input id="filter" placeholder="Tìm trong bảng" aria-label="Tìm trong bảng">',
    ) +
    exports
  )
}
function directory() {
  return (
    title(
      'Nhân sự AI',
      btn('Thêm phòng', 'department') + btn('＋ Tạo từ vai trò', 'clone', 'primary'),
      people().length + ' hồ sơ · ' + B.departments.length + ' phòng ban',
    ) +
    bar(
      `<input placeholder="Tên, vai trò…" id="filter" aria-label="Tìm nhân viên"><select id="dept" aria-label="Phòng ban">${opts(
        B.departments.map((x) => [x.id, x.name]),
        tiny ? 21 : '',
        'Tất cả phòng',
      )}</select>`,
    ) +
    B.departments
      .map(
        (d) =>
          `<div class="dept" data-id="${d.id}" ${tiny && d.id !== 21 ? 'hidden' : ''}>${box(
            d.name,
            '<div class="grid">' +
              people()
                .filter((x) => x.department === d.id)
                .map((x) => {
                  const jobs = S.tasks.filter(
                    (t) => t.assigned_agent === x.id && ['READY', 'IN_PROGRESS', 'REVISING'].includes(t.status),
                  )
                  return `<button class="list employee" data-do="person/${x.id}"><span class="avatar">${esc(x.name[0])}</span><div>${esc(x.name)}<small>${esc(x.title)}</small></div>${jobs.length ? tag(jobs.length + ' việc') : ''}</button>`
                })
                .join('') +
              '</div>' +
              details('Quy trình và đầu ra', d.workflow.concat(d.outputs)),
          )}</div>`,
      )
      .join('')
  )
}
const periods = [
  ['today', 'Hôm nay'],
  ['yesterday', 'Hôm qua'],
  ['week', 'Tuần này'],
  ['7', '7 ngày'],
  ['30', '30 ngày'],
  ['90', '90 ngày'],
  ['month', 'Tháng này'],
  ['quarter', 'Quý này'],
  ['year', 'Năm nay'],
  ['custom', 'Tùy chọn'],
]
const metrics = {
  revenue: 'Doanh thu thuần',
  profit: 'Lợi nhuận ước tính',
  orders: 'Đơn đã tạo',
  sold: 'Sản phẩm bán',
  received: 'Tiền thực thu',
  cogs: 'Giá vốn',
  expenses: 'Chi phí đã nhập',
  due: 'Còn phải thu',
  aov: 'Giá trị TB / đơn',
  customers: 'Khách mua',
  cancelled: 'Đơn hủy',
  returns: 'Đơn có hoàn',
}
function operationsPanel() {
  if (!R.trends) return ''
  const t = R.trends,
    w = t.website,
    m = t.advertising
  const rate = (x, y) =>
    x == null || !y
      ? 'Chưa có dữ liệu'
      : ((100 * x) / y).toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + '%'
  const item = (n, v) => row('<small>' + esc(n) + '</small>', '<strong>' + esc(v) + '</strong>')
  const stock = S.products.filter((p) => p.available <= p.minimum)
  return (
    '<div class="two">' +
    box(
      'Website và quảng cáo',
      item('Lượt truy cập', fmt(w.visits)) +
        item('Thêm vào giỏ / lượt xem', rate(w.carts, w.views)) +
        item('Lượt mua / lượt xem', rate(w.purchases, w.views)) +
        item('Sự cố checkout ghi nhận', fmt(t.checkout_errors)) +
        item('Chi quảng cáo đã báo', cash(m.spend)) +
        '<p>Nguồn từ số liệu nhập trong kỳ. Ghi chi phí vào sổ để tính lãi.</p>',
      jump('Website', 'webstats') + jump('Quảng cáo', 'ads'),
    ) +
    box(
      'Xưởng và kho',
      item('Tỷ lệ lỗi', t.fault_pct == null ? 'Chưa có dữ liệu' : t.fault_pct + '%') +
        item('Đơn tới hạn', fmt(R.operations.late.length)) +
        item('SKU tới ngưỡng tồn', fmt(stock.length)) +
        stock
          .slice(0, 4)
          .map((x) => list('products', x, x.name, x.id, tag(x.available + ' còn lại')))
          .join('') +
        details('Hiệu suất máy', t.machines),
      jump('Lịch in', 'production'),
    ) +
    box(
      'Tài chính',
      item('Lợi nhuận gộp', cash(R.gross_profit)) +
        item('Biên ước tính', R.margin == null ? 'Chưa có dữ liệu' : R.margin + '%') +
        item('Tỷ lệ hủy đơn', rate(R.cancelled, R.orders)) +
        item('Đơn giao có hoàn', rate(R.returns, R.ids.length)) +
        details('Chi phí theo nhóm', R.breakdown),
      jump('Sổ chi phí', 'expenses'),
    ) +
    box(
      'Kênh bán và dự báo',
      Object.entries(t.by_channel)
        .map(([key, v]) => item(key, cash(v)))
        .join('') +
        details('Theo danh mục', t.by_category) +
        (t.forecast
          ? item('30 ngày kế tiếp', cash(t.forecast.next_30_days)) + '<p>' + esc(t.forecast.formula) + '</p>'
          : empty('Dự báo cần kỳ từ 14 ngày và tối thiểu 7 ngày có bán.')),
    ) +
    '</div>'
  )
}
function dashboard() {
  if (!R) return empty('Cần quyền vận hành để xem báo cáo')
  const days = Object.entries(R.daily).sort(),
    max = Math.max(1, ...Object.values(R.daily))
  const chart = days.length
    ? `<div class="bars">${days.map(([d, val]) => `<button style="min-height:3px;padding:0;height:${Math.max(2, (100 * val) / max)}%" title="${date(d)} · ${cash(val)}" aria-label="${date(d)}" data-do="day/${d}"></button>`).join('')}</div>` +
      row('<small>' + date(days[0][0]) + '</small>', '<small>' + date(days.at(-1)[0]) + '</small>')
    : empty('Chưa có đơn giao trong kỳ')
  const sel = (k, label, values) =>
    `<select name="${k}" aria-label="${label}">${opts(values, period[k], label)}</select>`
  const filter = `<form id="period" class="bar"><select name="period" aria-label="Kỳ">${opts(periods, period.period)}</select><input type="date" name="start" aria-label="Từ" value="${esc(period.start)}" ${period.period !== 'custom' ? 'hidden' : ''}><input type="date" name="end" aria-label="Đến" value="${esc(period.end)}" ${period.period !== 'custom' ? 'hidden' : ''}>${sel('sku', 'Sản phẩm', names('products')) + sel('category', 'Danh mục', [...new Set(S.products.map((x) => x.category))]) + sel('channel', 'Kênh', [...new Set(S.orders.map((x) => x.channel))])}<button>Áp dụng</button></form>`
  const kpi = Object.entries(metrics).map(([k, n]) => {
    const f = ['orders', 'sold', 'customers', 'cancelled', 'returns'].includes(k) ? fmt : cash
    return metric(
      n,
      f(R[k]),
      k === 'profit' && R[k] != null && R.expenses === null
        ? 'Chưa nhập chi phí vận hành'
        : 'Kỳ trước · ' + f(R.previous[k]),
      'metric/' + k,
    )
  })
  const needs = [
    ['production', 'Sản phẩm cần in', R.printing],
    ['requests', 'Đề nghị chờ duyệt', requests().length],
    ['alerts', 'Cảnh báo đang mở', S.alerts.filter((x) => !x.resolved).length],
    ['tickets', 'Yêu cầu hỗ trợ', S.tickets.filter((x) => x.state !== 'closed').length],
  ]
  return (
    title(
      S.settings.brand,
      btn('＋ Tạo đơn', 'new/orders', 'primary') + btn('Lưu báo cáo', 'saveReport'),
      date(R.start) + ' – ' + date(R.end) + ' · ' + date(R.at),
    ) +
    filter +
    `<div class="stats">${kpi.slice(0, 4).join('')}</div>
 <div class="two">${box('Doanh thu theo ngày', chart + '<p>' + esc(R.source) + '</p>', tag(R.growth ? R.growth + '% so kỳ trước' : 'Chưa đủ kỳ so sánh')) + box('Cần xử lý · toàn sổ', needs.map(([k, n, v]) => `<button class="list" data-do="go/${k}"><div>${n}</div>${tag(v + ' →')}</button>`).join('') + R.priorities.map((x) => '<p>' + esc(x) + '</p>').join(''), btn('Rà soát', 'watch', 'small'))}</div>
 <section class="box hero"><h2>Hỏi quản lý TinyPop</h2><p>Tra cứu nhanh dữ liệu nội bộ theo từ khóa hoặc chuyển yêu cầu sang dự án.</p><form id="ask" class="row"><input style="flex:1;max-width:none" name="question" aria-label="Câu hỏi" placeholder="Tháng này lời bao nhiêu?" required><button class="primary">Hỏi →</button></form></section>
 <div class="stats">${kpi.slice(4).join('')}</div>` +
    box(
      'Sản phẩm bán chạy',
      Object.entries(R.ranking)
        .map(([k, v]) =>
          list(
            'products',
            find('products', k),
            find('products', k)?.name || k,
            k + ' · ' + v.qty + ' chiếc',
            tag(cash(v.revenue)),
          ),
        )
        .join('') || empty(),
      jump('Sản phẩm', 'products'),
    ) +
    operationsPanel() +
    exportsFor('business', period)
  )
}
function render() {
  let html
  if (scene && page !== 'officeLive') {
    scene.dispose()
    scene = null
  }
  if (S.role === 'viewer' && !['home', 'tasks', 'projects'].includes(page)) page = 'home'
  switch (page) {
    case 'messages':
      html = chatPanel()
      break
    case 'officeLive':
      html = officePanel()
      break
    case 'rules':
      html = rulesPanel()
      break
    case 'handoffs':
      html = handoffPanel()
      break
    case 'assistant':
      html =
        title('TinyPop Business Assistant') +
        box(
          'Hỏi theo số liệu trong sổ',
          '<p>Chọn một câu hỏi hoặc nhập câu của bạn. Với yêu cầu mở, hãy tạo dự án để nhân viên AI xử lý.</p><form id="ask"><textarea name="question" required aria-label="Câu hỏi" placeholder="Hôm nay tôi bán được bao nhiêu tiền?"></textarea><button class="primary">Tra cứu và phân công</button></form>',
        ) +
        bar(
          ...[
            'Tháng này tôi lời bao nhiêu?',
            'Tôi có đủ nguyên liệu để in 100 clicker không?',
            'Đơn hàng nào đang có nguy cơ trễ?',
            'Tăng giá clicker thêm 5.000 đồng thì sao?',
            'Tạo kế hoạch content 30 ngày cho TinyPop',
          ].map((n, i) => btn(n, 'suggest/' + i)),
        )
      break
    case 'home':
      html =
        S.role === 'viewer'
          ? title('Theo dõi dự án') + box('Dự án', projectRows(S.projects))
          : home() + (S.projects.length ? previousWork(true) : '')
      break
    case 'dashboard':
      html = dashboard()
      break
    case 'projects':
      html =
        title('Dự án', btn('＋ Dự án mới', 'brief', 'primary')) +
        box('Dự án hiện tại', projectRows(S.projects.slice().reverse())) +
        previousWork(true)
      break
    case 'tasks':
      html = tasks()
      break
    case 'agents':
      html = (B.engineering&&!demo?box('Khối kỹ thuật','<p>50 vai trò chuyên môn · 10 nhóm · 16 phòng</p>',link('/engineering?view=people','Đội kỹ thuật')):'')+directory()
      break
    case 'approve':
      html =
        title('Chờ CEO duyệt', jump('Lịch sử', 'approvals')) +
        box('Công việc', taskRows(pending()), pending().some(t=>!t.eng) ? btn('Chọn nhiều', 'bulk', 'small') : '') +
        box('Đề nghị TinyPop', table('requests', requests()))
      break
    case 'builder':
      html = builder()
      break
    case 'cost':
      html =
        title('Tính giá thành', btn('Dùng thông số mẫu', 'example')) +
        box(
          'Chi phí một mẻ',
          '<p>Creality SparkX i7 · 0,4 mm · lớp 0,16 mm · PETG. Mẫu dùng 110.000 ₫/kg. Thử đổi thành 180.000 ₫/kg để so sánh hai lần tính.</p><p>Chỉ nhập số 0 nếu xác nhận không phát sinh khoản đó. Giá nhựa theo kg, số gram cho cả mẻ.</p><form id="calc"><div class="three" id="inputs">' +
            calc({}) +
            '</div><button class="primary">Tính giá vốn và giá đề xuất</button></form>',
        )
      break
    case 'settings':
      html =
        title('Cài đặt') +
        box('Điều hành', pre(S.settings), btn('Chỉnh sửa', 'config', 'primary')) +
        box(
          'An toàn dữ liệu',
          '<p>Không xuất bản, gửi dữ liệu hoặc ra lệnh cho thiết bị vật lý. Dữ liệu thử tách khỏi sổ chính.</p>',
          btn(demo ? 'Tạo 6 dự án DEMO' : 'Mở vùng thử nghiệm', demo ? 'seed' : 'demo'),
        )
      break
    case 'integrations':
      html =
        title('Kết nối', '', 'Kiểm tra nội bộ. Khóa chỉ cấu hình trên máy chủ.') +
        '<div class="grid">' +
        B.connectors
          .map((n, i) => {
            const x = S.integrations?.find((k) => k.name === n)
            return box(
              n,
              '<p>' +
                esc(x?.status || 'Chưa kiểm tra') +
                '</p>' +
                (x ? '<small>' + date(x.tested) + '</small>' : ''),
              btn('Kiểm tra', 'test/' + i, 'small'),
            )
          })
          .join('') +
        '</div>'
      break
    default:
      html = ledger(page)
  }
  const offline = S.hosted && !S.hosted.online
  const cloudBar = offline
    ? box(
        'Đang xem bản đã lưu',
        '<p>Máy xử lý đang nghỉ. Dữ liệu được lưu đến ' +
          date(S.at) +
          '. Các thay đổi mới chưa thể gửi.</p>',
        link('/office?archive=1', 'Hồ sơ cũ') + btn('Kiểm tra lại', 'refresh'),
      )
    : ''
  const newer = S.hosted?.release && S.hosted.release !== document.documentElement.dataset.release
  if(newer)globalThis.SangRelease?.check()
  const changed = newer && !globalThis.SangRelease
  view.innerHTML =
    cloudBar +
    (changed ? row(tag('Đã có bản cập nhật'), btn('Tải lại', 'refreshApp')) : '') +
    (demo ? row(tag('DEMO · Dữ liệu riêng'), btn('Nạp dự án mẫu', 'seed', 'small')) : '') +
    html
  if (page === 'officeLive' && typeof OfficeScene !== 'undefined') mountOffice()
  if (page === 'messages') {
    const feed = $('#feed')
    if (feed) feed.scrollTop = feed.scrollHeight
  }
}
function fields(spec, initial = {}, choices = {}, custom = {}) {
  return spec
    .split(' ')
    .filter(Boolean)
    .map((part) => {
      const req = part.endsWith('!'),
        [k, type] = part.replace('!', '').split(':'),
        v = initial[k] ?? '',
        select = choices[k],
        attrs = `name="${k}" ${req ? 'required' : ''}`,
        multi = type === 'multi'
      let input
      if (select)
        input = `<select ${attrs} ${multi ? 'multiple' : ''}>${opts(select, v, multi ? '' : 'Chọn…')}</select>`
      else if (type === '*' || type === 'json')
        input = `<textarea ${attrs} ${type === 'json' ? 'data-json="1"' : ''}>${esc(typeof v === 'object' ? JSON.stringify(v, null, 2) : v)}</textarea>`
      else if (type === '?') input = `<input type="checkbox" ${attrs} ${v ? 'checked' : ''}>`
      else
        input = `<input type="${type === '#' ? 'number' : type || 'text'}" ${type === '#' ? 'step="any"' : ''} ${attrs} value="${esc(v)}">`
      return `<label class="${['*', 'json', 'multi'].includes(type) ? 'wide' : ''}">${esc(custom[k] || fieldNames[k] || k)}${req ? ' *' : ''}${input}</label>`
    })
    .join('')
}
function read(form) {
  const d = {}
  for (const x of form.elements) {
    if (!x.name || x.disabled) continue
    if (x.type === 'checkbox') {
      d[x.name] = x.checked
      continue
    }
    if (x.multiple) {
      d[x.name] = Array.from(x.selectedOptions).map((o) => o.value)
      continue
    }
    if (x.type === 'file') {
      d[x.name] = x.files[0]
      continue
    }
    const v = x.value.trim()
    if (!v) continue
    if (x.dataset.json) {
      try {
        d[x.name] = JSON.parse(v)
      } catch {
        throw Error('Sai JSON ở ô ' + x.name)
      }
    } else d[x.name] = x.type === 'number' ? Number(v) : v
  }
  return d
}
function edit(title, spec, save, d = {}, choices = {}, more = {}, intro = '', send = 'Lưu') {
  formSave = save
  show(
    title,
    intro +
      `<form id="edit"><div class="two">${fields(spec, d, choices, more)}</div><button class="primary">${send}</button></form>`,
  )
}
const calc = (d) =>
  fields(
    'kg:#! grams:#! batch:#! good:# kw:# hours:# kwh:# support:# purge:# components:# package:# labor:# wear:# other:# fee:# margin:# price:# machines:# hours_day:# investment:#',
    d,
  )
const refs = () => ({
  client: names('clients'),
  brand: names('brands'),
  project: names('projects'),
  agent: roles(),
  task: names('tasks'),
  customer: names('customers'),
  files: names('assets'),
})
const planned = (d = {}) =>
  edit(
    'Giao dự án',
    'title template brief:*! client brand deadline:date budget:# mode rounds:# assets:multi',
    async (body) => {
      const x = await op('plan', { ...body, tiny })
      project = x.id
      await go('tasks')
    },
    { mode: S.settings.mode, ...d },
    {
      ...refs(),
      mode,
      template: templates(),
      assets: S.assets.filter((a) => !a.project).map((a) => [a.id, a.name]),
    },
    { template: 'Quy trình · để trống để tự chọn' },
    tiny ? '<p>Dự án nội bộ TinyPop. Để trống khách hàng và thương hiệu.</p>' : '',
    'Lập kế hoạch và giao việc',
  )
function create(k, id) {
  let spec = schemas[k],
    initial = {},
    choices = {
      ...refs(),
      group: B.groups,
      scope: ['company', 'ceo', 'client', 'brand', 'project', 'agent', 'task', 'department', 'lesson', 'tiny'],
      method: [
        ['cod', 'COD'],
        ['transfer', 'Chuyển khoản'],
        ['vietqr', 'VietQR'],
      ],
    },
    extra = '',
    x = find(k, id)
  const kinds = { materials: 'material', products: 'product', orders: 'order', promotions: 'promotion' }
  if (scoped.includes(k) && !(tiny && k === 'expenses')) {
    initial.project = project
    spec =
      'project' +
      ('sources content campaigns community kol ads events releases'.split(' ').includes(k) ? '! ' : ' ') +
      spec
  }
  if (k === 'content') {
    choices.asset = S.assets.filter((a) => a.rights && a.kind === 'image').map((a) => [a.id, a.name])
    extra =
      '<p>Chỉ đặt tiêu đề để tạo mục kế hoạch hoặc điền nội dung để lưu bản nháp. Bài DREAME cần dưới 180 từ và 3–5 gợi ý thảo luận.</p>'
  }
  if (k === 'materials')
    extra = '<p>Tồn nhựa tính theo g và đơn giá theo kg. Các vật tư khác tính theo đơn vị.</p>'
  if (k === 'products') {
    initial = x ? { ...x, sku: x.id } : { category: B.categories[0] }
    extra =
      '<p>Định mức mỗi chiếc dùng mã kho, ví dụ [{"sku":"PETG","qty":15}]. Công thức mẻ ví dụ {"batch":25,"hours":8,"kwh":4000}. Bổ sung kw, labor, wear, other và components, package nếu không có trong định mức. Giá mới cần CEO duyệt.</p>'
  }
  if (k === 'orders') {
    initial.method = 'cod'
    initial.qty = 1
    choices.sku = S.products
      .filter((x) => x.status === 'approved')
      .map((x) => [x.id, x.id + ' · ' + x.name + ' · ' + cash(x.price)])
    extra =
      '<p>Chọn một sản phẩm và số lượng hoặc nhập nhiều dòng. Mỗi dòng ghi mã SKU và số lượng, ví dụ [{"sku":"TP-1","qty":2}]. Đơn chỉ được ghi vào sổ nội bộ.</p>'
  }
  if (k === 'memory' && tiny) initial.scope = 'tiny'
  if (k === 'messages') spec = spec.replace(' files ', ' files:multi ')
  if (k === 'webstats') choices.sku = names('products')
  edit(
    labels[k],
    spec,
    async (d) => {
      if (k === 'orders') {
        if (d.sku && d.lines) throw Error('Chọn một cách nhập dòng hàng')
        if (!d.sku && !d.lines) throw Error('Chọn sản phẩm có giá đã duyệt')
        d.lines = d.lines || [{ sku: d.sku, qty: d.qty }]
        delete d.sku
        delete d.qty
      }
      if (x) {
        if (x.id !== d.sku) throw Error('Không thay mã SKU khi cập nhật')
        d.v = x.v
      }
      await op(kinds[k] || 'record', kinds[k] ? d : { ...d, kind: k })
    },
    initial,
    choices,
    { lines: 'Tùy chọn nhiều dòng (JSON)', recipe: 'Công thức mẻ (JSON)', bom: 'Định mức (JSON)' },
    extra,
  )
}
const actions = {
  pause: 'Tạm dừng',
  resume: 'Tiếp tục',
  cancel: 'Hủy',
  brief: 'Đổi yêu cầu',
  approve: 'Duyệt',
  reject: 'Từ chối',
  retry: 'Chạy lại',
  input: 'Bổ sung',
  reassign: 'Đổi người',
  revise: 'Yêu cầu sửa',
  feedback: 'Góp ý',
  payment: 'Ghi nhận đã thu',
  pack: 'Xác nhận đóng gói',
  ship: 'Giao vận',
  deliver: 'Đã giao',
  return: 'Nhận trả',
  refund: 'Đề nghị hoàn tiền',
  refund_confirm: 'Ghi đã hoàn tiền',
  close: 'Hoàn tất',
  schedule: 'Xếp lại lịch',
  start: 'Đã bắt đầu in',
  finish: 'Kết thúc in',
  qc: 'Kết quả QC',
}
const actbar = (op, id, values) =>
  bar(
    ...values.map((a) =>
      btn(
        actions[a],
        op + '/' + id + '/' + a,
        a === 'approve' ? 'primary' : ['reject', 'cancel'].includes(a) ? 'danger' : '',
      ),
    ),
  )
function detail(k, id) {
  const x = find(k, id)
  if (!x) throw Error('Bản ghi không còn trong danh sách')
  if(k==='tasks'&&x.eng)return location.assign('/engineering?id='+encodeURIComponent(x.eng))
  if (S.role === 'viewer') return show(x.title || 'Theo dõi', pre(x))
  let foot = '',
    body = ''
  if (k === 'projects') {
    const ts = of('tasks', id)
    body =
      `<div class="pre">${esc(x.brief)}</div>` +
      bar(tag(x.state), tag(x.template), tag(date(x.deadline)), tag(cash(x.budget))) +
      '<p>Còn thiếu · ' +
      esc(x.missing.join(', ') || 'Đủ trường') +
      '</p>'
    foot =
      bar(
        btn('Xem dự án', 'focus/' + id, 'primary'),
        handOff(x),
        x.mode === 'auto'
          ? btn(x.policy ? 'Thu hồi ủy quyền' : 'Ủy quyền nội bộ', (x.policy ? 'revoke/' : 'policy/') + id)
          : '',
        link(url('/v1/export/project/zip', { project: id }), '↓ Hồ sơ nội bộ'),
        S.role === 'ceo' && ts.some((t) => approvedOutput(t))
          ? link(url('/v1/export/approved/zip', { project: id }), '↓ Tệp CEO đã duyệt')
          : '',
      ) +
      actbar(
        'act',
        id,
        x.state === 'cancelled'
          ? []
          : x.state === 'completed'
            ? ['brief']
            : [x.state === 'active' ? 'pause' : 'resume', 'brief', 'cancel'],
      ) +
      taskRows(ts)
  }
  if (k === 'tasks') {
    const a = S.deliverables.filter((t) => t.task === id).at(-1),
      review = S.reviews.filter((t) => t.task === id).at(-1)
    body =
      bar(tag(x.status), tag('v' + x.version), tag('QC · ' + (x.quality_score ?? '—'))) +
      '<h3>' +
      esc(person(x.assigned_agent)) +
      '</h3><p>' +
      esc(x.description) +
      '</p>' +
      x.blockers.map((b) => '<b class="danger">' + esc(b) + '</b>').join('') +
      (a ? '<div class="pre">' + esc(a.body.slice(0, 4000)) + '</div>' + filelinks(a.files) : '') +
      (review ? details('Lý do kiểm định', review) : '') +
      details(
        'Công việc trước',
        x.dependencies.map((i) => find('tasks', i)?.title),
      )
    foot =
      handOff(find('projects', x.project), x) +
      btn('So sánh phiên bản', 'compare/' + id) +
      (x.feedback?.length && S.role === 'ceo' ? btn('Ghi nhớ góp ý', 'remember/' + id) : '') +
      actbar('act', id, [
        ...(x.status === 'WAITING_CEO' ? ['approve', 'reject'] : []),
        'feedback',
        'revise',
        'reassign',
        'input',
        'retry',
      ])
  }
  if (k === 'meetings') {
    body =
      '<p>' +
      esc(x.objective) +
      '</p>' +
      x.tasks
        .map((i) => {
          const a = S.deliverables.filter((t) => t.task === i).at(-1)
          return taskRows([find('tasks', i)]) + (a ? '<div class="pre">' + esc(a.body) + '</div>' : '')
        })
        .join('')
    foot = bar(
      btn('Xem trong chat', 'roomchat/' + id, 'primary'),
      x.closed ? '' : btn('Góp ý để phản biện', 'contribute/' + id),
      btn('Cập nhật', 'meetingRefresh/' + id),
    )
  }
  if (k === 'assets') {
    const src = url('/v1/files/' + id, { inline: 1 })
    body =
      (x.kind === 'video'
        ? `<video controls src="${src}"></video>`
        : x.kind === 'image'
          ? `<img class="preview" src="${src}" alt="">`
          : '') +
      filelinks([id]) +
      (x.duplicates || [])
        .map((m) => btn(m.match + ' · ' + (find('assets', m.id)?.name || m.id), 'detail/assets/' + m.id))
        .join('')
  }
  if (k === 'orders') {
    body =
      bar(tag(x.status), tag(x.payment), tag(cash(x.total))) +
      x.lines
        .map((l) => row(esc(l.sku) + ' × ' + l.qty, tag('Giữ ' + l.reserved + ' · đã giao ' + l.delivered)))
        .join('')
    const opts = {
      payment: ['cancel'],
      pack: ['pack', 'cancel'],
      production: ['cancel'],
      packed: ['ship', 'cancel'],
      shipping: ['deliver', 'ship'],
      delivered: ['close', 'return'],
      completed: ['return'],
      partial_return: ['return'],
    }
    foot = actbar('step', id, [
      ...(opts[x.status] || []),
      ...(x.received < x.total && x.status !== 'cancelled' ? ['payment'] : []),
      ...(x.received > x.refunded ? ['refund', 'refund_confirm'] : []),
    ])
  }
  if (k === 'production')
    foot = actbar(
      'batch',
      id,
      { qc: ['qc'], printing: ['finish'], scheduled: ['schedule', 'start'], done: [], cancelled: [] }[
        x.state
      ] || ['schedule'],
    )
  if (k === 'requests' && x.state === 'pending') {
    body = pre(x.payload)
    foot = actbar('decide', id, ['approve', 'reject'])
  }
  if (k === 'requests' && x.kind === 'purchase' && x.state === 'approve')
    foot = btn('Xác nhận thực nhập', 'receive/' + id, 'primary')
  if (k === 'printers') foot = btn(x.maintenance ? 'Hoàn tất bảo trì' : 'Bảo trì', 'maintenance/' + id)
  if (k === 'products') foot = bar(btn('Sửa sản phẩm', 'new/products/' + id), btn('Nhập / xuất', 'stock/' + id))
  if (k === 'materials') foot = bar(btn('Cập nhật đơn giá', 'price/' + id), btn('Nhập / xuất', 'stock/' + id))
  if (k === 'alerts')
    foot = bar(
      x.linked_project
        ? btn('Xem dự án xử lý', 'detail/projects/' + x.linked_project)
        : btn('Giao quản lý xử lý', 'alert/' + id),
      x.resolved ? tag('Đã xử lý') : btn('Xác nhận xử lý', 'resolve/' + id),
    )
  if (k === 'notifications') foot = x.seen ? tag('Đã đọc') : btn('Đánh dấu đã đọc', 'seen/' + id)
  if (k === 'content') {
    body =
      bar(tag(x.status), tag(date(x.date))) +
      pre(x.body || 'Chưa có bản thảo') +
      (x.discussion?.length ? details('Thảo luận', x.discussion) : '')
    foot = bar(
      x.asset ? btn('Ảnh đã chọn', 'detail/assets/' + x.asset) : '',
      x.task ? btn('Công việc · ' + (stateNames[x.work_state] || x.work_state), 'detail/tasks/' + x.task) : '',
    )
  }
  if (k === 'reports') body = pre(x.summary) + filelinks(x.files)
  if (k === 'messages' && find('meetings', x.channel))
    foot = btn('Góp ý cuộc họp', 'contribute/' + x.channel, 'primary')
  if (k === 'messages' || k === 'deliverables')
    body = pre(x.body) + filelinks(x.files) + (x.task ? btn('Mở việc liên quan', 'detail/tasks/' + x.task) : '')
  if (k === 'workflows') foot = btn('Chỉnh bản sao', 'use/' + id)
  show(
    x.title || x.name || labels[k] + ' · ' + id,
    body +
      foot +
      (body ? details('Hồ sơ đầy đủ', x) : pre(x)) +
      (S.role === 'ceo' ? btn('Lịch sử thay đổi', 'history/' + k + '/' + id, 'ghost') : ''),
  )
}
function action(id, a) {
  let spec = ['pause', 'resume', 'cancel'].includes(a)
    ? ''
    : a === 'brief'
      ? 'brief:*! roots:multi!'
      : a === 'reassign'
        ? 'agent! reason:*'
        : a === 'input'
          ? find('tasks', id).node.type === 'Process Video'
            ? 'reason:*! scenes:json ratio cta logo'
            : 'reason:*! dimensions:json'
          : a === 'retry' || a === 'approve'
            ? 'reason:*'
            : 'reason:*!'
  const p = find('projects', id),
    t = find('tasks', id)
  const intro =
    '<p>' +
    esc((p || t).title) +
    '</p>' +
    (a === 'brief' ? '<p>Chạy lại các việc được chọn và các bước phụ thuộc. Lưu phiên bản cũ.</p>' : '')
  edit(
    actions[a],
    spec,
    (d) => op('action', { ...d, id, op: a, version: t?.version }),
    { brief: p?.brief },
    {
      ratio: ['9:16', '16:9', '4:5', '1:1'],
      logo: of('assets', t?.project)
        .filter((x) => x.kind === 'image')
        .map((x) => [x.id, x.name]),
      agent: roles(),
      roots: of('tasks', id).map((x) => [x.id, x.title]),
    },
    {
      roots: 'Việc bị ảnh hưởng',
      scenes: 'Các cảnh (mảng JSON theo mã tệp)',
      dimensions: 'Ba kích thước mm, ví dụ [10,20,5]',
    },
    intro,
    'Xác nhận',
  )
}
function orderAction(opName, id, a) {
  const spec =
    {
      payment: 'amount:#! source! proof!',
      ship: 'proof! items:json',
      deliver: 'shipment! proof!',
      return: 'proof! items:json',
      refund: 'amount:#!',
      refund_confirm: 'approval! source! proof!',
      schedule: '',
      start: 'proof! file_checked:?!',
      finish: 'proof! good:#! bad:#! hours:#! used:json',
      qc: 'proof! accepted:#!',
      approve: 'reason:*',
      reject: 'reason:*!',
    }[a] ?? 'proof!'
  const approvals = S.requests
    .filter((r) => r.kind === 'refund' && r.ref === id && r.state === 'approve')
    .map((r) => [r.id, cash(r.payload.amount)])
  edit(
    actions[a],
    spec,
    (d) => op(opName, { ...d, id, [opName === 'decide' ? 'decision' : 'step']: a }),
    {},
    {
      shipment: S.shipments.filter((s) => s.order === id && s.state === 'shipping').map((s) => s.id),
      approval: approvals,
      source: [
        ['bank', 'Ngân hàng'],
        ['cod', 'COD'],
        ['gateway', 'Cổng thanh toán'],
      ],
    },
    {
      shipment: 'Vận đơn',
      proof: a === 'ship' ? 'Mã vận đơn' : 'Chứng từ / mã đối soát',
      file_checked: 'Đã kiểm tra tệp và vật liệu',
      items: 'Số lượng từng SKU (JSON), bỏ trống để chọn tất cả',
      used: 'Tiêu hao theo SKU (JSON), trống nếu khớp định mức',
      approval: 'Phiếu đã duyệt',
    },
    '<p>Ghi nhận nội bộ theo chứng từ. Không chuyển tiền hay điều khiển máy.</p>',
    'Xác nhận',
  )
}
function useTemplate(v) {
  template = v
  draft = structuredClone(B.templates[v] || find('workflows', v)?.nodes || [])
}
function builder() {
  if (!template) useTemplate(Object.keys(B.templates)[0])
  return (
    title(
      'Thiết kế quy trình',
      btn('Lưu bản sao', 'saveflow') + btn('Tạo dự án', 'runflow', 'primary'),
      'Kéo để sắp xếp. Mở từng bước để chọn các bước phải hoàn thành trước. Các nhánh độc lập có thể chạy song song.',
    ) +
    bar(
      `<select id="templates" aria-label="Mẫu">${opts(templates(), template)}</select>`,
      btn('＋ Thêm bước', 'node/new'),
    ) +
    '<div class="stack">' +
    draft
      .map(
        (n, i) =>
          `<section class="box" draggable="true" data-idx="${i}">${row('<h3>⠿ ' + esc(n.key) + ' · ' + esc(n.title) + '</h3>', btn('↑', 'move/' + i + '/-1', 'small') + btn('↓', 'move/' + i + '/1', 'small') + btn('Sửa', 'node/' + i, 'small') + btn('Xóa', 'remove/' + i, 'small danger'))}<p>${esc(n.expected)}</p>${bar(tag(n.type), tag(person(n.agent)), tag('Sau · ' + (n.deps.join(', ') || 'Khởi đầu')))}</section>`,
      )
      .join('') +
    '</div>'
  )
}
function node(i) {
  const n = draft[i] || { key: 'b' + Date.now().toString().slice(-7), type: 'AI Agent', deps: [] }
  edit(
    'Bước ' + n.key,
    'title! type! agent! reviewer expected:*! deps:multi cost:# retries:# deadline:date contains until:datetime-local dimensions:json ratio logo cta scenes:json caption',
    (d) => {
      const o = { ...d, key: n.key, agent: who(d.agent).id }
      if (d.reviewer) o.reviewer = who(d.reviewer).id
      if (i === 'new') draft.push(o)
      else draft[i] = o
    },
    n,
    {
      type: B.types,
      agent: roles(),
      reviewer: roles(),
      deps: draft.filter((x) => x !== n).map((x) => [x.key, x.key + ' · ' + x.title]),
      ratio: ['9:16', '16:9', '1:1', '4:5'],
      logo: S.assets.filter((x) => x.kind === 'image').map((x) => [x.id, x.name]),
    },
    {
      type: 'Loại',
      expected: 'Kết quả cần đạt',
      deps: 'Bước trước',
      contains: 'Điều kiện chứa',
      until: 'Hẹn chạy',
      dimensions: 'CAD · kích thước mm (JSON)',
      scenes: 'Video · cảnh theo giây, ví dụ [{"file":"mã tệp","start":0,"end":2,"caption":"Mở đầu"}]',
    },
  )
}
async function handle(code) {
  const [a, k, v] = code.split('/')
  switch (a) {
    case 'remember':
      return edit(
        'Bài học đã xác nhận',
        'text:*!',
        (d) => op('remember', { task: k, ...d }),
        { text: find('tasks', k).feedback.at(-1) },
        {},
        { text: 'Chỉnh lại nội dung cần ghi nhớ' },
        '<p>Chỉ các việc cùng dự án được sử dụng bài học này.</p>',
      )
    case 'draftPosts': {
      const slots = of('content').filter((x) => !x.task && x.status === 'planned')
      if (current()?.state !== 'active') throw Error('Chọn dự án đang chạy hoặc tiếp tục dự án đang dừng')
      if (!slots.length) throw Error('Cần mục kế hoạch chưa được giao')
      return edit(
        'Giao viết bài',
        'slots:multi!',
        (d) => op('draft.posts', { project, ...d }),
        {},
        { slots: slots.map((x) => [x.id, x.title]) },
        { slots: 'Chọn 1–25 bài' },
        '<p>Mỗi bài tạo một công việc viết, kiểm duyệt và chờ CEO. Hệ thống không đăng bài.</p>',
        'Giao nội bộ',
      )
    }
    case 'setRule':
    case 'replicate':
    case 'replan':
    case 'prioritize':
    case 'roomchat':
    case 'conclude':
    case 'reply':
    case 'chatto':
    case 'seat':
    case 'freeze':
    case 'channelswitch':
    case 'resetFilter':
      return operate17(a, k, v)
    case 'menu':
      document.body.classList.toggle('open')
      return
    case 'go':
      return go(k)
    case 'refresh':
      await load()
      toast('Đã cập nhật')
      return
    case 'agency':
    case 'tiny':
      tiny = a === 'tiny'
      channel = 'all'
      reply = ''
      roomId = tiny ? 21 : 1
      project = ''
      return go(tiny ? 'dashboard' : 'home')
    case 'demo':
      demo = !demo
      sessionStorage.setItem('demo', String(+demo))
      location.reload()
      return
    case 'logout':
      sessionStorage.removeItem('demo')
      if(S.viewer?.local){
        const res=await fetch('/staff-api/logout',{method:'POST',headers:{'X-Sang':'1','Content-Type':'application/json'},body:'{}'})
        if(!res.ok)throw Error('Không thể đăng xuất, vui lòng thử lại.')
        location.replace('/staff');return
      }
      location.assign('/signout-with-chatgpt?return_to=/')
      return
    case 'policy':
      return edit(
        'Duyệt trước một bước nội bộ',
        'task! until:date! max_vnd:#!',
        (d) => op('policy', { id: k, ...d }),
        { max_vnd: 0 },
        {
          task: of('tasks', k)
            .filter(
              (t) => !t.final && ['READY', 'PLANNED', 'WAITING_DEPENDENCY', 'IN_PROGRESS'].includes(t.status),
            )
            .map((t) => [t.id, t.title + ' · v' + t.version]),
        },
        { until: 'Hạn', max_vnd: 'Hạn mức (₫)' },
        '<p>Chỉ áp dụng cho phiên bản và nhân viên đã chọn sau khi đạt QC. Không áp dụng cho bản cuối, xuất bản, thanh toán hoặc điều khiển máy.</p>',
      )
    case 'revoke':
      await op('policy', { id: k, revoke: true })
      finish()
      await load()
      return
    case 'focus':
      project = k
      return go('tasks')
    case 'attention':
      show(
        'Cần hỗ trợ',
        taskRows(S.tasks.filter((t) => ['BLOCKED', 'WAITING_INPUT', 'FAILED'].includes(t.status))),
      )
      return
    case 'layout':
      taskView = k
      render()
      return
    case 'continueOld': {
      const old = S.older.projects[Number(k)]
      const notes = [
        old.name,
        old.notes,
        ...(old.tasks || []).filter((t) => !t.done).map((t) => t.name),
      ].filter(Boolean)
      return planned({ title: old.name, brief: notes.join('\n').slice(0, 8000) })
    }
    case 'legacyJob': {
      const job = S.older.jobs[Number(k)]
      return show(
        job.project || 'Báo cáo cũ',
        pre(job.brief || '') +
          pre(job.report || 'Chưa có báo cáo') +
          details('Công việc từng phòng', job.tasks || []),
      )
    }
    case 'refreshApp':
      location.reload()
      return
    case 'brief':
      return planned($('#quick') ? read($('#quick')) : {})
    case 'detail':
      return detail(k, v)
    case 'compare': {
      const versions = S.deliverables.filter((t) => t.task === k)
      return show(
        'So sánh các lần bàn giao',
        versions.length
          ? '<div class="two">' +
              versions.map((x) => box('Phiên bản ' + x.version, pre(x.body) + filelinks(x.files))).join('') +
              '</div>'
          : empty(),
      )
    }
    case 'history':
      return show('Lịch sử · ' + v, pre(await op('history', { kind: k, id: v })))
    case 'act':
      return action(k, v)
    case 'batch':
    case 'step':
    case 'decide':
      return orderAction(a, k, v)
    case 'bulk':
      return edit(
        'Duyệt nhiều việc',
        'ids:multi!',
        (d) =>
          op('action', {
            ...d,
            op: 'bulk',
            versions: Object.fromEntries(pending().filter(t=>!t.eng).map((t) => [t.id, t.version])),
          }),
        {},
        { ids: pending().filter(t=>!t.eng).map((x) => [x.id, x.title + ' · v' + x.version]) },
        { ids: 'Chọn công việc đã kiểm tra' },
      )
    case 'new':
      return create(k, v)
    case 'stock':
      return edit(
        'Điều chỉnh tồn',
        'sku! delta:# locked:# proof!',
        (d) => op('stock', d),
        { sku: k },
        { sku: [...names('materials'), ...names('products')].map(([i, n]) => [i, i + ' · ' + n]) },
      )
    case 'price':
      return edit('Đơn giá mới', 'price:#!', (d) => op('material.price', { ...d, sku: k }))
    case 'reconcile': {
      const x = await op('reconcile')
      await load()
      return detail('reports', x.id)
    }
    case 'receive':
      return edit('Xác nhận đã nhận hàng', 'qty:#! proof!', (d) => op('receive', { ...d, id: k }), {
        qty: find('requests', k).payload.qty,
      })
    case 'maintenance':
      return edit('Tình trạng máy', 'maintenance:? proof!', (d) => op('printer', { ...d, id: k }), {
        maintenance: !find('printers', k).maintenance,
      })
    case 'support':
      return edit(
        'Yêu cầu hỗ trợ',
        'project! agent! title! body:*!',
        (d) => op('task.support', d),
        { project },
        refs(),
      )
    case 'department':
      return edit(
        'Thêm phòng',
        'name! workflow:*! outputs:*!',
        async (d) => {
          await op('department', d)
          B = null
        },
        {},
        {},
        { workflow: 'Quy trình', outputs: 'Kết quả bàn giao' },
      )
    case 'clone':
      return edit(
        'Thêm nhân viên',
        'base! department name! title! skill:*!',
        async (d) => {
          await op('agent', d)
          B = null
        },
        {},
        { base: roles(), department: B.departments.map((x) => [x.id, x.name]) },
        {
          department: 'Phòng · để trống nếu kế thừa',
          base: 'Kế thừa quyền từ',
          skill: 'Chuyên môn, nhiệm vụ và đầu ra',
        },
      )
    case 'meeting':
      return edit(
        'Họp dự án',
        'project! type! objective:*! attendees:multi! limit:# budget:# wait_ceo:?',
        (d) => op('meeting', { ...d, attendees: d.attendees.map((i) => who(i).id) }),
        { project, limit: 20, wait_ceo: true },
        { ...refs(), type: B.meetings, attendees: roles() },
        { type: 'Loại họp', limit: 'Số lượt tối đa' },
      )
    case 'meetingRefresh':
      await load()
      return detail('meetings', k)
    case 'contribute':
      return edit('Góp ý trước khi chốt', 'body:*!', (d) => op('contribute', { ...d, id: k }))
    case 'config':
      return edit(
        'Thiết lập SANG LAB OS',
        'ceo! brand! mode! parallel:# rounds:# retries:# max_tokens:# tool_limit:# daily:# monthly:# agent_limit:# alert_drop:# alert_fault:# alert_margin:# min_sample:# cooldown:# weekly:time monthly_at:time report_hours:json',
        (d) => op('config', d),
        S.settings,
        { mode },
        { brand: 'Tên thương hiệu nội bộ' },
      )
    case 'upload':
      return edit(
        'Nạp tài liệu',
        'project client brand file:file! source! rights:?',
        (d) => {
          const body = new FormData()
          for (const [k, v] of Object.entries(d)) body.append(k, v)
          return request('/v1/upload', body)
        },
        { project },
        refs(),
        { file: 'Tệp trực tuyến tối đa 25 MiB' },
        '<p>Chọn dự án hoặc gắn khách hàng và thương hiệu trước khi tạo dự án. Chỉ dùng tài liệu được phép xử lý.</p>',
      )
    case 'import':
      return edit(
        'Nhập từ TinyPop',
        'file:file!',
        async (d) => {
          const x = await op('sync', JSON.parse(await d.file.text()))
          await load()
          show('Kết quả nhập', pre(x))
          return true
        },
        {},
        {},
        { file: 'Gói JSON có chữ ký' },
      )
    case 'search':
      return edit(
        'Tìm theo dự án',
        'project query!',
        async (d) => {
          show('Kết quả', pre(await op('search', d)))
          return true
        },
        { project },
        refs(),
        { query: 'Từ khóa' },
      )
    case 'person': {
      const x = who(k),
        ts = S.tasks.filter((t) => t.assigned_agent === x.id)
      show(
        x.name + ' · ' + x.title,
        bar(
          tag(B.departments[x.department - 1].name),
          tag(x.model),
          tag(ts.filter((t) => t.status === 'COMPLETED').length + '/' + ts.length + ' đã xong'),
        ) +
          '<p>' +
          esc(x.skill) +
          '</p><div>Quản lý · ' +
          esc(x.manager ? person(x.manager) : S.settings.ceo) +
          '</div>' +
          bar(...x.tools.map(tag)) +
          employeeReport(x, ts) +
          details('Quyền và hướng dẫn', x) +
          taskRows(ts) +
          details(
            'Lượt dùng',
            S.usage.filter((u) => u.agent === x.id),
          ),
      )
      return
    }
    case 'test': {
      const x = await op('connect', { name: B.connectors[k] })
      await load()
      toast(x.status)
      return
    }
    case 'seed':
      await op('seed')
      return go('projects')
    case 'example':
      $('#inputs').innerHTML = calc(B.example)
      return
    case 'day':
      period = { ...period, period: 'custom', start: k, end: k }
      return load()
    case 'metric':
      return show(
        metrics[k],
        pre({
          [metrics[k]]: R[k],
          'Kỳ trước': R.previous[k],
          Từ: date(R.start),
          Đến: date(R.end),
          Nguồn: R.source,
          'Công thức': R.formula,
        }) +
          table(
            'orders',
            S.orders.filter((o) => R.ids.includes(o.id)),
          ) +
          details('Báo cáo đầy đủ', R),
      )
    case 'watch':
      await op('watch')
      return go('alerts')
    case 'saveReport':
      await op('report.save', period)
      return go('reports')
    case 'resolve':
      return edit('Cách xử lý', 'reason:*!', (d) => op('resolve', { id: k, ...d }))
    case 'seen':
      await op('notify.read', { id: k })
      return go('notifications')
    case 'alert':
      return planned({ brief: find('alerts', k).title })
    case 'proposal':
      return planned({ brief: proposal.question, template: proposal.template })
    case 'suggest':
      $('#ask textarea').value = $('[data-do="suggest/' + k + '"]').textContent
      $('#ask textarea').focus()
      return
    case 'node':
      return node(k)
    case 'move': {
      const j = Number(k) + Number(v)
      if (j >= 0 && j < draft.length) draft.splice(j, 0, draft.splice(+k, 1)[0])
      render()
      return
    }
    case 'remove': {
      const id = draft[k].key
      if (draft.some((n) => n.deps.includes(id))) throw Error('Gỡ liên kết phụ thuộc trước khi xóa')
      draft.splice(+k, 1)
      render()
      return
    }
    case 'use':
      useTemplate(k)
      return go('builder')
    case 'saveflow':
      return edit('Lưu quy trình', 'name!', async (d) => {
        const w = await op('workflow', { ...d, nodes: draft })
        template = w.id
      })
    case 'runflow':
      return edit(
        'Chạy quy trình',
        'title brief:*! client brand deadline:date budget:# mode assets:multi',
        async (d) => {
          const p = await op('plan', { ...d, nodes: draft, template, tiny })
          project = p.id
          await go('tasks')
        },
        { mode: S.settings.mode },
        { ...refs(), mode, assets: S.assets.filter((a) => !a.project).map((a) => [a.id, a.name]) },
      )
  }
}
let proposal, dragId, scenario
async function safe(fn, button) {
  if (button?.disabled) return
  if (button) button.disabled = true
  try {
    await fn()
  } catch (e) {
    toast(e.message || 'Không thể thực hiện')
  } finally {
    if (button) button.disabled = false
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]')
  if (b) safe(() => handle(b.dataset.do), b)
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  safe(async () => {
    const f = e.target,
      d = read(f)
    if (f.id === 'talk') return postTalk(d)
    if (f.id === 'queueFilter') {
      queueFilter = d
      render()
      return
    }
    if (f.id === 'quick') {
      const p = await op('plan', d)
      project = p.id
      return go('tasks')
    }
    if (f.id === 'edit') {
      const prior = page
      if ((await formSave(d)) === true) return
      finish()
      if (prior === page) await load()
      toast('Đã lưu')
      return
    }
    if (f.id === 'period') {
      if (d.period === 'custom' && (!d.start || !d.end)) throw Error('Cần cả hai ngày')
      const previous = period
      period = d
      try {
        await load()
      } catch (e) {
        period = previous
        throw e
      }
      return
    }
    if (f.id === 'ask') {
      proposal = await op('assistant', d)
      return show(
        person(proposal.agent),
        pre(proposal.answer) +
          '<small>' +
          esc(proposal.source) +
          ' · ' +
          date(proposal.at) +
          '</small>' +
          btn('Chuyển thành dự án', 'proposal', 'primary'),
      )
    }
    if (f.id === 'calc') {
      const x = await op('cost', d),
        prev = scenario
      scenario = x
      const summary = prev
        ? box(
            'So với lần tính trước',
            ['unit', 'profit', 'payback_days']
              .map((k) => row(esc(fieldNames[k]), fmt(prev[k]) + ' → ' + fmt(x[k])))
              .join(''),
          )
        : ''
      return show(
        'Ước tính chi phí',
        summary +
          Object.entries(x)
            .map(([k, v]) =>
              row(
                esc(fieldNames[k] || k),
                esc(
                  k === 'missing'
                    ? v.map((m) => fieldNames[m] || m).join(', ') || 'Đủ dữ liệu'
                    : k === 'at'
                      ? date(v)
                      : typeof v === 'number'
                        ? cash(v)
                        : (v ?? 'Chưa đủ dữ liệu'),
                ),
              ),
            )
            .join(''),
      )
    }
  }, e.submitter)
})
document.addEventListener('change', (e) => {
  const x = e.target
  if (x.id === 'project') {
    project = x.value
    const keepDM=channel.startsWith('dm-') && channels17().has(channel)
    reply = ''
    if (!keepDM) channel = 'all'
    safe(() => go(['home', 'projects', 'dashboard'].includes(page) ? 'tasks' : page))
  }
  if (x.id === 'roomChoice') {
    roomId = Number(x.value)
    render()
  }
  if (x.id === 'chatChoice') {
    channel = x.value
    reply = ''
    render()
  }
  if (x.id === 'templates') {
    useTemplate(x.value)
    render()
  }
  if (x.id === 'dept') $$('.dept').forEach((y) => (y.hidden = !!x.value && x.value !== y.dataset.id))
  if (x.name === 'period') $$('#period input').forEach((y) => (y.hidden = x.value !== 'custom'))
})
document.addEventListener('input', (e) => {
  if (e.target.id === 'filter')
    $$('tbody tr,.employee').forEach(
      (y) => (y.hidden = !y.textContent.toLowerCase().includes(e.target.value.toLowerCase())),
    )
})
view.ondragstart = (e) => (dragId = e.target.closest('[data-idx]')?.dataset.idx)
view.ondragover = (e) => e.preventDefault()
view.ondrop = (e) => {
  e.preventDefault()
  const to = e.target.closest('[data-idx]')?.dataset.idx
  if (dragId != null && to != null) safe(() => handle('move/' + dragId + '/' + (to - dragId)))
  dragId = null
}
$('#shade').onclick = () => document.body.classList.remove('open')
$('#close').onclick = finish
// Links from the 3D floor plan can open only these read views, never commands.
let arrival = typeof location === 'undefined' ? null : new URLSearchParams(location.search)
if (arrival && ['officeLive', 'tasks', 'projects', 'messages', 'reports', 'agents', 'dashboard'].includes(arrival.get('view'))) {
  page = arrival.get('view')
  tiny = page === 'dashboard' || arrival.get('tiny') === '1'
}
safe(load)
setInterval(() => {
  if (page === 'messages' && S && !modal.open && !document.hidden && $('#feed')) {
    safe(refreshFeed)
    return
  }
  if (
    !S ||
    modal.open ||
    document.hidden ||
    $('input:focus,textarea:focus,select:focus') ||
    $('#filter')?.value ||
    (page === 'production' && $('#queueFilter')?.contains(document.activeElement)) ||
    ![
      'messages',
      'officeLive',
      'handoffs',
      'sync',
      'alerts',
      'meetings',
      'tasks',
      'approve',
      'production',
    ].includes(page)
  )
    return
  safe(load)
}, 8000)
function approvedOutput(t) {
  return (
    t.status === 'COMPLETED' &&
    t.output_files?.length &&
    S.approvals.some((a) => a.task === t.id && a.version === t.version && a.decision === 'approve')
  )
}
function syncPanel() {
  const x = S.exchange || {}
  if (S.role !== 'ceo') return empty('Chỉ CEO cấu hình đồng bộ')
  const status = x.enabled ? (x.last_error ? 'Đang thử lại' : 'Đã bật') : 'Đang tắt'
  return box(
    'Đồng bộ hai chiều',
    bar(tag(status), tag(x.host || 'Chưa thiết lập máy chủ'), tag('Mốc nhận · ' + x.position)) +
      `<p>Đọc danh mục, đơn hàng và xác nhận thu từ website. Trả tiến độ thực hiện đơn về trang quản trị. Không chuyển tiền hoặc tự giao hàng.</p><p>Lần thành công gần nhất · ${x.last_success ? date(x.last_success) : 'Chưa có'}</p>` +
      (x.problem ? '<p>' + esc(x.problem) + '</p>' : '') +
      (x.last_error
        ? '<p class="danger">' + esc(x.last_error) + ' · ' + fmt(x.failures) + ' lần chưa thành công</p>'
        : ''),
    x.enabled
      ? btn('Tắt đồng bộ', 'replicate/disable') + btn('Thử lại', 'replicate/retry', 'primary')
      : x.ready
        ? btn('Cho phép kết nối', 'replicate/enable', 'primary')
        : jump('Kết nối', 'integrations'),
  )
}
const urgency = { normal: 'Bình thường', high: 'Cao', critical: 'Khẩn cấp' }
function rulesPanel() {
  return (
    title(
      'Quy tắc TinyPop',
      jump('Cảnh báo', 'alerts'),
      'Chỉ tạo việc nội bộ hoặc thông báo. Mua hàng, thay giá và xuất bản vẫn cần người có quyền.',
    ) +
    (S.role !== 'ceo'
      ? empty('Cần quyền CEO')
      : '<div class="grid">' +
        S.rules
          .map((r) =>
            box(
              r.title,
              bar(
                tag(r.enabled ? urgency[r.priority] : 'Đã tắt'),
                tag(r.threshold + ' ' + r.unit),
                tag(r.action === 'internal' ? 'Tạo dự án' : 'Chỉ báo tin'),
              ) +
                '<p>' +
                esc(r.expected) +
                '</p><strong>' +
                esc(person(r.owner)) +
                '</strong><p>Phối hợp · ' +
                r.staff.map((i) => esc(who(i).name)).join(', ') +
                '</p><small>Nhắc lại sau ' +
                r.cooldown +
                ' giờ khi đã xử lý</small>',
              btn('Sửa', 'setRule/' + r.id, 'small'),
            ),
          )
          .join('') +
        '</div>')
  )
}
function handoffPanel() {
  const items = of('handoffs').slice().reverse()
  return (
    title(
      'Việc liên phòng',
      jump('Quy tắc', 'rules'),
      'Theo dõi việc phát sinh từ cảnh báo TinyPop theo bộ lọc dự án.',
    ) +
    (items
      .map((h) =>
        box(
          h.title,
          bar(tag(h.status), tag(h.progress + '%'), tag('Hạn · ' + date(h.deadline))) +
            '<p>' +
            esc(person(h.parent)) +
            ' → ' +
            esc(person(h.agent)) +
            '</p><p>' +
            esc(h.expected) +
            '</p><small>Kiểm định · ' +
            esc(person(h.reviewer)) +
            '</small>' +
            filelinks(h.files) +
            details('Căn cứ', h.evidence),
          btn('Công việc', 'detail/tasks/' + h.task) + btn('Dự án', 'detail/projects/' + h.project),
        ),
      )
      .join('') || empty('Chưa có đề nghị phối hợp trong phạm vi này'))
  )
}
function schedulePanel() {
  const q = queueFilter,
    base = q.from || S.at.slice(0, 10)
  const end = new Date(Date.parse(base + 'T00:00:00Z') + 86400000 * (q.range === 'week' ? 6 : 0))
    .toISOString()
    .slice(0, 10)
  const jobs = S.production
    .filter(
      (j) =>
        !['cancelled'].includes(j.state) &&
        (!q.printer || q.printer === j.printer) &&
        (!q.order || q.order === j.order) &&
        (!q.range ||
          ((j.start || j.deadline || '').slice(0, 10) <= end &&
            (j.end || j.deadline || '').slice(0, 10) >= base)),
    )
    .sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'))
  const filter = `<form id="queueFilter" class="bar">${fields(
    'from:date range printer order',
    q,
    {
      range: [
        ['day', 'Một ngày'],
        ['week', '7 ngày'],
      ],
      printer: names('printers'),
      order: names('orders'),
    },
    { from: 'Từ ngày', range: 'Thời gian', printer: 'Máy', order: 'Đơn' },
  )}<button>Lọc</button>${btn('Đặt lại', 'resetFilter', 'ghost')}</form>`
  return box(
    'Kế hoạch xưởng',
    filter +
      '<p>Lọc theo ngày khởi đầu đã chọn hoặc hôm nay. Ưu tiên 5 cao nhất. Chỉ người vận hành mới xác nhận chạy máy.</p>' +
      (jobs
        .map((j) => {
          const m = find('printers', j.printer)
          const gap = Object.entries(j.missing || {})
            .filter(([, v]) => v)
            .map(([k, v]) => k + ' · ' + fmt(v))
            .join(', ')
          return `<section class="printItem">${row('<strong>' + esc(j.sku) + ' × ' + fmt(j.qty) + '</strong>', tag(j.state) + tag('Ưu tiên ' + (j.priority ?? 3)) + (j.risk ? tag('Nguy cơ trễ') : ''))}
 <small>${esc(m?.name || 'Chưa xếp máy')} · ${esc(j.material)} ${esc(j.color)} · Hạn ${date(j.deadline)}</small>
 ${j.start ? '<p>' + date(j.start) + ' → ' + date(j.end) + ' · Đổi vật liệu ' + fmt(j.setup_minutes || 0) + ' phút</p>' : ''}
 ${gap ? '<p class="danger">Thiếu ' + esc(gap) + '</p>' : ''}
 ${j.state === 'done' && j.audit ? '<p>Chi phí trên một sản phẩm đạt · ' + cash(j.audit.per_accepted) + '</p>' + details('Chi phí đã tính và khoản còn thiếu', j.audit) : ['printer', 'materials', 'input', 'scheduled'].includes(j.state) ? '<p>' + esc(j.reason) + '</p>' : ''}
 ${bar(btn('Xem mẻ', 'detail/production/' + j.id, 'small'), S.role === 'ceo' && ['printer', 'materials', 'input', 'scheduled'].includes(j.state) ? btn('Đổi ưu tiên', 'prioritize/' + j.id, 'small') : '', j.order ? btn('Xem đơn', 'detail/orders/' + j.order, 'small') : '')}</section>`
        })
        .join('') || empty('Không có mẻ phù hợp')),
    S.role === 'ceo' ? btn('Xếp lại lịch', 'replan', 'primary') : '',
  )
}
function gantt(tasks) {
  const rows = tasks
    .filter((t) => t.start_date && t.deadline)
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
  if (!rows.length) return box('Gantt', empty('Chưa có công việc có hạn bàn giao'))
  const x = (d) => Date.parse(d.slice(0, 10)) / 86400000,
    start = Math.min(...rows.map((t) => x(t.start_date)), x(rows[0].deadline)),
    last = Math.max(...rows.map((t) => x(t.start_date)), x(rows.at(-1).deadline)),
    scale = 100 / (last - start + 1)
  return box(
    'Gantt · ' + rows.length + ' việc',
    row(
      '<small>' + date(new Date(start * 86400000).toISOString().slice(0, 10)) + '</small>',
      date(new Date(last * 86400000).toISOString().slice(0, 10)),
    ) +
      rows
        .map(
          (
            t,
          ) => `<button class="timeline" data-do="detail/tasks/${esc(t.id)}">${row('<strong>' + esc(t.title) + '</strong>', tag(t.status))}<small>${esc(person(t.assigned_agent))} · ${date(t.start_date)} → ${date(t.deadline)} · ${t.progress}%</small>
 <div><i style="left:${(x(t.start_date) - start) * scale}%;width:${Math.max(1, x(t.deadline) - x(t.start_date) + 1) * scale}%"><b style="width:${t.progress}%"></b></i></div></button>`,
        )
        .join('') +
      (tasks.length > rows.length
        ? '<p>Còn ' + (tasks.length - rows.length) + ' việc chưa có ngày bắt đầu và hạn đầy đủ.</p>'
        : ''),
  )
}
function departmentStats() {
  const teams = B.departments
    .map((d) => [d, of('tasks').filter((t) => t.department === d.id)])
    .filter(([, a]) => a.length)
  return box(
    'Tiến độ phòng ban',
    teams.length
      ? '<div class="grid">' +
          teams
            .map(([d, a]) => {
              const done = a.filter((t) => t.status === 'COMPLETED').length
              return `<button data-do="seat/${d.id}" class="teamProgress">${row(esc(d.name), tag(done + '/' + a.length))}<progress max="${a.length}" value="${done}"></progress><small>${a.filter((t) => t.status === 'WAITING_CEO').length} chờ duyệt · ${a.filter((t) => t.deadline && t.deadline < S.at.slice(0, 10) && t.status !== 'COMPLETED').length} quá hạn</small></button>`
            })
            .join('') +
          '</div>'
      : empty('Chưa có việc trong phạm vi này'),
    jump('Khu tự trị →', 'officeLive'),
  )
}
function channels17() {
  const room = of('meetings').slice().reverse()
  return new Map([
    ['all', 'Tất cả trao đổi'],
    ['chung', 'Kênh chung'],
    ['support', 'Hỗ trợ'],
    ['review', 'Kiểm định'],
    ...room.map((m) => [m.id, 'Họp · ' + m.objective.slice(0, 70)]),
    ...S.channels.map((c) => [c.id, '# ' + c.name]),
    ...B.departments.map((d) => ['dept-' + d.id, 'Phòng · ' + d.name]),
    ...people()
      .filter((x) => !current() || current().tiny || x.department !== 21)
      .map((x) => ['dm-' + x.id, 'Trao đổi · ' + person(x.id)]),
  ])
}
function feedHTML() {
  const paths = channels17()
  const msgs = of('messages').filter((m) => channel === 'all' || (m.channel || 'chung') === channel)
  return (
    msgs
      .map((m) => {
        const replyTo = find('messages', m.reply),
          answer = find('tasks', m.answer),
          room = find('meetings', m.channel)
        const sender = m.agent === 'CEO' ? S.settings.ceo : who(m.agent) ? person(m.agent) : m.by || 'Hệ thống'
        return `<section class="bubble ${m.agent === 'CEO' ? 'mine' : ''}">
 <small>${esc(paths.get(m.channel) || m.channel || 'Kênh chung')} · ${date(m.created)}</small>
 <h3>${esc(sender)} ${m.mention ? '→ ' + esc(person(m.mention)) : ''}</h3>
 ${replyTo ? '<blockquote>' + esc(replyTo.body?.slice(0, 180)) + '</blockquote>' : ''}
 <div class="pre">${esc(m.body)}</div>${filelinks(m.files)}
 ${bar(room ? btn('Theo dõi họp', 'roomchat/' + room.id, 'small') : btn('Trả lời', 'reply/' + m.id, 'small ghost'), m.task ? btn('Công việc', 'detail/tasks/' + m.task, 'small') : '', answer ? btn(stateNames[answer.status] || answer.status, 'detail/tasks/' + answer.id, 'small') : '')}
 </section>`
      })
      .join('') || empty('Chưa có trao đổi. Chọn dự án đang chạy và chọn một nhân viên để nhận phản hồi AI.')
  )
}
function meetingBar(m) {
  const t = find('tasks', m.tasks.at(-1))
  return box(
    m.title,
    '<p>' +
      esc(m.objective) +
      '</p>' +
      bar(
        ...m.attendees.map((a) => tag(who(a)?.name || a)),
        tag(m.tasks.length + '/' + m.turn_limit + ' lượt'),
      ) +
      '<p>' +
      esc(
        m.closed
          ? 'Đã có biên bản'
          : m.wait_ceo && !t.confirmation
            ? 'Giám đốc sẽ đợi CEO cho phép chốt. Mỗi góp ý thêm một lượt phản biện cho mỗi người.'
            : 'Giám đốc tổng hợp sau các lượt phản biện.',
      ) +
      '</p>' +
      m.tasks
        .map((i) => find('tasks', i))
        .filter((y) => y.status !== 'COMPLETED')
        .map((y) => row(esc(y.title), btn(stateNames[y.status] || y.status, 'detail/tasks/' + y.id, 'small')))
        .join(''),
    t.status === 'WAITING_INPUT' && t.node.chair_wait && S.role === 'ceo'
      ? btn('Cho phép chốt', 'conclude/' + t.id, 'primary')
      : btn('Chi tiết', 'detail/meetings/' + m.id),
  )
}
function chatPanel() {
  const paths = channels17()
  if (!paths.has(channel)) channel = 'all'
  const m = find('meetings', channel),
    parent = find('messages', reply),
    dm = channel.startsWith('dm-'),
    locked = m && (m.closed || find('tasks', m.tasks.at(-1)).status === 'WAITING_CEO')
  const ai = current()?.state === 'active',
    canAsk = ai && !m && !dm
  return (
    title('Chat chung', btn('Mở cuộc họp', 'meeting', 'primary') + jump('Quản lý kênh', 'channels')) +
    `<section class="box stream">${bar('<select aria-label="Kênh trao đổi" id="chatChoice">' + opts(Array.from(paths), channel) + '</select>', btn('Tất cả', 'channelswitch/all', 'small ghost'), btn('Chung', 'channelswitch/chung', 'small ghost'))}
 <div id="agenda">${m ? meetingBar(m) : ''}</div>
 <div id="feed" role="log">${feedHTML()}</div>
 ${
   locked
     ? '<p>Đã chốt hoặc đang chờ CEO duyệt biên bản.</p>'
     : dm && !ai
       ? '<p>Chọn dự án đang chạy ở đầu trang để trao đổi với nhân viên AI.</p>'
       : S.role !== 'ceo'
         ? btn('Đăng tin nội bộ', 'new/messages')
         : `<form id="talk">${parent ? row('<small>Đang trả lời · ' + esc(parent.body?.slice(0, 100)) + '</small>', btn('Hủy', 'reply')) : ''}
 <textarea id="talkText" name="body" required maxlength="${m ? 380 : 1800}" aria-label="Tin nhắn" placeholder="${m ? 'Nhập ý kiến để các thành viên phản biện…' : ai ? 'Viết tin nhắn hoặc chọn người phản hồi…' : 'Chọn dự án ở đầu trang nếu cần nhân viên AI trả lời…'}"></textarea>
 ${bar(
   canAsk
     ? '<select id="talkTarget" name="mention" aria-label="Giao AI trả lời">' +
         opts(
           roles().filter(([id]) => current().tiny || who(id).department !== 21),
           '',
           '@ Giao AI trả lời…',
         ) +
         '</select>'
     : '',
   ai && !m
     ? '<details><summary>Gắn việc và tệp</summary><label>Công việc<select name="task">' +
         opts(
           of('tasks').map((t) => [t.id, t.title]),
           '',
           'Không gắn',
         ) +
         '</select></label><label>Tệp cùng dự án<select id="talkFiles" multiple name="files">' +
         opts(of('assets').map((a) => [a.id, a.name])) +
         '</select></label></details>'
     : '',
   '<button class="primary">' + (m ? 'Gửi để phản biện' : dm ? 'Giao AI trả lời' : 'Gửi') + ' →</button>',
 )}
 <small>Trao đổi nội bộ được ghi vào sổ dự án. Phản hồi AI đi qua hàng đợi và kiểm duyệt.</small></form>`
 }</section>`
  )
}
async function postTalk(d) {
  if (!d.body) throw Error('Nhập nội dung trao đổi')
  if (find('meetings', channel)) await op('contribute', { id: channel, body: d.body })
  else {
    if (channel.startsWith('dm-')) d.mention = channel.slice(3)
    await op('discuss', {
      ...d,
      project,
      channel: channel === 'all' ? 'chung' : channel,
      reply: reply || undefined,
    })
  }
  reply = ''
  await load()
}
async function refreshFeed() {
  const seq = renderSeq,
    data = await request('/v1/state')
  if (page !== 'messages' || seq !== renderSeq || modal.open) return
  const feed = $('#feed')
  if (!feed) return
  const atBottom = feed.scrollHeight - feed.clientHeight - feed.scrollTop < 75
  S = data
  feed.innerHTML = feedHTML()
  const m = find('meetings', channel)
  if (m) $('#agenda').innerHTML = meetingBar(m)
  if (atBottom) feed.scrollTop = feed.scrollHeight
}
async function operate17(a, k) {
  switch (a) {
    case 'setRule': {
      const r = find('rules', k)
      return edit(
        r.title,
        'enabled:? threshold:#! owner! action! priority! days:#! sample:#! cooldown:#!',
        (d) => op('rule', { id: k, ...d, owner: Number(d.owner) }),
        r,
        {
          owner: roles().filter(([id]) => Number(id) <= 91),
          priority: Object.entries(urgency),
          action: [
            ['internal', 'Tự giao việc nội bộ'],
            ['notify', 'Chỉ thông báo'],
          ],
        },
        {
          enabled: 'Đang bật',
          threshold: 'Ngưỡng (' + r.unit + ')',
          owner: 'Chủ trì',
          action: 'Khi phát hiện',
          priority: 'Ưu tiên',
          days: 'Số ngày thống kê',
          sample: 'Cỡ mẫu tối thiểu',
          cooldown: 'Giờ chờ nhắc lại',
        },
        '<p>' + esc(r.expected) + '</p>',
      )
    }
    case 'replicate':
      if (k === 'enable')
        return edit(
          'Kết nối cửa hàng',
          'consent:?!',
          (d) => op('exchange', { action: k, ...d }),
          {},
          {},
          {
            consent:
              'Tôi cho phép máy chủ đọc dữ liệu sản phẩm, đơn, tên, số điện thoại, thanh toán, lượt xem và gửi lại tiến độ đơn.',
          },
          '<strong>' + esc(S.exchange.host) + '</strong>',
          'Cho phép đồng bộ',
        )
      await op('exchange', { action: k })
      return load()
    case 'replan':
      await op('schedule.all')
      return load()
    case 'prioritize':
      return edit(
        'Xếp lại ưu tiên',
        'priority:#!',
        (d) => op('schedule.priority', { id: k, ...d }),
        find('production', k),
        {},
        { priority: 'Ưu tiên từ 1 đến 5, 5 cao nhất' },
      )
    case 'resetFilter':
      queueFilter = {}
      return render()
    case 'seat':
      roomId = Number(k)
      return go('officeLive')
    case 'freeze':
      still = !still
      return render()
    case 'roomchat':
      project = find('meetings', k).project
      channel = k
      reply = ''
      return go('messages')
    case 'conclude':
      await op('action', { id: k, op: 'input', reason: 'CEO đã cho phép tổng hợp sau các ý kiến.' })
      return load()
    case 'reply': {
      const msg = find('messages', k)
      if (msg) {
        channel = msg.channel || 'chung'
        project = msg.project || ''
      }
      reply = k || ''
      nav()
      render()
      $('#talkText')?.focus()
      return
    }
    case 'chatto':
      channel = 'dm-' + k
      reply = ''
      return go('messages')
    case 'channelswitch':
      channel = k
      reply = ''
      return render()
  }
}
function employeeReport(x, ts) {
  const active = ts.filter((t) => !['COMPLETED', 'CANCELLED'].includes(t.status))
  const reviews = S.reviews.filter((r) => r.agent === x.id)
  const last = S.reports.filter((r) => r.agent === x.id).at(-1)
  const spent = S.usage.filter((u) => u.agent === x.id).reduce((a, y) => a + y.cost, 0)
  return (
    '<h3>Hiệu suất từ nhật ký</h3>' +
    bar(
      tag(
        'QC đạt · ' + reviews.filter((r) => r.score >= 90 && !r.critical?.length).length + '/' + reviews.length,
      ),
      tag(ts.reduce((a, t) => a + (t.revision_count || 0), 0) + ' lần sửa'),
      tag('Chi phí ghi nhận · ' + cash(spent)),
    ) +
    bar(
      btn('Nhắn cho ' + x.name, 'chatto/' + x.id),
      last ? btn('Báo cáo gần nhất', 'detail/reports/' + last.id) : '',
    ) +
    active
      .map((t) =>
        box(
          t.title,
          bar(tag(t.status), tag('Hạn · ' + date(t.deadline)), tag(t.progress + '%')) +
            '<p>' +
            esc(find('projects', t.project)?.title) +
            '</p><small>Kiểm định · ' +
            esc(person(t.reviewer)) +
            ' · Duyệt · ' +
            esc(t.approver) +
            '</small>' +
            filelinks([...(t.input_assets || []), ...(t.output_files || [])]) +
            details('Đầu ra dự kiến', t.expected_outputs),
          btn('Mở việc', 'detail/tasks/' + t.id, 'small'),
        ),
      )
      .join('')
  )
}
function onDuty() {
  return AgencyTeam.duty(people().filter(a => Number(a.department) === roomId), of('tasks'))
}
function officePanel() {
  if (!roomId) roomId = tiny ? 21 : 1
  const d = B.departments.find((d) => d.id === roomId) || B.departments[0],
    team = onDuty()
  const actions = bar(
    mapLink(roomId),
    btn(still ? 'Tiếp tục chuyển động' : 'Đứng đúng chỗ', 'freeze'),
    btn('Giao dự án', 'brief', 'primary'),
  )
  const controls = `<select id="roomChoice" aria-label="Phòng ban">${opts(
    B.departments.map((d) => [d.id, d.name]),
    roomId,
  )}</select>`
  const roster = team
    .map(
      (a) =>
        `<button class="list" data-do="person/${a.id}"><i class="dot ${a.active ? 'typing' : a.waiting ? 'help' : ''}"></i><div>${esc(person(a.id))}<small>${esc(a.job?.title || 'Chưa có việc mở')}</small></div>${a.job ? tag(a.job.status) : ''}</button>`,
    )
    .join('')
  return (
    title('Khu tự trị', actions, people().length + ' nhân viên · ' + B.departments.length + ' phòng ban') +
    `<div class="officeGrid"><section class="officeBox box">${row(controls, tag(team.filter((a) => a.active).length + ' đang làm'))}
 <div id="roomScene" role="group" aria-label="Văn phòng 3D"></div>
 ${bar('<i class="dot typing"></i> Đang làm', '<i class="dot help"></i> Cần xử lý', '<i class="dot"></i> Đang chờ')}
 <small>Chạm vào tên để xem công việc, chạm vào mèo để vuốt ve. Trạng thái theo dự án đang chọn · ${date(S.at)}</small></section>
 ${box(d.name, roster || empty('Phòng chưa có nhân viên'), jump('Nhân sự', 'agents'))}</div>` +
    box(
      'Quy trình và đầu ra',
      '<ol>' + d.workflow.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' + bar(...d.outputs.map(tag)),
    )
  )
}
function mountOffice() {
  const root = $('#roomScene'),
    team = onDuty()
  const key = JSON.stringify([roomId, tiny, team.map((a) => [a.id, a.active, a.waiting, a.name])])
  if (scene && scene.key !== key) {
    scene.dispose()
    scene = null
  }
  try {
    if (!team.length) {
      root.hidden = true
      return
    }
    if (!scene) {
      scene = new OfficeScene(team, tiny)
      scene.key = key
    }
    scene.mount(root, still)
  } catch {
    root.innerHTML = empty('Trình duyệt không mở được 3D. Chọn nhân viên trong danh sách để xem công việc.')
  }
}
function previousWork(full) {
  if (!S.older || demo || tiny) return ''
  const { projects, jobs } = S.older
  const cards = projects
    .map((p, i) =>
      row(
        '<div><strong>' +
          esc(p.name) +
          '</strong><small>' +
          (p.park ? 'Tạm gác · ' : '') +
          (p.tasks || []).filter((t) => t.done).length +
          '/' +
          (p.tasks || []).length +
          ' việc</small></div>',
        btn('Tiếp tục dự án', 'continueOld/' + i, 'small'),
      ),
    )
    .join('')
  const reports = jobs
    .map((j, i) =>
      row(
        '<strong>' + esc(j.project || j.brief?.slice(0, 60) || 'Công việc') + '</strong>',
        btn('Xem báo cáo', 'legacyJob/' + i, 'small'),
      ),
    )
    .join('')
  const subtitle =
    '<p>' +
    projects.length +
    ' dự án · ' +
    jobs.length +
    ' công việc gần nhất. Bạn có thể dùng lại yêu cầu cũ để lập dự án mới. Hồ sơ gốc vẫn ở văn phòng cũ.</p>'
  const body =
    '<div class="oldWork">' + subtitle + cards + (reports ? '<h3>Báo cáo đã lưu</h3>' + reports : '') + '</div>'
  return full ? box('Dự án và báo cáo cũ', body, link('/office?archive=1', 'Mở hồ sơ cũ')) : body
}
