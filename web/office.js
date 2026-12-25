function createOffice(getCommons=()=>null){
 const wrap=$('scene'),weather=createOfficeWeather(),view=createOfficeView(weather.glass,getCommons)
 const deskToggle=$('deskToggle'),deskKey='sang-lab-os.staff.still'
 let visible=false,updating=false,still=false
 try{still=localStorage.getItem(deskKey)==='true'}catch{}
 const player=createAssignmentPlayer(rebuild,()=>view.reset(),still,getCommons)
 // Keep the static room, camera and HTML labels out of the animation loop.
 const reduce=matchMedia('(prefers-reduced-motion: reduce)'),motion=$('motion')
 let playing=!reduce.matches,inView=true,clock=0,skyClock=0,frame=0,last=null
 function renderFrame(now){
  frame=0
  if(!playing||!inView||document.hidden||$('home').hidden||!visible)return
  if(last===null)last=now
  const elapsed=now-last
  if(elapsed>=1000/30-.6){
   last=now
   const dt=Math.min(elapsed,90)/1000
   skyClock+=dt
   if(!player.atDesks){
    clock+=dt
    updating=true
    player.tick(dt)
    updating=false
   }
   const skyChanged=updateSky()
   if(skyChanged||!player.atDesks)view.animate(clock)
  }
  frame=requestAnimationFrame(renderFrame)
 }
 function syncMotion(){
  const idle=player.atDesks&&!weather.enabled
  motion.disabled=idle
  const animated=player.atDesks?'cảnh thời tiết':weather.enabled?'nhân viên và thời tiết':'nhân viên'
  motion.title=idle?'Bản đồ đang đứng yên':(playing?'Tạm dừng ':'Tiếp tục ')+animated
  motion.setAttribute('aria-label',motion.title)
  const run=!idle&&playing&&inView&&!document.hidden&&!$('home').hidden&&visible
  if(run&&!frame&&!updating)frame=requestAnimationFrame(renderFrame)
  if(!run){
   if(frame)cancelAnimationFrame(frame)
   frame=0;last=null
  }
 }
 function setMotion(on){
  playing=on;player.motion(on)
  labelDesks()
  motion.innerHTML=icon(on?'pause':'play',18)
  syncMotion()
 }
 function labelDesks(){
  const fixed=player.atDesks
  deskToggle.setAttribute('aria-pressed',String(fixed))
  const label=fixed?(playing?'Bật di chuyển':'Bỏ cố định'):'Về đúng chỗ'
  deskToggle.innerHTML=icon(fixed?'walk':'desk',19)+'<span>'+label+'</span>'
  deskToggle.title=fixed?'Bỏ cố định vị trí nhân viên':'Đưa tất cả nhân viên về đúng bàn và giữ yên'
 }
 deskToggle.hidden=false
 deskToggle.onclick=()=>{
  player.hold(!player.atDesks)
  labelDesks()
  try{localStorage.setItem(deskKey,String(player.atDesks))}catch{}
 }
 motion.hidden=false
 motion.onclick=()=>setMotion(!playing)
 setMotion(playing)
 reduce.addEventListener?.('change',e=>setMotion(!e.matches))
 document.addEventListener('visibilitychange',syncMotion)
 if(typeof IntersectionObserver!=='undefined'){
  new IntersectionObserver(entries=>{
   inView=entries[entries.length-1].isIntersecting
   syncMotion()
  }).observe(wrap)
 }

 function updateSky(){
  const state=weather.draw(skyClock)
  if(state)view.light(state)
  return !!state
 }
 function paint(){
  visible=!!(wrap.clientWidth&&wrap.clientHeight)
  syncMotion()
  if(!visible)return
  weather.size()
  updateSky()
  view.paint()
 }
 function rebuild(preserveView=false){
  view.rebuild(clock,player,preserveView)
  paint()
  if(player.route||player.atDesks)mark()
  if(getCommons()?.level===floor)paintVisitors()
 }
 weather.redraw=paint
 const observer=new ResizeObserver(paint)
 observer.observe(wrap)
 observer.observe($('map'))
 return {...view,paint,rebuild,player,watch(id,previewRoom){
  player.watch(id,previewRoom)
  if(!playing&&id===undefined&&!player.atDesks)setMotion(true)
 }}
}

