// Exercise the production catalog and projection with hostile and mixed-scope records.
import vm from 'node:vm'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const source=path=>readFileSync(path,'utf8')
const shared=source('web/menu-catalog.js')
const {menuCatalog,memberData,activeMenus}=vm.runInNewContext(
  shared+'\nconst memberLibrary={menuCatalog}\n'+source('worker/member-access.js')+
  '\n;({menuCatalog,memberData,activeMenus})')
const grants={}
for(const [space,groups] of Object.entries(menuCatalog)){
 const ids=groups.flatMap(g=>g.items.map(x=>x.id))
 assert.equal(ids.length,space==='agency'?35:40)
 assert.equal(ids.length,new Set(ids).size)
 grants[space]=Object.fromEntries(groups.map(g=>[g.id,{on:true,items:g.items.map(i=>i.id)}]))
}
const fixture={
 boot:{roles:{1:{name:'Agency',department:1},77:{name:'Shop',department:21}},templates:{'TinyPop · 3D':[{title:'In'}],'Kịch bản':[]}},
 state:{
  projects:[{id:'a',title:'Agency',tiny:false},{id:'b',title:'Shop',tiny:true}],
  tasks:[{title:'Task A',project:'a'},{title:'Task B',project:'b'},{title:'PRIVATE',project:'unknown'},{id:'secret',title:'PRIVATE',project:'a',node:{channel:'dm-1'}}],
  messages:[{channel:'chung',project:'a',body:'A'},{channel:'chung',project:'b',body:'B'},
    {channel:'dm-1',project:'a',body:'PRIVATE'},{channel:'meeting',project:'b',body:'PRIVATE'}],
  expenses:[{name:'Shop',amount:50},{project:'a',name:'Agency',amount:12}],
  memory:[{title:'PRIVATE',scope:'ceo'},{project:'a',title:'Agency',scope:'project'},{title:'Shop',scope:'tiny'}],
  deliverables:[{task:'secret',project:'a',body:'PRIVATE'}],
  orders:[{id:'A1',email:'PRIVATE',payment:'paid',token:'PRIVATE'}],
  customers:[{name:'A',address:'PRIVATE'}],settings:{ceo:'PRIVATE',secret:'PRIVATE'},
  integrations:[{name:'App',access_token:'PRIVATE'}],exchange:{last_error:'PRIVATE',host:'PRIVATE'},
  notifications:[{title:'PRIVATE',project:'unknown'},{title:'PRIVATE',ref:'secret',project:'a'},{id:'secret',title:'PRIVATE',project:'a',node:{channel:'dm-1'}}],
  assets:[{name:'<script>BAD',project:'a',sha:'PRIVATE',text:'PRIVATE'}]
 }
}
const links=activeMenus({agency:1,tiny:1,menu_permissions:JSON.stringify(grants)})
const nodes=new Map()
function get(key){
 if(!nodes.has(key))nodes.set(key,{value:'',innerHTML:'',classList:{toggle(){}},setAttribute(){},scrollIntoView(){}})
 return nodes.get(key)
}
const env=vm.createContext({document:{querySelector:get,body:get('body'),addEventListener(){}},window:{addEventListener(){}},setInterval(){}})
vm.runInContext(shared,env)
vm.runInContext(source('web/member-hub.js').replace(/\nload\(\)\s*$/,'\n'),env)
for (const scope of ['agency','tiny']){
 for(const group of links[scope]){
  for(const item of group.items){
   const view=item.id
   const packet=memberData(fixture,scope,view)
   assert.ok(packet,scope+'.'+view)
   assert.doesNotMatch(JSON.stringify(packet),/PRIVATE/)
   env.packet={...packet,name:'User <img>',scope,view,catalog:links}
   vm.runInContext('render(packet)',env)
   assert.match(get('#sidebar').innerHTML,/aria-current="page"/)
   assert.doesNotMatch(get('#sidebar').innerHTML,/<img>/)
   assert.doesNotMatch(get('#records').innerHTML,/<script>BAD/)
   assert.ok(get('#view').innerHTML.includes(item.name))
   if(['tasks','projects','messages','agents','builder','expenses','memory'].includes(view)){
    assert.equal(packet.rows.length,1,view)
    assert.doesNotMatch(JSON.stringify(packet.rows),scope==='agency'?/Shop|Task B|TinyPop|"B"/:/Agency|Task A|Kịch bản|"A"/)
   }
  }
 }
}
const narrow=activeMenus({agency:1,tiny:1,menu_permissions:JSON.stringify({agency:{home:{on:true,items:['projects']}}})})
env.packet={...memberData(fixture,'agency','projects'),scope:'agency',view:'projects',name:'S',catalog:narrow}
vm.runInContext('render(packet)',env)
assert.doesNotMatch(get('#sidebar').innerHTML,/TinyPop|view=orders|view=tasks|view=home|view=settings/)
assert.match(get('#sidebar').innerHTML,/view=projects/)
console.log('Verified 75 menu entries, scoped sidebar rendering, data isolation and safe projections')
