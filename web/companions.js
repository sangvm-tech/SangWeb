// Both offices share the same miniature plants and articulated kittens.
// All cats in a view are rendered in three instanced batches.
function deskPlant(part,x,y,z,s,kind=0) {
 const pot=['#fff4dd','#df8161','#a5d5e1'][kind%3]
 const greens=[['#1e8261','#69c86f','#b8dc62'],['#28755d','#52c393','#86dfb6'],['#206653','#83bf59','#b7d675']][kind%3]
 const place=(color,dx,dy,dz,w,h,d,type=2,rz=0,rx=0)=>part(color,x+dx*s,y+dy*s,z+dz*s,w*s,h*s,d*s,type,rz,rx)
 place(pot,0,.17,0,.46,.34,.46)
 place(pot,0,.33,0,.53,.095,.53)
 place('#664134',0,.385,0,.43,.04,.43)
 for(let i=0;i<8;i++){
  const a=i*2.4, outer=i<5, h=outer?.45:.65, r=outer?.2:.09, tilt=outer?.93:.32
  place(greens[i%3],Math.cos(a)*r,.48+(outer?.05:.16),Math.sin(a)*r,.17,h,.19,1,-Math.cos(a)*tilt,Math.sin(a)*tilt)
 }
}
function officeCats(T,scene,paths) {
 const coats=[
  ['Bơ',0xffa340,0xc65b23,0xfff2d5,0x18a090],
  ['Mây',0xfdf7ed,0xb4c2cf,0xffffff,0xf07989],
  ['Mun',0x42405c,0x282437,0xfdf2e1,0xf0af42],
  ['Mướp',0xa8a4a1,0x534b4f,0xfff6ed,0x7759e9]
 ]
 const groups=[[],[],[]],geos=[new T.SphereGeometry(.5,12,8),new T.ConeGeometry(.5,1,4),new T.BoxGeometry()]
 const material=new T.MeshStandardMaterial({roughness:.84})
 const pi=Math.PI, clamp=x=>Math.min(1,Math.max(0,x)),smooth=x=>clamp(x)**2*(3-2*clamp(x))
 function joint(parent,x=0,y=0,z=0){
  const node=new T.Object3D()
  if(parent)parent.add(node)
  node.position.set(x,y,z)
  return node
 }
 const cats=paths.map(({x,z,y=.1,span,scale=1,kind},index)=>{
  const [name,fur,mark,cream,collar]=coats[kind%4], root=joint(null), body=joint(root)
  function shape(parent,color,x,y,z,w,h,d,type=0){
   const node=joint(parent,x,y,z)
   node.scale.set(w,h,d)
   groups[type].push({node,index,color})
   return node
  }
  root.scale.setScalar(scale)
  const pitch=joint(body),head=joint(pitch,0,.685,.355)
  shape(pitch,fur,0,.43,-.035,.62,.61,1.04)
  shape(pitch,cream,0,.41,.28,.48,.54,.51)
  shape(pitch,collar,0,.575,.279,.596,.135,.615)
  shape(pitch,0xffce52,0,.476,.58,.133,.14,.138)
  for(let i=0;i<3;i++)shape(pitch,mark,0,.716-i*.016,-.14*i,.33,.075,.077)
  shape(head,fur,0,.08,0,.9,.774,.761)
  const eyes=[],ears=[]
  for(const side of [-1,1]){
   const ear=joint(head,.275*side,.401,.006)
   shape(ear,fur,0,.05,0,.4,.435,.3,1).rotation.y=pi/4
   shape(ear,0xff9c9c,0,.04,.065,.264,.285,.23,1).rotation.y=pi/4
   ears.push(ear)
   const eye=joint(head,.182*side,.105,.335)
   shape(eye,0x211b2b,0,0,0,.091,.135,.065)
   shape(eye,0xfffbff,-.01,.025,.03,.031,.037,.017)
   eyes.push(eye)
   shape(head,cream,.088*side,-.023,.343,.245,.18,.12)
   shape(head,0xff979c,.274*side,-.005,.285,.101,.053,.032)
   for(const n of [-1,1])shape(head,0x544354,.34*side,-.045+n*.047,.312,.225,.014,.015,2).rotation.z=side*n*.19
   shape(head,mark,.112*side,.375,.189,.064,.19,.093).rotation.x=-.55
  }
  shape(head,0xe96c78,0,.02,.406,.093,.062,.045)
  const legs=[]
  for(const s of [-1,1])for(const end of [-1,1]){
   const hip=joint(body,s*.164,.368,end*.277-.025)
   shape(hip,fur,0,-.112,0,.198,.361,.201)
   const paw=shape(hip,cream,0,-.295,.04,.213,.147,.241)
   legs.push({hip,paw,offset:(s===1?pi:0)+(end===1?.56*pi:0)})
  }
  const tail=[]
  let base=joint(pitch,0,.486,-.423)
  for(let j=0;j<7;j++){
   const segment=joint(base)
   shape(segment,j===6?cream:j%3===2?mark:fur,0,.071,0,.153,.229,.156)
   base=joint(segment,0,.124,0)
   tail.push(segment)
  }
  const heart=joint(root)
  for(const s of [-1,1])shape(heart,0xff3873,s*.088,.071,0,.24,.239,.12)
  shape(heart,0xff3873,0,.013,0,.265,.265,.068,2).rotation.z=pi/4
  const offset=kind*3.23+1.05
  let petAt=-100,walkTime=offset,last=0
  function update(t){
   const age=t-petAt, happy=age>=0&&age<2.2, dt=t-last
   if(!happy)walkTime+=Math.max(0,dt)
   last=t
   const duration=span*1.68+1.3,section=duration+3.7
   const part=walkTime%section,dir=Math.floor(walkTime/section)%2===0?1:-1
   const u=clamp(part/duration), travel=smooth(u), stride=dir*span*(2*travel-1)
   const gait=happy?0:Math.sin(pi*u), step=travel*span*2*pi/.41
   const look=happy?1:smooth((part-duration+.5)/1.34)*(1-smooth((part-section+1.1)/1.1))
   root.position.set(x+stride,y,z+Math.sin(u*2*pi)*.095)
   const turn=part>duration+1.85?-dir:dir
   root.rotation.y=turn*1.47*(1-look)+.16*look
   body.position.y=.023*gait*Math.abs(Math.sin(step))
   pitch.rotation.x=-.08*look
   pitch.position.y=-.075*look+.012*Math.sin(t*3+offset)
   head.rotation.set(.033*Math.sin(step*2)*gait-(happy?.26:.07)*look,
    -dir*.28*gait+.15*Math.cos(t*1.58+offset),.14*look*Math.sin(t*(happy?8:2)))
   for(const eye of eyes)eye.scale.y=happy||((t+offset)%4.28)<.14?.1:1
   ears.forEach((ear,i)=>ear.rotation.z=(i?1:-1)*(-.217+.14*Math.sin(t*9+i)*look))
   for(const leg of legs){
    const phase=step+leg.offset
    leg.hip.rotation.x=Math.sin(phase)*gait*.56
    leg.hip.position.y=.368+Math.max(0,Math.cos(phase))*gait*.052
    leg.paw.rotation.x=-leg.hip.rotation.x
   }
   tail.forEach((j,i)=>{
    j.rotation.x=i===0?-1.26:.265+.095*Math.sin(t*3-i*.64)
    j.rotation.z=Math.sin(t*(happy?6:2.7)-i*.37+offset)*.173
   })
   heart.position.y=1.53+age*.35
   heart.rotation.y=-root.rotation.y+.2
   heart.scale.setScalar(happy?1.26*Math.sin(.54+(pi-.54)*age/2.2):.00001)
   if(!happy)heart.position.y=.5
   root.updateMatrixWorld(true)
  }
  return {name,root,update,pet(t){petAt=t}}
 })
 const meshes=groups.map((group,i)=>{
  const m=new T.InstancedMesh(geos[i],material,group.length)
  m.instanceMatrix.setUsage(T.DynamicDrawUsage)
  group.forEach(({color},k)=>m.setColorAt(k,new T.Color(color)))
  m.castShadow=true
  m.frustumCulled=false
  m.userData.cats=group.map(p=>p.index)
  scene.add(m)
  return m
 })
 let clock=0
 function update(t){
  clock=t
  for(const cat of cats)cat.update(t)
  meshes.forEach((m,i)=>{
   groups[i].forEach(({node},k)=>m.setMatrixAt(k,node.matrixWorld))
   m.instanceMatrix.needsUpdate=true
   m.boundingSphere=null
  })
 }
 update(0)
 return {meshes,cats,update,
  pet(hit){
   const cat=cats[hit.object.userData.cats[hit.instanceId]]
   cat.pet(clock)
   update(clock)
   return cat.name
  },
  dispose(){
   for(const m of meshes){scene.remove(m);m.dispose()}
   geos.forEach(g=>g.dispose())
   material.dispose()
  }}
}