// Project each room and the walkways separately. The gap outside the corner
// rooms shouldn't take up space just because a walkway extends farther forward.
function fitOffice(boxes,yaw,width,height){
 const s=Math.sin(yaw),c=Math.cos(yaw)
 let left=Infinity,right=-Infinity
 const spans=boxes.map(({min,max})=>{
  const x=(min.x+max.x)/2,z=(min.z+max.z)/2
  const rx=(max.x-min.x)/2,rz=(max.z-min.z)/2
  const across=x*c-z*s,halfWidth=rx*Math.abs(c)+rz*Math.abs(s)
  left=Math.min(left,across-halfWidth)
  right=Math.max(right,across+halfWidth)
  const depth=x*s+z*c,halfDepth=rx*Math.abs(s)+rz*Math.abs(c)
  return {near:depth+halfDepth,far:depth-halfDepth,base:min.y,roof:max.y}
 })
 const pad=Math.max(6,Math.min(16,Math.min(width,height)*.022))
 const horizontal=Math.max(1,width-2*pad)/(right-left)
 const available=Math.max(1,height-2*pad)
 // A lower viewpoint suits wide screens. On tall displays look down more
 // to spread out the rows, keeping the people and their desks in view.
 let low=.52,high=.89,top,bottom,tilt
 for(let pass=0;pass<10;pass++){
  tilt=(low+high)/2
  const up=Math.cos(tilt),back=Math.sin(tilt)
  top=-Infinity;bottom=Infinity
  for(const span of spans){
   top=Math.max(top,span.roof*up-span.far*back)
   bottom=Math.min(bottom,span.base*up-span.near*back)
  }
  if((top-bottom)*horizontal>available)high=tilt
  else low=tilt
 }
 return {tilt,x:(left+right)/2,y:(bottom+top)/2,unit:Math.min(horizontal,available/(top-bottom))}
}

