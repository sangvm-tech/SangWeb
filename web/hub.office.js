'use strict'
// Orthographic cutaway. Each label is a real button, and desk state comes from queued work.
function floorPlan(count) {
  const cols = Math.min(5, Math.ceil(Math.sqrt(count * 1.22))),
    rows = Math.ceil(count / cols)
  const width = cols * 3.15 + 2.8,
    depth = rows * 3 + 1.65
  const stations = Array.from({ length: count }, (_, i) => {
    const j = Math.floor(i / cols),
      n = Math.min(cols, count - j * cols)
    return [((i % cols) - (n - 1) / 2) * 3.15, (j - (rows - 1) / 2) * 3 + 0.24]
  })
  return { width, depth, stations }
}
class OfficeScene {
  constructor(team, tiny) {
    const T = THREE,
      scene = (this.scene = new T.Scene()),
      camera = (this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 150))
    const { width: w, depth: d, stations } = floorPlan(team.length)
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8))
    this.renderer.domElement.setAttribute('aria-hidden', 'true')
    this.people = []
    const right = w / 2,
      back = -d / 2
    const accent = tiny ? 0xbb4963 : 0x7051df,
      light = tiny ? 0xffdae0 : 0xc5c1ff,
      wood = 0xf5c595,
      ink = 0x272847,
      cyan = 0x69decb
    const shapes = (this.shapes = [
      new T.BoxGeometry(),
      new T.SphereGeometry(0.5, 12, 9),
      new T.CylinderGeometry(0.5, 0.46, 1, 12),
    ])
    const palette = (this.palette = new Map()),
      fixed = [[], [], []]
    function part(color, x, y, z, w, h, d, form = 0, group) {
      if (!palette.has(color)) palette.set(color, new T.MeshStandardMaterial({ color, roughness: 0.8 }))
      const obj = new T.Mesh(shapes[form], palette.get(color))
      obj.position.set(x, y, z)
      obj.scale.set(w, h, d)
      if (group) group.add(obj)
      else fixed[form].push(obj)
      return obj
    }
    const block = part
    scene.add(new T.HemisphereLight(0xfffaff, 0xbec4ed, 1.96))
    const sun = new T.DirectionalLight(0xffedd8, 2.12)
    sun.position.set(4, 10, 5)
    scene.add(sun)
    const fill = new T.DirectionalLight(0x95c7ff, 0.84)
    fill.position.set(-4, 5, 1)
    scene.add(fill)
    block(ink, 0, -0.35, 0, w + 0.24, 0.45, d + 0.24)
    block(light, 0, -0.12, 0, w + 0.1, 0.23, d + 0.1)
    for (let i = 0; i < Math.ceil(w); i++)
      block(
        i % 2 ? 0xe9e9fa : 0xf1f0fe,
        ((i + 0.5) * w) / Math.ceil(w) - right,
        0,
        0,
        w / Math.ceil(w) - 0.018,
        0.06,
        d,
      )
    block(0xedeafb, 0, 1.52, back, w, 0.0 + 3.08, 0.19)
    block(light, -right, 1.5, 0, 0.2, 3.05, d)
    block(accent, 0, 3.06, back, w + 0.12, 0.13, 0.28)
    block(accent, -right, 3.06, 0, 0.3, 0.13, d)
    const windows = Math.max(2, Math.floor(w / 3.1))
    for (let i = 0; i < windows; i++) {
      const x = ((i + 0.5) * w) / windows - right
      block(0x737caa, x, 1.89, back + 0.11, w / windows - 0.43, 1.85, 0.12)
      block(0x9fdcff, x, 1.89, back + 0.2, w / windows - 0.51, 1.72, 0.1)
      block(0xe6faff, x, 1.89, back + 0.28, 0.065, 1.77, 0.06)
      block(0xffffff, x, 0.97, back + 0.25, w / windows - 0.29, 0.13, 0.28)
    }
    // Open shelving, books and a small print enclosure
    for (let i = 0; i < 3; i++) {
      block(wood, -right + 0.36, 0.42 + i * 0.67, back + 1.45, 0.64, 0.11, 2.14)
      for (let j = 0; j < 6; j++)
        block(
          [ink, accent, 0xef9167, cyan][(i + j) % 4],
          -right + 0.39,
          0.69 + i * 0.67,
          back + 0.68 + j * 0.24,
          0.44,
          0.44,
          0.18,
        )
    }
    block(0xe9e7fe, right - 0.72, 0.48, back + 0.88, 1.1, 0.94, 1.16)
    block(ink, right - 0.72, 1.53, back + 0.88, 1.14, 1.16, 1.15)
    block(0x405781, right - 0.72, 1.53, back + 1.465, 0.94, 0.94, 0.04)
    block(cyan, right - 0.72, 1.37, back + 1.51, 0.58, 0.48, 0.04, 2)
    block(wood, right - 0.72, 2.15, back + 0.88, 1.22, 0.14, 1.23)
    for (const [x, z] of [
      [-right + 0.65, d / 2 - 0.61],
      [right - 0.67, d / 2 - 0.65],
    ]) {
      block(0xfffafa, x, 0.33, z, 0.65, 0.6, 0.66, 2)
      for (let j = -2; j <= 2; j++)
        block(
          j % 2 ? 0x309d79 : 0x64ca89,
          x + j * 0.138,
          0.98,
          z + Math.cos(j) * 0.21,
          0.29,
          1.17,
          0.36,
          1,
        ).rotation.z = -j * 0.36
    }
    const pot = (color,x,y,z,w,h,depth,type,rz,rx) => {
      const leaf = block(color,x,y,z,w,h,depth,type)
      leaf.rotation.set(rx,0,rz)
    }
    deskPlant(pot, -right+.37, 1.82, back+2.33, .63, 0)
    deskPlant(pot, right-.78, 2.22, back+.88, .72, 1)
    team.forEach((a, i) => {
      const [x, z] = stations[i],
        tint = [accent, 0xec7c59, 0x3975c5, 0x31a08a, 0xe8a641][i % 5]
      const skin = [0xf6b783, 0xf3c7a2, 0xcb8a68, 0xf1b48e][i % 4],
        hair = [ink, 0x562f29, 0x352d40][i % 3]
      if (i % 2 === 0) deskPlant(pot,x-.84,1.058,z+.12,.49,i%3)
      block(0xd3d3ee, x, 0.042, z, 2.76, 0.019, 2.48, 1)
      for (const dx of [-0.98, 0.98]) block(0x626580, x + dx, 0.49, z + 0.48, 0.1, 0.94, 0.8)
      block(wood, x, 0.98, z + 0.46, 2.32, 0.15, 1.1)
      block(ink, x + 0.41, 1.32, z + 0.64, 0.12, 0.54, 0.21)
      block(ink, x + 0.41, 1.6, z + 0.7, 1.04, 0.71, 0.105)
      block(a.active ? cyan : a.waiting ? 0xffba62 : light, x + 0.41, 1.6, z + 0.76, 0.91, 0.58, 0.024)
      for (let j = 0; j < 3; j++)
        block(0xffffff, x + 0.29 + j * 0.05, 1.76 - j * 0.133, z + 0.78, 0.55 + j * 0.08, 0.036, 0.017)
      block(0x646487, x, 1.08, z + 0.17, 0.78, 0.05, 0.28)
      block(tint, x - 0.86, 1.21, z + 0.61, 0.22, 0.31, 0.22, 2)
      block(0x444469, x, 0.35, z - 0.54, 0.16, 0.65, 0.16, 2)
      block(0x565b81, x, 0.69, z - 0.54, 0.85, 0.2, 0.77)
      block(0x565b81, x, 1.08, z - 0.88, 0.83, 0.82, 0.16)
      block(tint, x, 1.2, z - 0.45, 0.74, 0.9, 0.54, 2)
      const head = new T.Group()
      head.position.set(x, 1.99, z - 0.4)
      scene.add(head)
      const ball = (c, a, b, d, w, h, l) => part(c, a, b, d, w, h, l, 1, head)
      ball(skin, 0, 0, 0, 0.93, 0.98, 0.87)
      ball(hair, 0, 0.22, -0.09, 1, 0.81, 0.91)
      ball(hair, -0.26, 0.21, 0.28, 0.46, 0.32, 0.26)
      if (i % 3 === 1) ball(hair, 0.14, 0.6, -0.19, 0.46, 0.44, 0.46)
      for (const dx of [-1, 1]) {
        ball(skin, dx * 0.447, 0, 0.02, 0.14, 0.19, 0.11)
        ball(ink, dx * 0.166, -0.014, 0.405, 0.07, 0.105, 0.055)
        ball(0xe98972, dx * 0.238, -0.132, 0.338, 0.108, 0.054, 0.061)
      }
      ball(hair, 0, -0.193, 0.386, 0.134, 0.034, 0.04)
      const arms = [-1, 1].map((dx) => {
        const hand = part(skin, x + dx * 0.27, 1.2, z + 0.12, 0.24, 0.24, 0.24, 1, scene)
        block(tint, x + dx * 0.347, 1.29, z - 0.16, 0.26, 0.29, 0.58, 1).rotation.x = 0.45
        return hand
      })
      const label = document.createElement('button')
      label.className = 'deskLabel ' + (a.active ? 'typing' : a.waiting ? 'help' : '')
      label.textContent = a.name
      label.dataset.do = 'person/' + a.id
      label.title = a.name + ' · ' + a.title
      this.people.push({ head, arms, label, active: a.active, point: new T.Vector3(x, 2.91, z - 0.34) })
    })
    this.fixed = []
    for (const [i, batch] of fixed.entries()) {
      const mesh = new T.InstancedMesh(shapes[i], new T.MeshStandardMaterial({ roughness: 0.8 }), batch.length)
      batch.forEach((obj, j) => {
        obj.updateMatrix()
        mesh.setMatrixAt(j, obj.matrix)
        mesh.setColorAt(j, obj.material.color)
      })
      this.fixed.push(mesh)
      scene.add(mesh)
    }
    camera.position.set(9, 16, 31)
    camera.lookAt(0, 1, 0)
    camera.updateMatrixWorld()
    this.bounds = new T.Box3().setFromObject(scene).applyMatrix4(camera.matrixWorldInverse)
    this.catTime = 0
    // Leave the workstations unobstructed. Large rooms have a second kitten.
    const count = w > 12 ? 2 : 1
    this.kittens = officeCats(T,scene,Array.from({length:count},(_,i)=>({
      x:count===1 ? 0 : (i ? 1 : -1)*(right/2-.42), z:d/2-.61, y:.044,
      span:count===1 ? right-2.12 : right/2-1.58, kind:(+team[0].department+i)%4,scale:1.04,
    })))
    this.renderer.domElement.onclick = (event) => {
      const canvas = this.renderer.domElement, ray = new T.Raycaster()
      ray.setFromCamera({x:event.offsetX/canvas.clientWidth*2-1,y:1-event.offsetY/canvas.clientHeight*2},camera)
      const hit = ray.intersectObjects(this.kittens.meshes,false)[0]
      if (hit) {
        const name = this.kittens.pet(hit)
        this.renderer.render(scene,camera)
        toast(name+' thích được vuốt ve!')
      }
    }
    this.resize = new ResizeObserver(() => this.fit())
    this.motion = matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  mount(root, still) {
    this.resize.disconnect()
    cancelAnimationFrame(this.raf)
    this.root = root
    root.replaceChildren(this.renderer.domElement, ...this.people.map((a) => a.label))
    this.resize.observe(root)
    this.still = still || this.motion
    this.fit()
    let last = 0
    const tick = (ms) => {
      if (!this.still) this.raf = requestAnimationFrame(tick)
      if (document.hidden || (ms - last < 48 && last)) return
      if (last && !this.still) this.catTime += Math.min(120,ms-last)*.001
      this.kittens.update(this.catTime)
      last = ms
      this.people.forEach(({ head, arms, active }, i) => {
        const t = ms * 0.001 + i * 1.431
        head.rotation.y = this.still ? 0 : active ? 0.25 + Math.sin(t) * 0.04 : 0.28 * Math.sin(t * 0.86)
        head.rotation.x = this.still ? 0 : active ? 0.17 + 0.04 * Math.cos(t * 4) : 0.035 * Math.sin(t)
        // Idle staff glance down when a cat crosses the open side of their desk.
        if (!this.still && !active) {
          for (const cat of this.kittens.cats) {
            const dx = cat.root.position.x - head.position.x, dz = cat.root.position.z - head.position.z
            const interest = Math.max(0, Math.min(1, (3.4 - Math.hypot(dx, dz)) * 1.35))
            head.rotation.y += (Math.atan2(dx,dz) - head.rotation.y) * interest
            head.rotation.x += .32 * interest
          }
        }
        arms.forEach(
          (p, k) => (p.position.y = 1.2 + (active && !this.still ? Math.sin(t * 12 + k * Math.PI) * 0.067 : 0)),
        )
      })
      this.renderer.render(this.scene, this.camera)
    }
    tick(0)
  }
  fit() {
    const width = this.root.clientWidth,
      height = this.root.clientHeight
    if (!width || !height) return
    const b = this.bounds,
      cam = this.camera
    const scale = Math.max((b.max.x - b.min.x) / (width * 0.95), (b.max.y - b.min.y) / (height * 0.92))
    const x = (b.min.x + b.max.x) / 2,
      y = (b.min.y + b.max.y) / 2
    Object.assign(cam, {
      left: x - (width * scale) / 2,
      right: x + (width * scale) / 2,
      top: y + (height * scale) / 2,
      bottom: y - (height * scale) / 2,
    })
    cam.updateProjectionMatrix()
    this.renderer.setSize(width, height)
    for (const { point, label } of this.people) {
      const p = point.clone().project(cam)
      label.style.left = (p.x + 1) * 50 + '%'
      label.style.top = (1 - p.y) * 50 + '%'
    }
    this.renderer.render(this.scene, cam)
  }
  dispose() {
    this.resize.disconnect()
    cancelAnimationFrame(this.raf)
    for (const m of this.fixed) {
      m.material.dispose()
      m.dispose()
    }
    for (const g of this.shapes) g.dispose()
    for (const mat of this.palette.values()) mat.dispose()
    this.kittens.dispose()
    this.renderer.domElement.onclick = null
    this.renderer.dispose()
  }
}
