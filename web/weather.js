// Motion uses the animation clock. Live conditions and daylight use wall time.
// The three light colours are the key light, sky and reflected floor light.
const officeSkies={
 sun:{name:'Nắng nhẹ',colors:['#a9d9fe','#d8eeff','#fff6de','#88aedd'],light:[0xfff1d4,0xf9fbff,0xc6bfda,2.32,1.86],cloud:['#ffffff','#e5f3ff'],amount:.85},
 cloud:{name:'Nhiều mây',colors:['#b1c9e3','#d3e1f5','#faf1f1','#8296c2'],light:[0xe2edff,0xf7f9ff,0xb4b9dc,1.3,2.23],cloud:['#fcfdff','#bacce5'],amount:1.21},
 rain:{name:'Mưa rào',colors:['#425879','#7796b3','#c1d7e8','#334c74'],light:[0xd3e1ff,0xd8ebff,0xaaaed4,1.06,2.2],cloud:['#a1b7d1','#5f7498'],amount:1.34},
 sunset:{name:'Hoàng hôn',colors:['#b0a0e1','#ffb5a3','#ffe4a4','#985481'],light:[0xffbb7f,0xffebed,0xc3a9e8,2.4,1.93],cloud:['#fff2ce','#ed9b9e'],amount:1},
 night:{name:'Đêm sao',colors:['#172349','#38477f','#9679ac','#192344'],light:[0xffcf98,0xb6c4ff,0x9d91ce,1.84,1.74],cloud:['#8178b7','#393e73'],amount:.63},
 snow:{name:'Tuyết rơi',colors:['#94b7de','#c2dbf4','#fbfcff','#7193bd'],light:[0xf0faff,0xe3ebff,0xabbfe4,1.6,2.09],cloud:['#edf8ff','#c2d6ed'],amount:1.05}
}
officeSkies.dawn={...officeSkies.sunset,name:'Bình minh',colors:['#94bafa','#ffd1bd','#ffefd9','#827dab'],light:[0xffd9a6,0xffeef9,0xc0bce0,2,1.93]}
officeSkies.fog={...officeSkies.cloud,name:'Sương mù',colors:['#b6c3d2','#d7dfeb','#e2e6e7','#a1b1c7'],amount:1.55}
for(const kind of ['rain','snow','cloud','fog']){
 officeSkies[kind+'Night']={...officeSkies.night,name:officeSkies[kind].name,
  colors:['#121c36','#304468','#57688a','#16213e'],cloud:['#64769a','#25385b'],
  amount:officeSkies[kind].amount}
}

