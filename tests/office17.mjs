// Test the actual Three geometry and projection. No graphics driver or browser involved.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const context = {
  assert,
  console: { warn() {}, log() {}, error: console.error },
  window: { devicePixelRatio: 1 },
  document: { createElement: () => ({ style: {}, dataset: {} }) },
  matchMedia: () => ({ matches: false }),
  ResizeObserver: class {
    observe() {}
    disconnect() {}
  },
  cancelAnimationFrame() {},
}
vm.createContext(context)
vm.runInContext(readFileSync('web/three.min.js', 'utf8'), context)
context.THREE.WebGLRenderer = class {
  domElement = { setAttribute() {} }
  setPixelRatio() {}
  setSize() {}
  render() {}
  dispose() {}
}
const { agents } = JSON.parse(readFileSync('agency/roles.json'))
context.agents = Object.values(agents)
vm.runInContext(readFileSync('web/companions.js', 'utf8'), context)
vm.runInContext(readFileSync('web/hub.office.js', 'utf8'), context)
vm.runInContext(
  `
const total=new Set()
for(let i=1;i<=21;i++){
 const room=agents.filter(a=>a.department===i), view=new OfficeScene(room,i===21)
 assert(room.length>0)
 const cats=view.kittens
 assert(cats.cats.length>=1)
 assert.equal(cats.meshes.length,3)
 const names=new Set()
 const first=cats.meshes[0].instanceMatrix.array.slice()
 cats.update(3.4)
 assert.notDeepEqual(cats.meshes[0].instanceMatrix.array,first)
 for(const m of cats.meshes)assert(m.instanceMatrix.array.every(Number.isFinite))
 const cat=cats.cats[0],position=cat.root.position.clone()
 names.add(cats.pet({object:cats.meshes[0],instanceId:0}))
 cats.update(4.2)
 assert.equal(cat.root.position.distanceTo(position),0)
 cats.update(6.8)
 assert.equal(names.size,1)
 for(const [clientWidth,clientHeight] of [[302,264],[820,480]]){
  view.mount({clientWidth,clientHeight,replaceChildren(){}},true)
  const coords=new Set()
  for(const {label,head} of view.people){
   total.add(label.dataset.do)
   const x=parseFloat(label.style.left),y=parseFloat(label.style.top)
   assert(x>=0&&x<=100&&y>=0&&y<=100)
   coords.add(x+'-'+y)
  }
  assert.equal(coords.size,room.length)
 }
 view.dispose()
 assert(!view.scene.children.some(o=>o.userData.cats))
}
assert.equal(total.size,91)
`,
  context,
)
console.log('21 rooms, 91 different profile actions, 2 projection sizes passed')
