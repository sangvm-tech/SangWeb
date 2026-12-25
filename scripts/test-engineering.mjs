import vm from 'node:vm'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const script=readFileSync('web/engineering.js','utf8').split("$('#refresh').onclick")[0]
const roster=JSON.parse(readFileSync('agency/engineering.json','utf8'))
const row={id:"a".repeat(32),kind:"feature",dev:18,project:"sang",title:'<img src=x onerror=oops>',state:'waiting',updated:Date.now(),pass:1,fail:0,files:[],feedback:[],tasks:[],events:[],history:[],artifact:{css:'CSS',checks:[{ok:true,name:'QA'}],diff:'<script>oops',review:{by:5,ok:true}},commit:'qa',briefVersion:'v'}
const fixture={actor:{manager:true},items:[row],records:[],roster,health:{release:'v',linked:[]},config:{level:3,intervals:[5,60,1440,10080,43200]},departments:[],projects:[]}
const render=(search,member=false)=>{
 const env=vm.createContext({location:{search},document:{addEventListener(){}},URLSearchParams,fixture,row,member})
 return vm.runInContext(script+`
 S=fixture;manager=!member;R=S.items;roster=manager?S.roster:null;records=[];projects={sang:'Test'}
 if(q.has('id'))detail=fixture.items[0]
 ;[Object.keys(labels),content()]`,env)
}
const [views]=render('')
assert.equal(views.length,32)
for(const v of [...views.filter(v=>v!=='floor').map(v=>'?view='+v),'?id=one','?person=18']){
 const [,html]=render(v)
 assert.ok(html.length>20,v)
 assert.doesNotMatch(html,/<img src=x onerror=oops>|<script>oops/)
}
const html=render('?id=one')[1]
assert.match(html,/iframe sandbox/)
assert.match(html,/Duyệt bản sửa/)
assert.doesNotMatch(render('?id=one',true)[1],/Duyệt bản sửa|Tải patch|iframe/)
assert.doesNotMatch(render('?view=settings',true)[1],/Lưu chính sách/)
assert.equal(new Set(roster.people.map(a=>a.system)).size,50)
console.log('Verified 32 menu destinations, escaped text, member and manager controls, sandbox and profile views')
