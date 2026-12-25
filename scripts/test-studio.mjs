import {readFileSync} from 'node:fs'
import {createContext,runInContext} from 'node:vm'
import assert from 'node:assert/strict'

const read=name=>readFileSync('web/'+name+'.js','utf8')
const elements={}
for(const name of ['page','source','movie','export','cutHint','clipKind','clipChoice','clipInfo','shareClip','saveClip','clipGuide','transferStatus','start','end','silent','status','pickVideo','updateNotice','applyRelease','toast'])elements[name]={}
elements.source.files=[]
const video=elements.movie
const transfers=[],saved=[],notices=[]
let interval,closed=false,refreshes=0
const navigator={}
const ctx=createContext({
 window:{addEventListener(){}},File,URL,navigator,
 document:{getElementById:key=>elements[key],documentElement:{dataset:{release:'current'}}},
 setInterval(fn){interval=fn;return 1},clearInterval(){interval=null},
 setTimeout(){},clearTimeout(){},location:{reload(){refreshes++}},confirm:()=>false
})
for(const js of [read('icons'),read('media'),read('app').split('init().catch(')[0]])runInContext(js,ctx)
ctx.download=(file,name)=>saved.push({file,name})
ctx.toast=text=>notices.push(text)
ctx.showEditor()
assert.match(elements.page.innerHTML,/https:\/\/www.capcut.com\/editor" target="_blank" rel="noopener noreferrer"/)
assert.equal(elements.saveClip.disabled,true)
assert.equal(elements.shareClip.hidden,true)
assert.equal(elements.export.hidden,true)
const original=new File(['raw'],'Bản gốc.mp4',{type:'video/mp4'})
elements.source.files=[original];elements.source.onchange()
assert.equal(elements.saveClip.disabled,false)
elements.saveClip.onclick()
assert.equal(saved[0].file,original)
assert.equal(transfers.length,0)

// File sharing requires an explicit tap, including after an export.
navigator.canShare=({files})=>files[0].type==='video/mp4'
navigator.share=async({files})=>transfers.push(files[0])
ctx.refreshTransfer()
assert.equal(elements.shareClip.hidden,false)
await elements.shareClip.onclick()
assert.equal(transfers[0],original)
navigator.share=async()=>{throw {name:'AbortError'}}
await elements.shareClip.onclick()
assert.match(elements.transferStatus.textContent,/hủy/)
navigator.share=async({files})=>transfers.push(files[0])
video.duration=9
video.currentTime=0
video.pause=()=>{}
video.play=async()=>{video.currentTime=9;interval()}
video.captureStream=()=>({getTracks:()=>[{stop(){closed=true}}]})
ctx.window.MediaRecorder=ctx.MediaRecorder=class{
 static isTypeSupported(t){return t==='video/mp4'}
 constructor(source,{mimeType}){this.mimeType=mimeType}
 start(){this.state='recording'}
 stop(){
  this.state='inactive'
  this.ondataavailable({data:new Blob(['clip'],{type:this.mimeType})})
  this.onstop()
 }
}
ctx.showEditor()
elements.source.onchange()
video.onloadedmetadata()
elements.start.value='0';elements.end.value='4'
await elements.export.onclick()
assert.ok(closed)
assert.equal(elements.clipChoice.hidden,false)
assert.equal(transfers.length,1)
assert.equal(saved[1].file.type,'video/mp4')
assert.equal(await saved[1].file.text(),'clip')
await elements.shareClip.onclick()
assert.equal(transfers[1],saved[1].file)
elements.clipKind.value='source';elements.clipKind.onchange()
await elements.shareClip.onclick()
assert.equal(transfers[2],original)
elements.source.files=[new File(['new'],'B.webm',{type:'video/webm'})]
elements.source.onchange()
assert.equal(elements.shareClip.hidden,true)
assert.equal(elements.clipChoice.hidden,true)
ctx.MediaRecorder.isTypeSupported=t=>t==='video/webm'
assert.equal(runInContext('exportFormat()',ctx),'video/webm')
assert.equal(runInContext('fileExtension(exportFormat())',ctx),'webm')
ctx.leaveEditor()
assert.equal(notices.length,0)

elements.updateNotice.hidden=true
ctx.checkRelease('current')
assert.equal(elements.updateNotice.hidden,true)
ctx.checkRelease('new')
assert.equal(elements.updateNotice.hidden,false)
elements.applyRelease.onclick()
assert.equal(refreshes,0)
ctx.confirm=()=>true
runInContext('recording=true',ctx)
elements.applyRelease.onclick()
assert.equal(refreshes,0)
runInContext('recording=false',ctx)
elements.applyRelease.onclick()
assert.equal(refreshes,1)
console.log('Verified app update prompt and Studio handoff with simulated recording, native file share, cancellation and download fallback')
