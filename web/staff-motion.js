// Outside a handoff, each seat has its own walking lane. Use the same chairs
// and desk locations for idle motion, assigned work and reports.
function staffRoute(id,x,z,standing){
 const base=officeLayout.seat(id),pi=Math.PI
 if(base.compact){
  const side=base.side,reach=base.back?.47:.89
  return {side,offset:(id*8.33+1.8)%30,points:[
    [x,z,0,.35],[x,z+reach,side*.65,1.25],[x-side*.31,z+reach,pi,.43],[x,z,pi,.53]
  ]}
 }
 if(standing)return {side:0,offset:1.5,points:[
  [-1.88,z,.53,1.7],[1.39,z,-.4,2.35],[0,z,.07,1.45]
 ]}
 const side=base.side,end=x===0?.08:x*.66
 const points=base.yaw===0
  ?[[x,z,pi/2,.35],[1.72,z,-.17,2.08],[x,z,0,.62]]
  :[[x,z,0,.41],[x,1.64,-side*.46,.37],[end,2.35,-side*.84,1.85],
    [x,1.64,pi,.46],[x,z,pi,.54]]
 return {side,offset:(Math.floor(id/3)*7.73+id%3*9.8+3.6)%30,points}
}

// Precompute the turns and a whole number of strides per straight segment.
function staffTrack(id,x,z,standing){
 const route=staffRoute(id,x,z,standing),p=route.points
 let duration=0
 const steps=p.map(([px,pz,look,wait],i)=>{
  const [tx,tz]=p[(i+1)%p.length]
  const length=Math.hypot(tx-px,tz-pz)
  const move=length>0?length/(1.36+.055*(id%4))+.18:0
  const step={px,pz,tx,tz,look,wait,move,start:duration,heading:Math.atan2(tx-px,tz-pz),length,count:Math.max(1,Math.round(length/.62))}
  duration+=wait+move
  return step
 })
 const smooth=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)}
 const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*smooth(t)
 const pose={},seatYaw=officeLayout.seat(id).yaw
 function sample(time){
  const t=(time+route.offset)%(standing?duration:30)
  const u=t-.98,side=route.side
  let rise=1,walk=0,phase=0,stride=0,yaw=seatYaw,px=x,pz=z,talk=0
  if(!standing&&(u<0||u>=duration)){
   const progress=u<0?u+.98:duration+.98-u
   rise=smooth(progress/.83)
   if(u<0)yaw=turn(seatYaw,steps[0].heading,(progress-.36)/.62)
  }else{
   const clock=standing?t:u
   let i=steps.length-1
   while(i>0&&clock<steps[i].start)i--
   const s=steps[i],prev=steps[(i+steps.length-1)%steps.length],local=clock-s.start
   if(local<s.wait||!s.move){
    const from=!standing&&i===0?s.heading:prev.heading
    const to=s.move?s.heading:seatYaw
    const ease=Math.min(.46,s.wait*.5)
    yaw=turn(turn(from,s.look,local/ease),to,1-(s.wait-local)/ease)
    talk=s.wait>1?smooth(local/.45)*smooth((s.wait-local)/.45):0
    px=s.px;pz=s.pz
   }else{
    const dt=local-s.wait,ramp=.18
    const edge=Math.min(dt,s.move-dt)
    const dist=edge<ramp?edge*edge/(2*ramp):edge-ramp/2
    const f=dt<s.move/2?dist/(s.move-ramp):1-dist/(s.move-ramp)
    px=s.px+(s.tx-s.px)*f;pz=s.pz+(s.tz-s.pz)*f
    yaw=s.heading;walk=smooth(edge/ramp)
    phase=f*s.count*Math.PI;stride=s.length/s.count
   }
  }
  Object.assign(pose,{x:px,z:pz,yaw,rise,walk,phase,stride,talk,side})
  return pose
 }
 return sample
}

