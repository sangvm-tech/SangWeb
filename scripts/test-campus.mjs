// Wire the public office entry point to the v17 API contract without accessing production.
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'

const {agents:roles,departments}=JSON.parse(readFileSync('agency/roles.json','utf8'))
const state={agents:[],departments:[],tasks:[{title:'Hoàn tất đối soát',status:'IN_PROGRESS',
 assigned_agent:87,project:'tinypop',id:'money'}],meetings:[],projects:[{id:'tinypop',title:'TinyPop',state:'active',tiny:true}],
 role:'ceo',settings:{ceo:'Chủ văn phòng'},hosted:{online:true,release:'test'}}
const nodes=new Map()
const element=id=>{
 if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',value:'',classList:{add(){},toggle(){},contains(){return false}},
  insertAdjacentHTML(_,text){this.innerHTML+=text},setAttribute(){},remove(){this.removed=true},querySelector:element,closest(){return this},scrollIntoView(){},showModal(){this.open=true},close(){this.open=false}})
 return nodes.get(id)
}
let sent=0,current,update
const queries=[]
const office={paint(){},rebuild(){},focus(){},reset(){},player:{unfollow(){},sync(){},watch(){},route:null},watch(id){current=id}}
const env={
 document:{querySelector:element,getElementById:element,body:element('body'),documentElement:{dataset:{release:'test'}},querySelectorAll:()=>[]},
 window:{addEventListener(){},scrollTo(){}},location:{pathname:'/office',search:'?room=21',assign(url){current=url}},
 crypto:{randomUUID},sessionStorage:{getItem:()=>null},URLSearchParams,innerWidth:390,
 createOffice:()=>office,setInterval(f){update=f},setTimeout(){},clearTimeout(){},
 async fetch(path,opts){
  queries.push(path)
  assert.equal(opts.headers['X-Demo'],'0')
  if(path==='/v1/do/plan'){
   sent++
   assert.deepEqual(JSON.parse(opts.body),{brief:'Kiểm tra kho',tiny:true})
   assert(opts.headers['Idempotency-Key'])
   return {ok:true,json:()=>({id:'tinypop'})}
  }
  assert(['/v1/state','/v1/boot'].includes(path))
  return {ok:true,json:()=>structuredClone(path==='/v1/state'?state:{roles,departments})}
 }
}
vm.createContext(env)
const run=s=>vm.runInContext(s,env)
for(const name of ['icons','assignment-motion','meetings','commons','media','chat','team','campus','app']){
 run(readFileSync('web/'+name+'.js','utf8').split('init().catch(')[0])
}
await run('init()')
assert.equal(run('floor'),5)
assert.match(element('stats').textContent,/21 phòng ban · 91 nhân viên AI · 1 đang làm/)
assert.match(element('panel').innerHTML,/15 nhân viên/)
assert.match(element('panel').innerHTML,/archive=1/)
assert.equal(run('staff.find(a=>a.active).key'),87)
assert.equal(run('commons.level'),6)
run('selectRoom(23)')
assert.match(element('panel').innerHTML,/Trọng/)
assert.match(element('panel').innerHTML,/Đang làm/)
run("choosePerson(campus.plan.index.get('87'))")
assert.match(element('dialog').innerHTML,/Hoàn tất đối soát/)
assert.match(element('dialog').innerHTML,/room=21&amp;employee=87/)
run('changeFloor(0); selectRoom(3)')
assert.match(element('panel').innerHTML,/Nghiên cứu/)
assert.match(element('panel').innerHTML,/Hạnh/)
run('changeFloor(6)')
assert.match(element('panel').innerHTML,/Phòng họp B/)
run('changeFloor(5)')
element('brief').value='Kiểm tra kho'
await element('dispatch').onsubmit({preventDefault(){}})
assert.equal(sent,1)
assert.equal(current,'tinypop')
assert.equal(element('brief').value,'')
state.hosted.online=false
await update()
assert.equal(element('send').disabled,true)
assert.match(element('campNotice').textContent,/đang nghỉ/)
run('go(4)')
assert.match(current,/view=messages/)
env.location.search='?archive=1'
assert.equal(await run('loadCampus()'),null)
assert(queries.every(url=>url.startsWith('/v1/')))
console.log('Verified Agency entry, room selection, agent links, status, archive, TinyPop assignment and offline state')
const engineering=JSON.parse(readFileSync('agency/engineering.json','utf8'))
env.document.body.dataset={visit:'1'}
env.location.search='?floor=engineering'
env.fetch=async path=>{
 assert.ok(['/visit/state','/visit/boot'].includes(path))
 return {ok:true,json:()=>structuredClone(path.endsWith('/state')?{...state,viewer:{local:true,name:'Nhân viên'},role:'visitor',projects:[],tasks:[]}:{roles,departments,engineering})}
}
await run('init()')
assert.equal(run('floor'),6)
assert.equal(run('staff.length'),136)
assert.match(element('stats').textContent,/136 nhân viên/)
assert.equal(element('dispatch').removed,true)
assert.match(element('panel').innerHTML,/SANG LAB TECHNOLOGY CENTER/)
assert.doesNotMatch(element('panel').innerHTML,/archive=1/)
assert.doesNotMatch(element('nav').innerHTML,/Báo cáo|Chat chung/)
assert.equal(element('.rail a').href,'/staff')
run("changeFloor(7);selectRoom(28);choosePerson(campus.plan.index.get('56'))")
assert.match(element('dialog').innerHTML,/FRONTEND DEVELOPER/)
assert.doesNotMatch(element('dialog').innerHTML,/Hồ sơ chi tiết|view=messages|Giao dự án/)
run('changeFloor(8);changeFloor(9);changeFloor(10)')
assert.match(element('panel').innerHTML,/Phòng họp B/)
await update()
console.log('Verified guest campus, engineering floor selection, read-only employee panel and refresh')