function createOfficeView(glass,getCommons){
 const T=THREE,wrap=$('scene'),labels=$('labels')
 let renderer
 try{renderer=new T.WebGLRenderer({alpha:true,antialias:true})}catch(e){
  labels.className='flat'
  return {rebuild:()=>labels.innerHTML=rooms().map((d,i)=>roomTag(d,i)).join(''),light(){},animate(){},paint(){},reset(){},turn(){},zoom(){},focus(){}}
 }
 const world=new T.Scene(),cam=new T.OrthographicCamera(-1,1,1,-1,.1,160)
 const defaultYaw=.21,roomZoom=1.84
 let staffMotion,blocks=[],centers=[],a=defaultYaw,scale=1,focus=-1,w,h,unit,pixelRatio
 wrap.prepend(renderer.domElement)
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap
 const sun=new T.DirectionalLight(0xfff2dd,2.15)
 sun.position.set(6,18,9);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024)
 Object.assign(sun.shadow.camera,{left:-13,right:13,top:13,bottom:-13,near:1,far:50})
 sun.shadow.normalBias=.028
 const ambient=new T.HemisphereLight(0xfffaff,0xbcbde6,1.92)
 const texture=new T.CanvasTexture(glass)
 texture.colorSpace=T.SRGBColorSpace
 texture.minFilter=T.LinearFilter;texture.generateMipmaps=false
 const panes=new T.InstancedMesh(new T.PlaneGeometry(1.24,1.34),new T.MeshBasicMaterial({map:texture}),8)
 panes.frustumCulled=false
 world.add(sun,ambient,panes)
 const daylight=[0xfff2dd,0xfffaff,0xbcbde6,2.15,1.92],target=new T.Color()
 function light({from,to,blend}){
  panes.visible=from!=='off'
  if(panes.visible)texture.needsUpdate=true
  const a=officeSkies[from]?.light||daylight,b=officeSkies[to]?.light||daylight
  sun.color.setHex(a[0]).lerp(target.setHex(b[0]),blend)
  ambient.color.setHex(a[1]).lerp(target.setHex(b[1]),blend)
  ambient.groundColor.setHex(a[2]).lerp(target.setHex(b[2]),blend)
  sun.intensity=a[3]+(b[3]-a[3])*blend
  ambient.intensity=a[4]+(b[4]-a[4])*blend
  const dusk=from==='sunset',dawn=from==='dawn'
  sun.position.set(6+(dawn?-13:dusk?5:0)*(1-blend),18-(dusk||dawn?7:0)*(1-blend),9)
 }
 const dark='#2c304c',white='#fffefa',wood='#dfa870',black='#191932'
 const geo=[new T.BoxGeometry(),new T.SphereGeometry(.5,16,10),new T.CylinderGeometry(.5,.46,1,14)]
 const material=new T.MeshStandardMaterial({roughness:.87})
 let b,ox,oz,c
 const obj=new T.Object3D()
 // Measure once at build time so walking, blinking and chair movement never
 // change the framing. All three primitive shapes fit inside this unit cube.
 const cube=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5))
 const partBounds=new T.Box3(),roomBounds=[]
 let floorBounds=[]
 let bounds
 function box(x,y,z,l,m,n,col,g=0,rz=0,ry=0,rx=0){
  obj.position.set(x+ox,y,z+oz);obj.rotation.set(rx,ry,rz);obj.scale.set(l,m,n);obj.updateMatrix()
  partBounds.copy(cube).applyMatrix4(obj.matrix)
  bounds[partBounds.max.y>1?1:0].union(partBounds)
  b[g].push([obj.matrix.clone(),new T.Color(col)])
 }
 function plant(x,z,s=1){
  box(x,s*.29,z,.68*s,.55*s,.68*s,white,2)
  box(x,s*.58,z,.59*s,.04,.59*s,'#774430',2)
  for(let j=-2;j<3;j++)box(x+j*s*.14,s*(1.13-Math.abs(j)*.13),z+.13*(j%2),s*.34,s*1.3,s*.36,j%2?'#2e966c':'#7abd56',1,-j*.4)
 }
 function shirt(id){
  const r=officeLayout.home(id),tint=palette[r%12]
  if(officeLayout.meeting(r))return [dark,'#444890',tint][id%3]
  if(r===8||r===9)return ['#176eb1','#ed7247',tint][id%3]
  return ['#4750bd',tint,r===2?'#fe8e57':tint][id%3]
 }
 function person(id){
  const {x,z}=officeLayout.seat(id)
  staffMotion.add(x,z,id,shirt(id),id===0,ox,oz)
 }
 function desk(id,consoleOnly=false){
  const seat=officeLayout.seat(id),{x}=seat,z=seat.compact?seat.z-.98:-.6
  if(seat.compact){
   box(x,1,z,1.87,.12,.92,white)
   for(const d of [-1,1])box(x+d*.82,.53,z,.09,1,.81,dark)
   box(x,1.25,z-.12,.13,.4,.1,dark)
   box(x,1.57,z-.15,1.29,.74,.1,black)
   box(x,1.57,z-.09,1.16,.61,.025,'#384263')
   box(x+.32,1.59,z-.059,.37,.42,.018,c)
   for(let j=0;j<3;j++)box(x-.21,1.45+j*.13,z-.06,j===1?.5:.36,.04,.015,j?'#8ee6fa':white)
   box(x,1.09,z+.24,.79,.05,.26,dark)
   box(x+.68,1.22,z+.18,.2,.3,.2,c,2)
   person(id)
   return
  }
  box(x,1,z,2.21,.14,1.36,white)
  for(const d of [-1,1])box(x+d*.97,.53,z,.1,1,1.18,dark)
  if(!consoleOnly){
   box(x,1.31,z-.28,.15,.47,.12,dark);box(x,1.69,z-.28,1.47,.87,.1,black)
   box(x,1.69,z-.22,1.32,.72,.04,'#3a446c')
   for(let j=0;j<4;j++)box(x-.25,1.47+j*.14,z-.19,j%2?.59:.45,.05,.014,j%2?'#8aeeff':white)
   box(x+.37,1.7,z-.18,.37,.48,.025,c)
  }
  box(x,1.09,z+.41,.81,.06,.29,dark);box(x+.87,1.23,z+.13,.26,.33,.26,c,2)
  person(id)
 }
 function furniture(i){
  if(officeLayout.meeting(i)){
   box(0,1,-.42,4.48,.19,1.94,wood);box(0,.5,-.42,3.1,1,1.11,dark)
   for(let j of [-1,1]){
    person(i*3+(j<0?1:2))
    box(j*1.26,1.12,.04,.97,.06,.53,dark);box(j*1.26,1.45,-.31,1,.64,.06,dark)
    box(j*1.26,1.45,-.27,.88,.54,.04,'#9ee6ff')
    box(j*1.26,1.12,-.93,.76,.04,.5,white,0,0,.18)
   }
   person(i*3)
   box(0,1.12,-.97,1.02,.05,.47,dark);box(0,1.42,-.68,1.03,.62,.06,dark)
   box(0,1.42,-.72,.93,.52,.04,'#9ee6ff')
   box(0,1.32,.07,.38,.43,.38,white,2);box(0,1.66,.07,.6,.58,.6,'#48a677',1)
   return
  }
  const ids=officeLayout.members(i)
  const kind=officeLayout.plan?.zones[i].department.id
  const studio=kind?kind===14:i===8||i===9,printer=kind?kind===16:i===2
  if(!ids.length){box(0,1,-.42,4.48,.19,1.94,wood);box(0,.5,-.42,3.1,1,1.11,dark);return}
  ids.forEach((id,index)=>desk(id,index===1&&(studio||printer)))
  if(ids.length>3){
   // Distinguish the printer and video suites without sacrificing a workstation.
   if(kind===16){
    box(3.4,.56,2.62,1,.95,.86,wood)
    for(const d of [-1,1])box(3.4+d*.44,1.61,2.62,.08,1.22,.12,dark)
    box(3.4,2.21,2.62,1,.1,.14,dark);box(3.4,1.99,2.62,.22,.4,.22,'#ef803d')
    box(3.4,1.34,2.62,.56,.62,.56,'#40d7bb',2)
   }
   if(kind===9){
    box(3.33,1.2,2.61,.08,2.25,.08,dark)
    box(3.33,2.45,2.61,.94,.61,.55,black);box(3.33,2.45,2.93,.44,.27,.44,'#90bcef',2,0,0,1.57)
   }
   return
  }
  if(studio){
   for(let j of [-1,1])box(j*.24,1.52,-.93,.095,.91,.11,black,0,j*.36)
   box(0,2.08,-.93,.91,.65,.62,dark);box(0,2.1,-1.4,.54,.66,.54,black,2,0,0,1.57)
   box(0,2.1,-.59,.46,.38,.06,'#addefd')
   box(-1.52,1.45,-2.07,.085,2.73,.085,dark)
   box(-1.52,2.69,-2.07,1.22,1.2,.18,black,0,0,.35)
   box(-1.52,2.69,-1.97,1.11,1.08,.08,'#fff8d9',0,0,.35)
  }else if(printer){
   box(0,1.14,-.92,2.15,.15,1.16,dark)
   for(let d of [-1,1])box(d*.93,2.11,-.92,.12,1.93,.19,dark)
   box(0,3.05,-.92,1.99,.14,.24,dark);box(0,2.54,-.92,1.9,.08,.1,dark)
   box(0,2.5,-.92,.46,.43,.47,'#ff6834');box(0,2.22,-.92,.14,.29,.14,dark)
   for(let j=0;j<8;j++)box(0,1.25+j*.09,-.92,.72-.037*j,.097,.72-.037*j,'#44d9c4',2)
   box(1.39,2.58,-.96,.82,.37,.82,'#ef803d',2,0,0,1.57)
  }
 }
 function gallery(count){
  ox=oz=0
  bounds=[new T.Box3()]
  // Double lines on the tile mark the routes to the four doorways.
  const {liftZ,walkway,rowSpacing}=officeLayout
  for(let row=0;row*2<count;row++){
   const z=liftZ+row*rowSpacing,both=count>row*2+1
   const last=both?7:1,x=(last-7)*.77/2,length=11.68+2*x
   box(x,-.16,z,length,.41,1.56,'#9ba6c8')
   for(let j=-7;j<=last;j++)box(j*.77,.057,z,.755,.046,1.46,'#ebecfc')
   for(const edge of [-1,1])box(x,.084,z+edge*.635,length-.18,.014,.055,'#a29adb')
   for(const side of both?[-1,1]:[-1])box(side*5,.075,z-.8,2.13,.018,.26,'#fff6de')
  }
  if(count>2){
   const span=rowSpacing-1.54
   box(0,-.16,walkway,1.54,.41,span,'#9ba6c8')
   for(let j=-4;j<=4;j++)box(0,.057,walkway+span*j/9,1.46,.046,span/9-.02,'#ebecfc')
   for(const edge of [-1,1])box(edge*.635,.084,walkway,.055,.014,span,'#a29adb')
  }
  box(0,.081,liftZ,1.57,.095,1.57,'#5e48b4',2)
  box(0,.132,liftZ,1.35,.026,1.35,'#9c91ff',2)
  for(const j of [-1,1])for(const d of [-1,1])box(j*.16,.151,liftZ+d*.22,.38,.02,.086,white,0,0,j*d*.46)
  floorBounds.push(...bounds)
 }
 function art(x,z,id){
  box(x,1.49,z,3.17,1.58,.15,dark)
  box(x,1.49,z+.09,3,1.43,.06,id===2?'#242344':white)
  if(id===8){
   for(let j=0;j<15;j++)box(x+(j-7)*.174,1.48,z+.15,.1,.11+.81*Math.abs(Math.cos(j*4.8)),.05,j%3?c:'#50e8df')
  }else if(id===1||id===3){
   for(let j=0;j<8;j++)box(x+(j%4-1.5)*.67,1.16+Math.floor(j/4)*.65,z+.15,.51,.51,.034,['#ffc457','#e693b9','#9b90f4','#91dacf','#ffac74'][j%5],0,(j%3-1)*.09)
  }else{
   for(let j=0;j<7;j++){let h=.28+((j*7+id)%5)*.16;box(x-1.16+j*.38,.95+h/2,z+.15,.255,h,.05,j%2?c:'#92caff')}
  }
 }
 let commons,onBreakFloor,visitorKey,kittens
 const pot=(color,x,y,z,w,h,d,g,rz,rx)=>box(x,y,z,w,h,d,color,g,rz,0,rx)
 function updateStaff(clock,building=false){
  const breaks=commons?.sample(clock,player.route,player.atDesks)
  if(onBreakFloor){
   const key=commons.visitors.map(v=>v.room+':'+v.id).join(',')
   if(building||visitorKey!==key){
    visitorKey=key
    if(!building){
     staffMotion.dispose()
     staffMotion=createStaffMotion(T,world,geo,material)
    }
    for(const {id,room} of commons.visitors)staffMotion.add(0,0,id,shirt(id),true,0,0,true,room===0)
    staffMotion.build()
   }
  }else if(building)staffMotion.build()
  staffMotion.update(clock,player.route,floor,player.atDesks,breaks,kittens.cats)
 }
 function rebuild(clock,controller,preserveView){
  commons=getCommons()
  onBreakFloor=commons?.level===floor
  player=controller;aim=null
  panes.count=0
  for(let m of blocks){world.remove(m);m.dispose()}
  staffMotion?.dispose()
  staffMotion=createStaffMotion(T,world,geo,material)
  blocks=[];centers=[];roomBounds.length=0;floorBounds=[]
  const visibleRooms=rooms()
  kittens?.dispose()
  const paths=visibleRooms.slice(0,onBreakFloor?2:4).map((_,k)=>{
   const [x,z]=officeLayout.center(k)
   return {x,z:z+(onBreakFloor?(k===0?1.58:2.32):2.19),y:onBreakFloor?.155:.095,
    span:onBreakFloor?1.85:2.06,kind:(floor+k)%4,scale:1.05}
  })
  kittens=officeCats(T,world,paths)
  kittens.update(clock)
  visibleRooms.forEach((d,k)=>{
   const i=floor*4+k
   b=[[],[],[]];c=onBreakFloor?d[2]:palette[i%12];[ox,oz]=officeLayout.center(k)
   // Low aprons and high furnishings have different silhouettes when turned.
   // Include the full walking area even while everyone is seated.
   bounds=[new T.Box3(),new T.Box3(),new T.Box3(
    new T.Vector3(ox-3.65,0,oz-2.6),new T.Vector3(ox+3.65,2.96,oz+3))]
   roomBounds.push(bounds)
   floorBounds.push(...bounds)
   centers.push(new T.Vector3(ox,.8,oz))
   box(0,-.31,0,8.75,.53,7.25,'#83869e')
   box(0,-.07,0,8.74,.13,7.24,'#bfc5d6')
   for(let j=0;j<14;j++)box(0,.02,-2.86+j*.44,7.96,.08,.433,j%2?'#f4d9b9':'#e9cdad')
   box(0,1.41,-3.05,8.11,2.84,.19,'#fffcfa')
   box(0,2.87,-3.05,8.14,.11,.24,c)
   box(-3.97,1.38,-1.56,.17,2.84,3.1,'#e9e7fa')
   box(-3.97,2.87,-1.56,.18,.1,3.14,c)
   for(let j=0;j<2;j++){
    box(-3.87,1.73,-2.27+1.4*j,.08,1.47,1.36,dark)
    box(-3.82,1.73,-2.27+1.4*j,.07,1.34,1.24,'#8eccfb')
    const windowMatrix=new T.Matrix4().makeRotationY(Math.PI/2)
    windowMatrix.setPosition(ox-3.78,1.73,oz-2.27+1.4*j)
    panes.setMatrixAt(panes.count++,windowMatrix)
    box(-3.77,1.73,-2.27+1.4*j,.06,.06,1.25,white)
   }
   for(let j of [-1,1]){
    box(j*2.6,.34,3.13,2.88,.74,.18,white);box(j*2.6,.72,3.13,2.88,.1,.2,c)
    box(j*3.97,.42,1.52,.18,.85,3.1,white);box(j*3.97,.85,1.52,.2,.08,3.1,c)
   }
   if(onBreakFloor){
    furnishCommons(k,box,plant)
    if(k===0)deskPlant(pot,-2.94,1.157,-2.26,.81,2)
    if(k===1)deskPlant(pot,3.13,2.49,-2.39,.64,0)
    if(k>=2)deskPlant(pot,3.36,.1,-2.02,.93,1)
   }
   else{
    art(0,-2.91,i)
    const dense=officeLayout.members(i).length>3
    if(!dense)plant(-3.35,-2.56,.7)
    if(!dense||![9,16].includes(officeLayout.plan.zones[i].department.id))plant(3.4,2.53,.71)
    box(0,.078,.33,5.93,.03,4.13,['#c3b9ed','#ffca99','#91d4df','#f8bbd1'][k])
    if(!dense)box(3,.65,-2.49,1.6,1.22,.69,wood)
    if(!dense)for(let j=0;j<6;j++)box(2.2+j*.233,1.62,-2.38,.19,.65+.08*(j%2),.53,palette[(i+j)%12])
    furniture(i)
    // Vary the pots across rooms, leaving the desks and doorways clear.
    box(-3.49,1.02,-1.97,.63,.09,1.86,wood)
    deskPlant(pot,-3.47,1.08,-2.41,.68,i)
    deskPlant(pot,-3.47,1.08,-1.49,.5,i+1)
    if(!dense)deskPlant(pot,3.57,1.28,-2.49,.49,i+2)
   }
   if(k===0)gallery(visibleRooms.length)
   b.forEach((items,n)=>{
    const m=new T.InstancedMesh(geo[n],material,items.length)
    items.forEach(([matrix,color],j)=>{m.setMatrixAt(j,matrix);m.setColorAt(j,color)})
    m.castShadow=m.receiveShadow=true;m.userData.room=k
    world.add(m);blocks.push(m)
   })
  })
  panes.instanceMatrix.needsUpdate=true
  if(!onBreakFloor)for(const id of player.route?.poses.keys()||[]){
   if(id===0&&floor!==0||floor===0&&officeLayout.home(id)>=4&&player.route.job.tasks.some(t=>+t.id===id)){
    staffMotion.add(0,0,id,id===0?dark:shirt(id),true,0,0,true)
   }
  }
  updateStaff(clock,true)
  labels.innerHTML=rooms().map(roomTag).join('')
  if(!preserveView){focus=-1;scale=1;a=defaultYaw}
 }
 const marker=$('traveler'),pin=new T.Vector3(),targetPoint=new T.Vector3()
 const ring=new T.Mesh(new T.RingGeometry(.63,.735,36),new T.MeshBasicMaterial({color:'#7653fc',side:T.DoubleSide}))
 ring.rotation.x=-Math.PI/2
 const documentProp=new T.Group(),cover=new T.MeshStandardMaterial({color:'#fabe49'})
 const folder=new T.Mesh(geo[0],cover)
 folder.scale.set(.6,.72,.083)
 documentProp.add(folder)
 for(let j=0;j<3;j++){
  const line=new T.Mesh(geo[0],new T.MeshBasicMaterial({color:'#ffffff'}))
  line.scale.set(j===2?.24:.41,.053,.09);line.position.set(j===2?-.085:0,.16-j*.13,0)
  documentProp.add(line)
 }
 world.add(ring,documentProp)
 ring.visible=documentProp.visible=false
 let player,aim,lastClock=0
 function decorate(){
  const journey=player?.route,s=journey?.stage,p=journey?.poses.get(s?.id)
  const visible=p?.level===floor&&(p.lift||0)<.7
  marker.hidden=!visible
  ring.visible=!!visible
  documentProp.visible=!!(visible&&s.prop)
  if(!visible)return
  const exchange=s.kind==='report'||s.kind==='give',report=s.prop==='report'
  const lead=journey.poses.get(0)
  ring.position.set(p.x,.16,p.z)
  ring.material.color.setHex(marker.dataset.phase==='report'?0x10c69e:0x7852f7)
  const mid=exchange?.5:0
  pin.set(p.x+(lead.x-p.x)*mid,3.06+p.rise*.15,p.z+(lead.z-p.z)*mid).project(cam)
  marker.hidden=Math.abs(pin.x)>1||Math.abs(pin.y)>1
  const px=Math.max(36,Math.min(w-36,(1+pin.x)*w/2))
  marker.style.transform='translate('+px+'px,'+Math.max(28,(1-pin.y)*h/2)+'px) translate(-50%,-100%)'
  if(!documentProp.visible)return
  cover.color.setHex(report?0x079674:0xffac36)
  if(exchange){
   const transfer=report?1-s.transfer:s.transfer
   documentProp.position.set(lead.x+(p.x-lead.x)*(.25+transfer*.5),1.61+.21*Math.sin(transfer*Math.PI),(lead.z+p.z)/2+.31)
   documentProp.rotation.set(-.24,a,(transfer-.5)*.45)
  }else{
   documentProp.position.set(p.x+.48*Math.cos(p.yaw)+.34*Math.sin(p.yaw),1.33-.19*(1-p.rise),p.z-.48*Math.sin(p.yaw)+.34*Math.cos(p.yaw))
   documentProp.rotation.set(-.25,p.yaw,.16)
  }
 }
 function animate(clock){
  const dt=Math.min(.09,clock-lastClock)
  lastClock=clock
  if(!player.atDesks){
   updateStaff(clock)
   kittens.update(clock)
   if(player.following)frameCamera(dt)
   decorate()
  }
  renderer.render(world,cam)
 }
 function frameCamera(dt=0){
  let dest=origin,tilt=Math.atan2(27,32),x=0,y=0
  if(player?.following){
   const journey=player.route,s=journey.stage,p=journey.poses.get(s.id)
   const lead=journey.poses.get(0)
   const near=s.kind==='give'||s.kind==='report'
   targetPoint.set(near?(p.x+lead.x)/2:p.x,1.14,near?(p.z+lead.z)/2:p.z-.35)
   if(onBreakFloor&&s.meeting){
    // Hold a single shot of the whole table instead of jumping between speakers.
    const center=centers[s.meeting.room]
    const walking=s.kind==='assemble'||s.kind==='disperse'
    const nearRoom=Math.max(0,Math.min(1,(6-Math.hypot(center.x-p.x,center.z-p.z))/3))
    const blend=walking?nearRoom:1
    targetPoint.x+=(center.x-targetPoint.x)*blend
    targetPoint.z+=(center.z-.14-targetPoint.z)*blend
   }
   if(!aim)aim=targetPoint.clone()
   else aim.lerp(targetPoint,1-Math.exp(-dt*4.5))
   dest=aim
   unit=Math.min(w/11.6,h/8.9)*scale
   y=4/unit
  }else{
   aim=null
   const single=roomBounds[focus]
   const fit=fitOffice(single||floorBounds,a,w,h)
   unit=fit.unit*scale/(single?roomZoom:1)
   tilt=fit.tilt;x=fit.x;y=fit.y
  }
  Object.assign(cam,{left:x-w/2/unit,right:x+w/2/unit,top:y+h/2/unit,bottom:y-h/2/unit})
  cam.position.set(32*Math.sin(a),32*Math.tan(tilt),32*Math.cos(a)).add(dest)
  cam.lookAt(dest);cam.updateProjectionMatrix();cam.updateMatrixWorld()
 }
 const origin=new T.Vector3()
 function paint(){
  w=wrap.clientWidth;h=wrap.clientHeight
  if(!w||!h)return
  const ratio=Math.min(w*h<=400000?2:1.6,devicePixelRatio)
  if(ratio!==pixelRatio){pixelRatio=ratio;renderer.setPixelRatio(ratio)}
  if(renderer.domElement.clientWidth!==w||renderer.domElement.clientHeight!==h)renderer.setSize(w,h)
  frameCamera()
  labels.hidden=player?.following||false
  decorate()
  ;[...labels.children].forEach((el,k)=>{
    let v=centers[k].clone().add(new T.Vector3(0,onBreakFloor?3.25:2.6,onBreakFloor?-2.72:-1.85)).project(cam)
    el.hidden=focus!==-1&&k!==focus
    el.style.left=Math.max(el.offsetWidth/2,Math.min(w-el.offsetWidth/2,w*(1+v.x)/2))+'px'
    el.style.top=Math.max(el.offsetHeight*.85+4,h*(1-v.y)/2)+'px'
  })
  renderer.render(world,cam)
 }
 function reset(){aim=null;focus=-1;scale=1;a=defaultYaw;paint()}
 function turn(){a+=Math.PI/2;paint()}
 function zoom(f){scale=Math.max(.7,Math.min(3,scale*f));if(scale<=1)focus=-1;paint()}
 const cv=renderer.domElement
 cv.onpointerdown=e=>{
  let start=e.clientX,angle=a
  cv.setPointerCapture(e.pointerId)
  cv.onpointermove=v=>{a=angle+(v.clientX-start)*.009;paint()}
  cv.onpointerup=v=>{
   cv.onpointermove=null
   if(Math.abs(v.clientX-start)>5)return
   const ray=new T.Raycaster()
   ray.setFromCamera({x:v.offsetX/w*2-1,y:1-v.offsetY/h*2},cam)
   const hit=ray.intersectObjects([...blocks,...staffMotion.meshes,...kittens.meshes],false)[0]
   if(!hit)return
   const meta=hit.object.userData
   if(meta.cats){
    const name=kittens.pet(hit)
    renderer.render(world,cam)
    toast(name+' thích được vuốt ve!')
    return
   }
   const employee=meta.staff?.[hit.instanceId]
   if(onBreakFloor){
    const k=employee===undefined?meta.room:commons.visitors.find(v=>v.id===employee)?.room
    if(k!==undefined)selectAmenity(k)
   }else if(employee!==undefined&&!meta.chairs[hit.instanceId]&&focus===officeLayout.home(employee)%4&&!$('home').classList.contains('wide')){
    choosePerson(employee)
   }else{
    selectRoom(employee===undefined?floor*4+meta.room:officeLayout.home(employee))
   }
  }
  cv.onpointercancel=()=>cv.onpointermove=null
 }
 return {paint,rebuild,light,animate,reset,turn,zoom,focus(k){focus=k;scale=roomZoom;paint()}}
}