// Each person has a small hierarchy of joints. Only the instance transforms
// change from frame to frame, regardless of the number of body parts.
function createStaffMotion(T,world,geo,material){
 const actors=[],batches=geo.map(()=>[]),meshes=[]
 const navy='#2c304c',white='#fffefa',skin='#ffca98',ink='#251d35'
 const hairColors=['#28223b','#b46235','#483037','#d5863c','#332138','#553e4d']
 function add(x,z,id,col,standing,ox,oz,visitor=false,coffee=false){
  function joint(parent,x=0,y=0,z=0){
   const node=new T.Object3D()
   node.position.set(x,y,z)
   if(parent)parent.add(node)
   return node
  }
  function part(parent,type,col,x,y,z,w,h,d){
   const node=joint(parent,x,y,z)
   node.scale.set(w,h,d)
   node.updateMatrix();node.matrixAutoUpdate=false
   batches[type].push({node,id,col,isChair:parent===chair})
   return node
  }
  const anchor=joint(null,ox,.094,oz),body=joint(anchor),chest=joint(body),head=joint(chest,0,1.02,0)
  const track=staffTrack(id,x,z,standing),seat=officeLayout.seat(id),hair=hairColors[id%6]
  let chair
  if(!standing){
   chair=joint(anchor,x,0,z)
   part(chair,2,navy,0,.31,0,.15,.56,.15)
   part(chair,0,navy,0,.58,0,.82,.16,.77)
   part(chair,0,col,0,.94,.39,.84,.84,.14)
   part(chair,0,navy,0,.09,0,.85,.12,.15)
   part(chair,0,navy,0,.09,0,.13,.12,.8)
  }
  part(chest,2,col,0,.29,0,.76,.81,.6)
  part(chest,0,white,.085,.39,.273,.23,.14,.055)
  part(chest,0,'#76e5da',.085,.43,.305,.2,.04,.02)
  part(head,1,skin,0,0,0,1.03,1,.99)
  part(head,1,hair,0,.24,-.095,1.1,.86,1.09)
  if(id%3===1)part(head,1,hair,0,.55,-.24,.56,.53,.57)
  part(head,1,'#a55546',0,-.149,.467,.123,.04,.04)
  const limbs=[]
  for(const d of [-1,1]){
   const eye=part(head,1,ink,d*.188,-.02,.458,.078,.114,.061)
   part(head,1,'#ff9278',d*.282,-.107,.409,.127,.062,.044)
   part(head,1,skin,d*.489,-.025,-.012,.131,.203,.15)
   const thigh=joint(body,d*.184),calf=joint(thigh,0,-.47,0),ankle=joint(calf,0,-.47,0)
   part(thigh,0,navy,0,-.23,0,.245,.51,.267)
   part(calf,0,navy,0,-.216,0,.226,.481,.25)
   part(ankle,0,white,0,0,.065,.27,.19,.415)
   part(ankle,0,'#aaaacb',0,-.084,.065,.277,.037,.419)
   const arm=joint(chest,d*.408,.529,0),elbow=joint(arm,0,-.346,0)
   part(arm,2,col,0,-.14,0,.22,.4,.245)
   part(elbow,2,col,0,-.12,0,.188,.318,.206)
   part(elbow,1,skin,0,-.316,0,.218,.24,.25)
   limbs.push({d,eye,thigh,calf,ankle,arm,elbow})
  }
  let mug
  if(coffee){
   mug=joint(limbs[1].elbow,0,-.36,.13)
   part(mug,2,white,0,0,0,.29,.29,.29)
   part(mug,2,'#724333',0,.15,0,.24,.012,.24)
  }
  function pose(time,journey,level,fixed,breaks,cats){
   const override=fixed?officeLayout.station(id):journey?.poses.get(id)||(officeLayout.working?.has(id)?officeLayout.station(id):breaks?.get(id))
   if(override?.blend<1&&!visitor){
    const prev=track(time),f=1-override.blend
    override.x+=(prev.x+ox-override.x)*f
    override.z+=(prev.z+oz-override.z)*f
    override.yaw+=Math.atan2(Math.sin(prev.yaw-override.yaw),Math.cos(prev.yaw-override.yaw))*f
    override.walk=prev.walk*f;override.phase=prev.phase;override.stride=prev.stride
    override.rise=prev.rise*f
   }
   const absent=override?override.level!==level:visitor
   const p=override||track(time),up=p.rise,sit=1-up,t=fixed?0:time+id*3.712,phase=p.phase
   const relax=p.relax||0,sip=p.sip||0
   const swing=Math.sin(phase)*p.walk,breath=Math.sin(2.7*t)
   const swivel=.19*Math.sin(1.47*t)+.065*Math.sin(2.5*t)
   const rest=1-p.walk
   const hip=.754+up*.255-.04*Math.abs(swing)
   // A traveler changes floors without taking the chair with them.
   const size=absent?.0001:1-.97*(p.lift||0)
   body.scale.setScalar(size)
   body.position.set(p.x-(override?ox:0),absent?-45:hip*size,p.z-(override?oz:0))
   body.rotation.y=p.yaw+swivel*sit*.54
   if(chair){
    chair.position.set(x+p.side*(seat.compact?.68:.97)*up,0,z+(seat.yaw===0?-1:1)*(.17*up+.05*sit*breath))
    chair.rotation.y=seat.yaw+Math.PI+swivel*sit*.54+p.side*.28*up
   }
   chest.rotation.set(.045*p.walk+.12*sit-.23*relax+.19*Math.sin(Math.PI*up)+.02*breath,
      -.12*swing+swivel*.41*rest,-.048*swing)
   chest.position.y=.012*breath
   head.rotation.set(.066*Math.sin(2.45*t)+.09*p.talk*Math.sin(6*t)-sit*.08+.14*relax-.14*sip,
      (.32*Math.sin(1.7*t)+.16*Math.cos(.85*t))*rest+.09*swing,.04*Math.sin(2*t))
   if(!fixed && !journey?.poses.has(id) && !absent && up>.75 && p.walk<.25){
    for(const cat of cats){
     const dx=cat.root.position.x-(ox+body.position.x),dz=cat.root.position.z-(oz+body.position.z)
     const dist=Math.hypot(dx,dz)
     if(dist>2.3)continue
     const angle=Math.atan2(dx,dz)-body.rotation.y, yaw=Math.atan2(Math.sin(angle),Math.cos(angle))
     const interest=Math.min(1,(2.3-dist)*1.2)*Math.max(0,Math.cos(yaw*.61))
     head.rotation.x+=interest*.52
     head.rotation.y+=interest*(yaw-head.rotation.y)
    }
   }
   const blink=!fixed&&(t%(3.3+.21*(id%5)))<.13
   for(const {d,eye,thigh,calf,ankle,arm,elbow} of limbs){
    const footPhase=phase+(d<0?Math.PI:0)
    const lift=Math.max(0,Math.cos(footPhase))**2*p.walk
    // Move each planted foot backwards at the speed of the body.
    const arc=Math.sin(footPhase)
    const reach=Math.cos(footPhase)>0?arc*.5:Math.asin(arc)/Math.PI
    const forward=.44*sit+reach*p.stride*p.walk
    const down=hip-.103-.165*lift
    // Two-link knee with a level, grounded shoe in the support phase.
    const bend=Math.acos(Math.min(1,Math.hypot(down,forward)/.94))
    thigh.rotation.x=-Math.atan2(forward,down)-bend
    calf.rotation.x=2*bend
    ankle.rotation.x=-thigh.rotation.x-calf.rotation.x+.1*lift
    const typing=.065*Math.sin(t*14+2*d)*sit*(1-relax)
    const gesture=p.talk*(d===(id%2?1:-1)?1:.16)
    arm.rotation.set(-.69*sit+typing+d*.45*swing-.38*gesture,
      -d*.19*sit,d*(.055+.27*gesture))
    elbow.rotation.x=-.2-.83*sit-.11*Math.abs(swing)-gesture*(.99+.32*Math.sin(5*t))+typing
    if(mug&&d===1){
     const drinking=p.activity==='Uống cà phê'
     mug.visible=drinking
     mug.scale.setScalar(drinking?1:.0001)
     if(drinking){
      arm.rotation.set(-.68-.73*sip,-.14,.085)
      elbow.rotation.x=-1.03-.59*sip
      mug.rotation.x=-arm.rotation.x-elbow.rotation.x-.45*sip
     }
    }
    const height=blink?.018:.114
    if(eye.scale.y!==height){eye.scale.y=height;eye.updateMatrix()}
   }
   anchor.updateMatrixWorld(true)
  }
  actors.push(pose)
 }
 function build(){
  batches.forEach((parts,type)=>{
   if(!parts.length)return
   const m=new T.InstancedMesh(geo[type],material,parts.length)
   m.instanceMatrix.setUsage(T.DynamicDrawUsage)
   m.castShadow=m.receiveShadow=true
   // The actors move after the first raycast, so keep a bound for the whole floor.
   m.boundingSphere=new T.Sphere(new T.Vector3(0,1.5,0),16)
   parts.forEach(({col},i)=>m.setColorAt(i,new T.Color(col)))
   m.userData.staff=parts.map(p=>p.id)
   m.userData.chairs=parts.map(p=>p.isChair)
   world.add(m);meshes.push(m)
  })
 }
 function update(time,journey,level,fixed=false,breaks,cats=[]){
  for(const pose of actors)pose(time,journey,level,fixed,breaks,cats)
  meshes.forEach((m,type)=>{
   const batch=batches[type]
   for(let i=0;i<batch.length;i++)m.setMatrixAt(i,batch[i].node.matrixWorld)
   m.instanceMatrix.needsUpdate=true
  })
 }
 function dispose(){for(const m of meshes){world.remove(m);m.dispose()}}
 return {add,build,update,dispose,meshes}
}