// Draw static scenery once per size and mood. All moving elements stay behind
// the transparent WebGL scene so precipitation never covers the staff or UI.
function createSkyPainter(canvas,makeCanvas){
 const ctx=canvas.getContext('2d'),cache=new Map(),circle=Math.PI*2
 let width=0,height=0,ratio=1,layer
 function disk(g,x,y,r,fill){
  g.beginPath();g.arc(x,y,r,0,circle);g.fillStyle=fill;g.fill()
 }
 function vertical(g,h,colors){
  const gradient=g.createLinearGradient(0,0,0,h)
  colors.forEach((c,i)=>gradient.addColorStop(i/(colors.length-1),c))
  return gradient
 }
 function cloudSprite(sky,variant){
  const sprite=makeCanvas(400,160),g=sprite.getContext('2d')
  const [top,bottom]=sky.cloud
  const puffs=variant?[[83,99,39],[139,80,52],[200,92,42],[249,72,62],[314,105,29]]
                   :[[70,108,30],[119,92,45],[191,77,67],[249,90,44],[306,103,34]]
  // One softly shaded silhouette, with smaller lit lobes along the upper edge.
  g.beginPath()
  for(const [x,y,r] of puffs){g.moveTo(x+r,y);g.arc(x,y,r,0,circle)}
  g.moveTo(377,125);g.ellipse(200,125,177,24,0,0,circle)
  g.fillStyle=vertical(g,150,[top,top,bottom]);g.fill()
  for(const [x,y,r] of puffs){
   const sheen=g.createRadialGradient(x+r*.38,y-r*.38,0,x,y,r)
   sheen.addColorStop(0,top);sheen.addColorStop(1,top+'00')
   disk(g,x,y,r,sheen)
  }
  return sprite
 }
 function backdrop(kind,w,h){
  const sky=officeSkies[kind],night=kind==='night'||kind.endsWith('Night'),dusk=kind==='sunset'||kind==='dawn'
  const c=makeCanvas(canvas.width,canvas.height),g=c.getContext('2d')
  g.scale(ratio,ratio)
  let seed=845
  function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  g.fillStyle=vertical(g,h,sky.colors.slice(0,3));g.fillRect(0,0,w,h)
  const size=Math.min(w,h),sx=w*(w<540?.864:.794),sy=Math.max(h*(dusk?.29:.209),w<540?154:134)
  const radius=Math.min(49,Math.max(20,size*(dusk?.067:.052)))
  if(kind==='night'||dusk||kind==='sun'){
   const tint=night?'#ccdcff':dusk?'#ffd975':'#fff2ad'
   const halo=g.createRadialGradient(sx,sy,radius*.5,sx,sy,radius*4.5)
   halo.addColorStop(0,tint+(night?'78':'eb'));halo.addColorStop(.45,tint+'55');halo.addColorStop(1,tint+'00')
   disk(g,sx,sy,radius*4.5,halo)
   if(night){
    // Crescent cut out of a separate surface, leaving the halo undisturbed.
    const moon=makeCanvas(180,180),m=moon.getContext('2d')
    disk(m,90,90,86,'#fff7d1');m.globalCompositeOperation='destination-out'
    disk(m,127,57,76,'#000');g.drawImage(moon,sx-radius,sy-radius,2*radius,2*radius)
   }else{
    const sun=g.createLinearGradient(0,sy-radius,0,sy+radius)
    sun.addColorStop(0,'#ffffeb');sun.addColorStop(1,dusk?'#ffda7c':'#ffd460')
    disk(g,sx,sy,radius,sun)
    for(let i=1;i<=2;i++){
     g.beginPath();g.arc(sx,sy,radius*(1+i*.29),0,circle)
     g.lineWidth=1.35;g.strokeStyle='#fffefb59';g.stroke()
    }
   }
  }
  // Hazy layers of roofs and little lit windows along the horizon.
  const unit=Math.min(1.32,Math.max(.58,size/705))
  for(let depth=0;depth<3;depth++){
   for(let x=-10;x<w;){
    const bw=(23+rand()*53)*unit,bh=h*(.055+rand()*.14)*(1.45-depth*.35)
    const top=h-bh,ink=sky.colors[3]
    g.fillStyle=ink;g.globalAlpha=(night?.29:.095)*(depth+1)
    g.fillRect(x,top,bw,bh)
    if(rand()>.55)g.fillRect(x+bw*.24,top-unit*6,bw*.52,unit*6)
    if(depth>0){
     const lit=night||dusk
     g.globalAlpha=lit?.56:.27;g.fillStyle=lit?'#ffdf97':'#f5fbff'
     for(let j=top+6*unit;j<h;j+=9*unit)for(let i=x+5*unit;i<x+bw-5*unit;i+=9*unit)
      if(rand()<(lit?.31:.57))g.fillRect(i,j,4*unit,3*unit)
    }
    x+=bw+(rand()*10+1)*unit
   }
  }
  g.globalAlpha=1
  g.fillStyle=vertical(g,h,[sky.colors[2]+'00',sky.colors[2]+'00',sky.colors[2]+'00',night?'#25255044':sky.colors[2]+'65'])
  g.fillRect(0,0,w,h)
  const dots=Array.from({length:Math.min(270,Math.round(w*h/3800)+30)},()=>[rand(),rand(),rand(),rand()])
  return {image:c,sprites:[cloudSprite(sky,0),cloudSprite(sky,1)],dots,sx,sy,radius}
 }
 function render(g,kind,t){
  const w=width,h=height,sky=officeSkies[kind]
  if(!cache.has(kind))cache.set(kind,backdrop(kind,w,h))
  const {image,sprites,dots,sx,sy,radius}=cache.get(kind)
  g.drawImage(image,0,0,w,h)
  const night=kind==='night'||kind.endsWith('Night'),rain=kind.startsWith('rain'),snow=kind.startsWith('snow')
  if(kind==='night')for(const [a,b,c,d] of dots){
   const x=w*a,y=h*b*.8
   if(Math.hypot(x-sx,y-sy)<radius*1.21)continue
   const light=.64+.34*Math.sin(t*(1+c)+50*d)
   g.globalAlpha=light
   disk(g,x,y,.4+1.04*c,'#fff9d6')
   if(d>.91){
    g.fillRect(x-3*light,y-.38,6*light,.76);g.fillRect(x-.38,y-4*light,.76,8*light)
   }
  }
  const scale=Math.min(w*1.33,h,880)
  for(let i=0;i<9;i++){
   const span=scale*(.18+.08*(i%4))*sky.amount
   const speed=(rain?12:5.3)+i*.68
   const x=((w+span)*((i*.381+.13)%1)+t*speed)%(w+span)-span
   const y=h*(.11+(i*.273)%.66)+4*Math.sin(t*.36+i)
   g.globalAlpha=(kind==='night'?.32:night?.57:rain?.71:.76)-.08*(i%4)
   g.drawImage(sprites[i%2],x,y-span*.25,span,span*.4)
  }
  g.globalAlpha=1
  if(kind.startsWith('fog')){
   g.fillStyle=vertical(g,h,['#dde4ef00','#d6e4f46b','#e8edfa77'])
   g.fillRect(0,0,w,h)
  }
  if(rain||snow)for(const [a,b,c,d] of dots){
   const speed=rain?350+470*d:19+37*d
   const y=(b*(h+34)+speed*t)%(h+34)-17
   if(rain){
    const x=(a*(w+60)+w+60+(.25*h-y)*.22)%(w+60)-30
    const length=8+12*d
    g.strokeStyle='rgba(232,248,255,'+(.31+.47*c)+')'
    g.lineWidth=.66+d*.88
    g.beginPath();g.moveTo(x,y);g.lineTo(x-.22*length,y+length);g.stroke()
   }else{
    const x=(a*(w+50)+10*t+16*Math.sin(c*9+t*(.72+d)))%(w+50)-25
    g.globalAlpha=.4+.6*c
    disk(g,x,y,.8+2.6*d*d,'white')
   }
  }
  g.globalAlpha=1
  if(kind==='sun'||kind==='sunset'||kind==='dawn'){
   // A small flock recedes behind the buildings.
   g.lineCap='round';g.strokeStyle='#5364918c';g.lineWidth=1.5
   const flight=(t*16+w*.24)%(w+180)-90
   for(let i=0;i<4;i++){
    const x=flight+i*20,y=h*.415+Math.abs(i-2)*10+5*Math.sin(t*.67+i*.4)
    const wing=3.4*Math.sin(t*4+i*1.4)
    g.beginPath();g.moveTo(x-6,y-wing);g.quadraticCurveTo(x-1,y-2,x,y+1)
    g.quadraticCurveTo(x+2,y-2,x+6,y-wing);g.stroke()
   }
  }
 }
 function resize(w,h,pixelRatio){
  if(!w||!h||width===w&&height===h)return
  width=w;height=h;ratio=Math.min(pixelRatio,1.5,1500/Math.max(w,h))
  canvas.width=Math.ceil(w*ratio);canvas.height=Math.ceil(h*ratio)
  ctx.setTransform(ratio,0,0,ratio,0,0)
  cache.clear();layer=null
  return true
 }
 function draw(state,t){
  const {from,to,blend}=state
  if(!width||!height)return
  for(const key of cache.keys())if(key!==from&&key!==to)cache.delete(key)
  render(ctx,from,t)
  if(blend>0){
   if(!layer)layer=makeCanvas(canvas.width,canvas.height)
   const g=layer.getContext('2d')
   g.setTransform(ratio,0,0,ratio,0,0)
   render(g,to,t)
   ctx.globalAlpha=blend;ctx.drawImage(layer,0,0,width,height);ctx.globalAlpha=1
  }
 }
 return {resize,draw}
}

