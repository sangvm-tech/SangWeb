/* Pure renderer unit tests, no browser or emulation of layout. DOM methods are stubs. */
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const { boot, state, report } = JSON.parse(readFileSync(0, 'utf8'))
const nodes = new Map()
function el(key) {
  if (!nodes.has(key))
    nodes.set(key, {
      innerHTML: '',
      classList: { toggle() {}, remove() {} },
      querySelector: el,
      addEventListener() {},
      showModal() {},
      close() {},
      scrollTop: 0,
    })
  return nodes.get(key)
}
const sandbox = {
  assert,
  console,
  boot,
  state,
  report,
  URLSearchParams,
  structuredClone,
  sessionStorage: { getItem: () => null },
  document: {
    querySelector: el,
    body: el('body'),
    addEventListener() {},
    querySelectorAll() {
      return []
    },
  },
  setInterval() {},
}
vm.createContext(sandbox)
const code = readFileSync('web/hub.js', 'utf8').replace('\nsafe(load)\n', '\n')
vm.runInContext(readFileSync('web/team.js','utf8'), sandbox)
vm.runInContext(readFileSync('web/menu-catalog.js','utf8'), sandbox)
vm.runInContext(code, sandbox)
vm.runInContext('B=boot;S=state;R=report;nav()', sandbox)
const keys = vm.runInContext('Object.keys(labels)', sandbox)
for (const k of keys) {
  sandbox.k = k
  vm.runInContext('page=k;render()', sandbox)
  assert(el('#view').innerHTML.length > 80, k)
  assert(!el('#view').innerHTML.includes('<script>BAD'), k)
}
vm.runInContext(
  'tiny=true;nav();page="dashboard";render();for(const k in schemas)create(k);node(0);planned(); for(const d of Object.keys(labels)){for(const x of (Array.isArray(S[d])?S[d]:[]))if(x.id)detail(d,x.id)}',
  sandbox,
)
vm.runInContext(
  `
page="officeLive";tiny=true;roomId=21;render()
assert.equal(onDuty().length,15)
assert.match(view.innerHTML,/roomScene/)
for(const x of people())handle('person/'+x.id)
for(const r of S.rules)operate17("setRule",r.id)
page="production";render();assert.match(view.innerHTML,/queueFilter/)
page="messages";render();assert.match(view.innerHTML,/talkText/)
page="tasks";taskView="gantt";render();assert.match(view.innerHTML,/Gantt/)
`,
  sandbox,
)
vm.runInContext(`
tiny=false;nav()
assert.doesNotMatch($('#sidebar').innerHTML,/class="shopWebsite"/)
tiny=true;nav()
const menu=$('#sidebar').innerHTML
assert(menu.indexOf('class="shopWebsite"')>0 && menu.indexOf('class="shopWebsite"')<menu.indexOf('<nav>'))
assert(menu.includes('href="https://store.example.invalid/" target="_blank" rel="noopener noreferrer"'))
assert(menu.includes('href="/office?room=21'))
S.hosted={online:true,release:"test"}
globalThis.SangRelease={label:'v85'}
nav()
assert($('#sidebar').innerHTML.includes('Cloud v85'))
assert($('#sidebar').innerHTML.includes('href="/team?scope=tiny"'))
tiny=false;nav()
assert($('#sidebar').innerHTML.includes('Cloud v85'))
assert(home().includes('SANG LAB OS v85'))
assert($('#sidebar').innerHTML.includes('href="/team?scope=agency"'))
assert(handOff({id:'a1',tiny:true},{id:'a2'}).includes('scope=tiny&amp;project=a1&amp;source=a2'))
demo=true;nav();assert(!$('#sidebar').innerHTML.includes('/team?'))
demo=false;delete S.hosted;tiny=true
roomId=21; page='officeLive'; render()
assert(view.innerHTML.includes('href="/office?room=21'))
`, sandbox)
const buttons = new Set(Array.from(code.matchAll(/case '([^']+)'/g), (m) => m[1]))
assert(buttons.has('approve') && buttons.has('act'))
assert.match(readFileSync('web/hub.css', 'utf8'), /@media\s*\(max-width:\s*620px\)/)
console.log('Rendered', keys.length, 'screens and all record forms with stub DOM. No browser layout claim.')
