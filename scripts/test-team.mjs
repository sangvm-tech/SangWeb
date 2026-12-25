import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'

const nodes=new Map()
function element(key){
 if(!nodes.has(key))nodes.set(key,{innerHTML:'',classList:{toggle(){}},addEventListener(){},showModal(){this.open=true},close(){this.open=false}})
 return nodes.get(key)
}
const scripts=readFileSync('web/collaboration.js','utf8').replace(/perform\(load\)\s*$/,'')
const data={
 self:{id:'ceo',owner:true,name:'CEO',agency:2,tiny:2},scope:'agency',
 accounts:[{id:'mem',name:'Mỹ <script>BAD',agency:1,tiny:2,email:'my@example.test',enabled:1,revision:2}],
 tasks:[{id:'task',title:'Thử lô in',priority:'urgent',status:'assigned',mine:false,manage:true,receiver:'Mỹ',sender:'CEO',due:'2027-03-01'}],
 targets:[{id:'mem',name:'Mỹ <script>BAD'}]
}
const state={projects:[{id:'proj',title:'Dự án ABC',tiny:true},{id:'other',title:'Private project',tiny:false}],tasks:[]}
const env={
 document:{getElementById:()=>null,querySelector:element,querySelectorAll:()=>[],addEventListener(){},body:element('body')},
 window:{addEventListener(){}},location:{origin:'https://example.test',search:''},
 history:{replaceState(){}},setTimeout(){},setInterval(){},clearTimeout(){},URL,URLSearchParams,crypto,
 fetch:async path=>{
  const req=new URL(path,'https://example.test')
  if(req.pathname==='/v1/state') return {ok:true,json:()=>state}
  if(req.pathname==='/team-api/detail')return {ok:true,json:()=>({task:data.tasks[0],events:[{name:'X',verb:'submit',note:'https://example.test/result <img onerror=BAD>',created:100}]})}
  assert.equal(req.pathname,'/team-api/state')
  return {ok:true,json:()=>({...data,scope:req.searchParams.get('scope')||'agency'})}
 }
}
vm.createContext(env)
const run=s=>vm.runInContext(s,env)
run(scripts)
await run('load()')
assert.match(element('#cards').innerHTML,/Thử lô in/)
await run("handle('members')")
assert.match(element('#board').innerHTML,/Tạo tài khoản/)
assert.doesNotMatch(element('#board').innerHTML,/<script>BAD/)
assert.match(element('#board').innerHTML,/Chủ sở hữu · Được bảo vệ/)
await run("handle('new')")
assert.match(element('#formArea').innerHTML,/name="admin"/)
element('#formArea [name=admin]').value='1'
element('#formArea [name=admin]').onchange()
assert.equal(element('#adminInfo').hidden,false)
assert.equal(element('#memberRoles').hidden,true)
assert.match(element('#formArea').innerHTML,/name="agency"/)
assert.match(element('#formArea').innerHTML,/name="tiny"/)
assert.match(element('#formArea').innerHTML,/name="username"/)
assert.match(element('#formArea').innerHTML,/name="password" type="password"/)
assert.doesNotMatch(element('#formArea').innerHTML,/name="email"/)
assert.match(element('#board').innerHTML,/https:\/\/example.test\/staff/)
await run("handle('scope/tiny');")
await run("assignment('proj')")
assert.match(element('#formArea').innerHTML,/Dự án ABC/)
assert.doesNotMatch(element('#formArea').innerHTML,/Private project|<script>BAD/)
data.self={id:'mem',name:'Mỹ',owner:false,agency:1,tiny:2}
data.tasks[0].mine=true
data.tasks[0].manage=false
await run("handle('scope/agency')")
assert.doesNotMatch(element('#board').innerHTML,/data-cmd="assign"|data-cmd="members"/)
await run("work('task')")
assert.match(element('#formArea').innerHTML,/Gửi kết quả/)
assert.match(element('#formArea').innerHTML,/rel="noopener noreferrer"/)
assert.doesNotMatch(element('#formArea').innerHTML,/Hủy việc|<img onerror/)
assert.match(readFileSync('web/index.html','utf8'),/Quản lý<small data-app-version><\/small>/)
console.log('Verified role-aware team menus, permissions form, task details, scoped project picker and the management label')
const staffForm=element('#staffLogin')
staffForm.reset=()=>{}
staffForm.querySelector=element
element('#revealLogin').setAttribute=()=>{}
let signed=false
const guest=vm.createContext({...env,
 document:{...env.document,getElementById:id=>id==='staffLogin'?staffForm:null},
 location:{...env.location,pathname:'/staff'},
 FormData:class { *[Symbol.iterator]() { yield ['username','test-only'];yield ['password','qa-only-password'] } },
 fetch:async(url,opts)=>{
  const path=new URL(url).pathname
  assert.ok(path.startsWith('/staff-api/'))
  if(path==='/staff-api/login'){
   assert.equal(opts.method,'POST')
   assert.equal(JSON.parse(opts.body).username,'test-only')
   signed=true
  }else if(path==='/staff-api/logout')signed=false
  else if(!signed)return {status:401,ok:false}
  return {status:200,ok:true,json:()=>({...data,scope:'agency',accounts:[]})}
 }
})
vm.runInContext(scripts,guest)
await vm.runInContext('load()',guest)
assert.equal(element('main').hidden,true)
assert.equal(element('#staffEntry').hidden,false)
await staffForm.onsubmit({preventDefault(){}})
assert.equal(element('main').hidden,false)
assert.equal(element('#staffEntry').hidden,true)
assert.match(element('#user').innerHTML,/data-cmd="logout"/)
assert.match(element('#user').innerHTML,/href="\/office"/)
assert.doesNotMatch(element('#user').innerHTML,/chatgpt/i)
await vm.runInContext("handle('logout')",guest)
assert.equal(signed,false)
assert.equal(element('main').hidden,true)
assert.equal(element('#board').innerHTML,'')
console.log('Verified employee web sign-in, employee-only API, logout and clearing of board')
const catalog=vm.runInNewContext(readFileSync('web/menu-catalog.js','utf8')+'\n;menuCatalog')
env.catalog=catalog
const editor=run("data.catalog=catalog;menuEditor({menus:{agency:{home:{on:false,items:['projects']}}}})")
assert.equal((editor.match(/data-master/g)||[]).length,9)
assert.equal((editor.match(/data-leaf=/g)||[]).length,75)
assert.match(editor,/data-leaf="projects" checked/)
assert.match(editor,/Quyền xem danh mục/)
assert.match(editor,/Xưởng 3D/)
assert.match(editor,/Truyền thông/)
assert.match(run("data.catalog={tiny:[],agency:[{items:[{id:'projects'}]}]};menuEntry()"),/view=projects/)
assert.equal(run("data.catalog={tiny:[],agency:[]};menuEntry()"),'')
// Event handling unit tests for the independent master switch and remembered subset.
const switcher=element('#grants')
const master={checked:false}
const leaves=['home','projects'].map(leaf=>({checked:false,dataset:{leaf}}))
const section={
 dataset:{group:'home'},
 querySelector:q=>q==='[data-master]'?master:leaves.find(x=>x.checked),
 querySelectorAll:q=>q==='input'?[master,...leaves]:q.includes(':checked')?leaves.filter(x=>x.checked):leaves
}
const panel={dataset:{panel:'agency'},querySelectorAll:()=>[section]}
switcher.querySelectorAll=()=>[]
env.document.querySelectorAll=()=>[panel]
run("data.catalog=catalog;bindMenus()")
function change(node,checked){
 node.checked=checked
 node.closest=()=>section
 switcher.onchange({target:node})
 return JSON.parse(run("JSON.stringify(readMenus().agency.home)"))
}
assert.deepEqual(change(master,true),{on:true,items:['home','projects']})
assert.deepEqual(change(leaves[0],false),{on:true,items:['projects']})
assert.deepEqual(change(master,false),{on:false,items:['projects']})
assert.deepEqual(change(master,true),{on:true,items:['projects']})
assert.deepEqual(change(leaves[1],false),{on:false,items:[]})
assert.deepEqual(change(leaves[0],true),{on:true,items:['home']})
console.log('Verified group defaults, individual switches and restoration after pausing')