function createOfficeWeather(){
 const sky=$('sky'),map=$('map'),picker=$('weatherPicker'),button=$('weatherButton'),panel=$('weatherPanel')
 const makeCanvas=(w,h)=>{
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  return el
 }
 const painter=createSkyPainter(sky,makeCanvas)
 const glass=makeCanvas(144,96),g=glass.getContext('2d')
 const live=localConditions()
 const names={live:'Trực tiếp',sun:'Nắng nhẹ',cloud:'Nhiều mây',rain:'Mưa rào',snow:'Tuyết rơi',sunset:'Hoàng hôn',night:'Đêm sao',off:'Tắt cảnh'}
 const key='sang-lab-os.weather.v2',previousKey=key+'.previous',toggle=$('weatherToggle')
 let mode='live',previous='live',last=-1,dirty=true
 try{
  const value=localStorage.getItem(key)
  if(Object.hasOwn(names,value))mode=value
  const saved=localStorage.getItem(previousKey)
  if(saved!=='off'&&Object.hasOwn(names,saved))previous=saved
 }catch{}
 const glyph=k=>'<span class="skyGlyph '+k+'">'+icon(k==='live'?'locate':'sky_'+k,20)+'</span>'
 function controls(state){
  const kind=state.from
  const label=mode==='live'?[state.temp,state.description,state.clock].filter(Boolean).join(' · '):names[mode]
  const title='Thời tiết · '+label
  button.title=title
  button.setAttribute('aria-label',title)
  if(mode==='live'){
   const measurement=state.temp||'Vị trí'
   button.innerHTML=glyph(state.temp?state.icon:'live')+'<span class="skyTemp">'+measurement+'</span><span class="skyClock">'+state.clock+'</span>'+icon('down',15)
  }else button.innerHTML=glyph(kind)+'<span>'+names[mode]+'</span>'+icon('down',15)
  map.dataset.sky=kind.endsWith('Night')?'night':kind
  sky.hidden=mode==='off'
 }
 const choices=$('weatherChoices')
 choices.innerHTML=Object.keys(names).map(k=>'<button data-sky="'+k+'">'+glyph(k)+names[k]+'</button>').join('')
 function show(open){
  panel.hidden=!open
  button.setAttribute('aria-expanded',String(open))
  if(open){
   $('manualSky').open=mode!=='live'
   panel.scrollTop=0
   panelSize()
  }
 }
 function markChoice(){
  for(const child of choices.children)child.setAttribute('aria-pressed',String(child.dataset.sky===mode))
 }
 markChoice()
 button.onclick=()=>show(panel.hidden)
 picker.addEventListener('keydown',e=>{
  if(!panel.hidden&&e.key==='Escape'){e.preventDefault();show(false);button.focus()}
 })
 document.addEventListener('pointerdown',e=>{
  if(!panel.hidden&&!picker.contains(e.target))show(false)
 })
 picker.addEventListener('focusout',e=>{
  if(e.relatedTarget&&!picker.contains(e.relatedTarget))show(false)
 })
 function panelSize(){
  panel.style.maxHeight=Math.max(180,map.clientHeight-$('mapTop').offsetHeight-20)+'px'
 }
 function size(){
  if(!panel.hidden)panelSize()
  if(painter.resize(map.clientWidth,map.clientHeight,devicePixelRatio))dirty=true
 }
 function draw(seconds){
  const state=mode==='live'?live.read():{from:mode,to:mode,blend:0}
  const fast=state.from.startsWith('rain')||state.from.startsWith('snow')
  if(!dirty&&(mode==='off'||seconds-last<(fast?1/32:1/16)))return null
  if(dirty)controls(state)
  dirty=false;last=seconds
  if(mode==='off')return state
  painter.draw(state,seconds)
  // Sample a wide strip of the actual skyline for the glass, plus a reflection.
  const w=sky.width,h=sky.height
  g.drawImage(sky,w*.07,h*.05,w*.69,h*.95,0,0,144,96)
  g.fillStyle='#ffffff38';g.beginPath()
  g.moveTo(58,0);g.lineTo(81,0);g.lineTo(27,96);g.lineTo(4,96);g.fill()
  return state
 }
 const api={draw,glass,size,redraw:null,get enabled(){return mode!=='off'}}
 function repaint(){dirty=true;api.redraw?.()}
 function setMode(value){
  if(value==='off'&&mode!=='off'){
   previous=mode
   try{localStorage.setItem(previousKey,previous)}catch{}
  }
  mode=value
  try{localStorage.setItem(key,mode)}catch{}
  const off=mode==='off'
  picker.hidden=off
  toggle.setAttribute('aria-pressed',String(off))
  toggle.innerHTML=icon(off?'sky_cloud':'sky_off',19)+'<span>'+(off?'Bật thời tiết':'Tắt thời tiết')+'</span>'
  toggle.title=off?'Bật lại thời tiết · '+names[previous]:'Ẩn thời tiết và dừng cập nhật vị trí'
  markChoice()
  if(mode==='live'){
   $('manualSky').open=false
   live.start()
  }else{
   live.stop()
   $('weatherPlace').textContent='Cảnh thủ công'
   $('weatherReading').textContent=names[mode]
   $('sunHours').hidden=true
   $('weatherStatus').textContent='Chọn Trực tiếp để đồng bộ lại với thời tiết và giờ địa phương.'
   repaint()
  }
 }
 live.onChange=repaint
 live.onLive=()=>setMode('live')
 choices.onclick=e=>{
  const selected=e.target.closest('button[data-sky]')?.dataset.sky
  if(!Object.hasOwn(names,selected))return
  show(false)
  setMode(selected)
  const target=selected==='off'?toggle:button
  target.focus({preventScroll:true})
 }
 toggle.hidden=false
 toggle.onclick=()=>{
  show(false)
  setMode(mode==='off'?previous:'off')
 }
 size()
 setMode(mode)
 return api
}
