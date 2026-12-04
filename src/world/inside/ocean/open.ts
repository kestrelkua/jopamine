// "Your shade": you start under the Caribbean, rising toward the light, and break the surface into open sea.
// Every blue here comes from one ramp (see rampInto in common.ts), placed by depth: turquoise over the
// sandbar, cerulean, navy where it drops away; going deeper yourself slides you along it too.
// What happens, in order:
//   1. Rise from the sand and surface (no input needed).
//   2. Ahead of you, a gentle arc of shades glows on the water. Swim onto one: you dip under and come up
//      with it, and its colour spreads out through the sea. The others drift off around you.
//   3. A little later (or as soon as you scroll the story to it), "merely" surfaces: M R L Y, with its e's
//      floating away like shades of your life. Swim after them and bring them back.
//   4. The way on rises out of the water.
// Far off, hazy islands and a sail stay just as far however long you swim (the things we want to want).
// Hold space to dive anywhere.
import * as THREE from 'three'
import { ding, pianoNote, tick, whoosh } from '../../../sound'
import { ease, lambert, put, type Click, type Reality } from '../blue/kit'
import { BLUES, drifters, floatingWords, seaColor, water, wordsTexture, type Sea } from './common'

const SPAWN = new THREE.Vector3(0, 0, 8)
const BOUND = 28
/** Toward the low afternoon sun, ahead of you and a little to the left. */
const SUN = new THREE.Vector3(-0.32, 0.085, -1).normalize()
const HAZE = new THREE.Color('#e2f0ee')
const RISE = 3.4 // seconds rising from the sand before you break the surface
const LETTERS = ['M', '', 'R', '', 'L', 'Y']
const SWIM_Y = -1.5 // the body sits low: only your head and scarf are above the water

/** The seabed: a pale sandbar winding through deeper water, coral heads here and there, a drop-off far out. */
function depthAt(x: number, z: number) {
  const bar = Math.sin(z * 0.045 + 1) * 9 + Math.sin(z * 0.11) * 2.5 - 10.7
  const band = Math.exp(-((x - bar) ** 2) / (2 * 9 * 9))
  const far = Math.max(0, Math.hypot(x, z + 6) - 38) * 0.4
  return 4 + (1 - band) * 8.5 + far - reefAt(x, z) * 1.3
}
function reefAt(x: number, z: number) {
  const r = Math.sin(x * 0.23 + z * 0.06) * Math.sin(z * 0.19 - x * 0.05 + 1.7)
  return Math.max(0, r - 0.45) * 1.8
}

const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

function causticTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 256, 256)
  g.strokeStyle = 'rgba(255,255,255,0.7)'
  g.lineCap = 'round'
  // A net of wobbly bright lines, like sunlight bent by the waves.
  for (let k = 0; k < 26; k++) {
    g.lineWidth = 2 + Math.random() * 3
    g.beginPath()
    let x = Math.random() * 256
    let y = Math.random() * 256
    g.moveTo(x, y)
    for (let s = 0; s < 6; s++) {
      x += (Math.random() - 0.5) * 90
      y += (Math.random() - 0.5) * 90
      g.lineTo(x, y)
    }
    g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(18, 18)
  return t
}

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.3, 'rgba(255,255,255,0.6)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

/** A flat glow lying on the water. */
function waterGlow(tex: THREE.Texture, color: THREE.ColorRepresentation, size: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
  m.rotation.x = -Math.PI / 2
  return m
}

export function openSea(sea: Sea): Reality {
  const g = new THREE.Group()
  const clicks: Click[] = []
  // Before you choose, the colour is softer, like something half remembered.
  if (sea.picked === null) sea.shade.uSat.value = 0.7
  const glow = glowTexture()

  let spreadFrom: { x: number; z: number; at: number } | null = null
  let now = 0
  const sea_ = water(sea, 130, {
    depth: depthAt,
    reef: reefAt,
    before: 0.7,
    bothSides: true,
    // Until you choose it's all softer; once you do, the colour spreads out from your shade.
    spread: () => (spreadFrom ? { x: spreadFrom.x, z: spreadFrom.z, r: (now - spreadFrom.at) * 14 } : sea.picked === null ? { x: 0, z: 0, r: -99 } : null),
  })
  g.add(sea_.mesh)
  // Past the edge of the facets (lost in the haze by then), the sea carries on to the horizon.
  const beyond = new THREE.Mesh(new THREE.RingGeometry(62, 450, 64, 1), lambert('#2a6f93'))
  beyond.rotation.x = -Math.PI / 2
  beyond.position.y = -0.45
  g.add(beyond)

  // ---- the seabed ----
  const bedGeo = new THREE.PlaneGeometry(130, 130, 52, 52).toNonIndexed()
  bedGeo.rotateX(-Math.PI / 2)
  const bp = bedGeo.attributes.position as THREE.BufferAttribute
  const bedCol: number[] = []
  const sand = new THREE.Color('#efe2bd')
  const deepSand = new THREE.Color('#7f9ea6')
  const coral = new THREE.Color('#6d6a52')
  const coral2 = new THREE.Color('#9a6656')
  const tc = new THREE.Color()
  for (let k = 0; k < bp.count; k++) bp.setY(k, -depthAt(bp.getX(k), bp.getZ(k)))
  for (let f = 0; f < bp.count; f += 3) {
    const x = (bp.getX(f) + bp.getX(f + 1) + bp.getX(f + 2)) / 3
    const z = (bp.getZ(f) + bp.getZ(f + 1) + bp.getZ(f + 2)) / 3
    const d = Math.min(1, Math.max(0, (depthAt(x, z) - 4) / 9))
    const r = Math.min(1, reefAt(x, z) * 1.6)
    tc.copy(sand).lerp(deepSand, d).lerp(Math.sin(x * 3.1 + z * 1.7) > 0 ? coral : coral2, r)
    tc.offsetHSL(0, 0, Math.sin(f * 12.9898) * 0.02)
    for (let q = 0; q < 3; q++) bedCol.push(tc.r, tc.g, tc.b)
  }
  bedGeo.setAttribute('color', new THREE.Float32BufferAttribute(bedCol, 3))
  bedGeo.computeVertexNormals()
  const bedMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#bff4ff', emissiveIntensity: 0.3, emissiveMap: causticTexture() })
  const bed = new THREE.Mesh(bedGeo, bedMat)
  g.add(bed)

  // Thin shafts of light reaching down through the water (only seen from below).
  const shaftMat = new THREE.MeshBasicMaterial({ color: '#dffaff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  const shafts = Array.from({ length: 6 }, (_, k) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.22 + (k % 3) * 0.1, 0.06, 10, 8, 1, true), shaftMat)
    m.position.set(SPAWN.x + (k % 2 ? 1 : -1) * (2.5 + k * 1.2), -5, SPAWN.z - 3 - k * 1.5)
    m.rotation.set(0.25, 0, 0.12 + (k % 3) * 0.05)
    g.add(m)
    return m
  })

  // ---- the sky: pale haze at the horizon to clear blue overhead, and a low sun ----
  const domeGeo = new THREE.SphereGeometry(260, 32, 16)
  const dc: number[] = []
  const dp = domeGeo.attributes.position as THREE.BufferAttribute
  const mid = new THREE.Color('#a6d9e6')
  const top = new THREE.Color('#4b9ccf')
  for (let k = 0; k < dp.count; k++) {
    const y = Math.max(0, dp.getY(k) / 260)
    tc.copy(HAZE).lerp(mid, Math.min(1, y * 4)).lerp(top, Math.min(1, Math.max(0, y - 0.2) * 1.4))
    dc.push(tc.r, tc.g, tc.b)
  }
  domeGeo.setAttribute('color', new THREE.Float32BufferAttribute(dc, 3))
  const domeMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, transparent: true })
  const dome = new THREE.Mesh(domeGeo, domeMat)
  dome.renderOrder = -2
  g.add(dome)
  const sunMat = new THREE.SpriteMaterial({ map: glow, color: '#fff6dc', fog: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true })
  const sunDisc = new THREE.Sprite(sunMat)
  sunDisc.scale.setScalar(38)
  sunDisc.position.copy(SUN).multiplyScalar(240)
  dome.add(sunDisc)

  // ---- far away, softened by the haze: green islands, and a sail ----
  const hazy = (c: string, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).lerp(HAZE, k), fog: false })
  const islands = [
    [-0.55, 100, 16, 6],
    [-0.2, 125, 26, 9],
    [0.5, 110, 12, 4],
    [2.7, 115, 18, 7],
  ].map(([a, d, r, h]) => {
    const isl = new THREE.Group()
    const hill = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), hazy('#4f8f6a', 0.55))
    hill.scale.y = h / r
    const shore = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.06, r * 1.1, 0.5, 20), hazy('#efdcb2', 0.45))
    isl.add(hill, shore)
    const home = new THREE.Vector3(Math.sin(a) * d, -0.3, -Math.cos(a) * d)
    isl.position.copy(home)
    g.add(isl)
    return { isl, home }
  })
  const boat = new THREE.Group()
  boat.add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.5, 0.8), hazy('#f4efe6', 0.3)))
  const sail = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.25, 0), new THREE.Vector3(0, 4, 0), new THREE.Vector3(1.8, 0.25, 0)]), hazy('#fffaf0', 0.2))
  sail.material.side = THREE.DoubleSide
  boat.add(sail)
  const boatHome = new THREE.Vector3(-30, 0, -78)
  g.add(boat)

  // ---- the shades: an arc of lights on the water ahead of you ----
  const pools = BLUES.map((hue, k) => {
    const a = -0.85 + (k / (BLUES.length - 1)) * 1.7
    const at = new THREE.Vector3(SPAWN.x + Math.sin(a) * 6.5, 0, SPAWN.z - Math.cos(a) * 6.5)
    const color = new THREE.Color().setHSL(hue, 0.85, 0.55)
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 12), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.8 }))
    orb.position.set(at.x, 0, at.z)
    const halo = waterGlow(glow, color, 2.6)
    halo.position.set(at.x, -0.08, at.z)
    // Seen from under the water, a column of its colour reaching down to the sand.
    const d = depthAt(at.x, at.z)
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, d, 12, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false }))
    column.position.set(at.x, -d / 2 - 0.4, at.z)
    g.add(orb, halo, column)
    const pool = { hue, at, orb, halo, column, k }
    clicks.push({ obj: orb, fn: () => pick(pool) })
    clicks.push({ obj: halo, fn: () => pick(pool) })
    return pool
  })
  let chosen: (typeof pools)[number] | null = null
  let pickedAt = -1
  let dipAt = -10
  const pick = (p: (typeof pools)[number]) => {
    if (sea.picked !== null || surfacedAt < 0) return
    sea.picked = p.hue
    sea.shade.uBase.value = p.hue
    chosen = p
    pickedAt = now
    dipAt = now
    spreadFrom = { x: p.at.x, z: p.at.z, at: now }
    whoosh()
    ;[0, 4, 7, 11, 14].forEach((n, j) => window.setTimeout(() => pianoNote(n + 5), 500 + j * 140))
  }

  // ---- splashes, bubbles, ripples ----
  const dropMat = new THREE.MeshBasicMaterial({ color: '#f2fdff', transparent: true, opacity: 0.85 })
  const drops = Array.from({ length: 12 }, () => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), dropMat)
    m.visible = false
    g.add(m)
    return { m, v: new THREE.Vector3((Math.random() - 0.5) * 2.4, 2 + Math.random() * 2.2, (Math.random() - 0.5) * 2.4) }
  })
  const foam = waterGlow(glow, '#ffffff', 2)
  g.add(foam)
  const splashAt = new THREE.Vector3()
  let splashT = -10
  const splash = (p: THREE.Vector3) => {
    splashAt.copy(p)
    splashT = now
  }
  const bubbleMat = new THREE.MeshBasicMaterial({ color: '#eaffff', transparent: true, opacity: 0.55, depthWrite: false })
  const bubbles = Array.from({ length: 10 }, (_, k) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.025 + (k % 3) * 0.012, 6, 4), bubbleMat)
    g.add(m)
    return { m, o: k * 0.43, x: Math.sin(k * 2.4) * 0.35, z: Math.cos(k * 1.7) * 0.35 }
  })
  const ripples = Array.from({ length: 6 }, () => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.58, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }))
    m.rotation.x = -Math.PI / 2
    g.add(m)
    return { m, at: -10 }
  })
  let rippleK = 0
  let lastRipple = 0

  // ---- "merely" ----
  const blockMat = (ch: string) => {
    const map = wordsTexture(ch, { w: 128, h: 128, font: '800 92px Georgia, serif', color: '#2b2440', shadow: 'rgba(0,0,0,0)', bg: '#f4e6c6' })
    // The sun is behind them, so they glow a little to stay readable.
    return new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.45 })
  }
  const woodSide = lambert('#d9c299', { emissive: '#d9c299', emissiveIntensity: 0.3 })
  const letterBlock = (ch: string) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.4), [woodSide, woodSide, woodSide, woodSide, blockMat(ch), woodSide])
  const word = new THREE.Group()
  word.visible = false
  g.add(word)
  const slots = LETTERS.map((ch, k) => {
    const x = -3.25 + k * 1.3
    const ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.4), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.16, depthWrite: false }))
    const block = ch ? put(word, letterBlock(ch), x, 0, 0) : ghost
    if (!ch) {
      ghost.position.set(x, 0, 0)
      word.add(ghost)
    }
    return { x, filled: !!ch, block }
  })
  const es = [0, 1].map((k) => {
    const b = put(g, letterBlock('E'), 0, -3, 0)
    b.visible = false
    return { b, at: new THREE.Vector3(), v: new THREE.Vector3(k ? 1 : -1, 0, -0.4), state: 'gone' as 'gone' | 'adrift' | 'carried' | 'placed', slot: k ? 3 : 1, seed: k * 2.3 }
  })
  let carrying: (typeof es)[number] | null = null
  let merelyAt = -1
  let spelledAt = -1
  let reading = 0
  let facing = Math.PI
  const wordAt = new THREE.Vector3()
  const slotWorld = (sl: (typeof slots)[number]) => new THREE.Vector3(wordAt.x + sl.x, 0, wordAt.z)
  const startMerely = (me: THREE.Vector3) => {
    merelyAt = now
    wordAt.set(Math.max(-BOUND + 6, Math.min(BOUND - 6, me.x)), 0, Math.max(-BOUND + 4, me.z - 9))
    word.position.copy(wordAt).setY(-2.5)
    word.visible = true
    es.forEach((e) => {
      e.at.copy(slotWorld(slots[e.slot]))
      e.b.visible = true
      e.state = 'adrift'
    })
    pianoNote(9)
  }

  // ---- "You get what I mean?": a buoy to bump ----
  const buoy = new THREE.Group()
  put(buoy, new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 1.4, 16), lambert('#d8402f')), 0, 0.3, 0)
  put(buoy, new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.3, 16), lambert('#f6f1e7')), 0, 0.55, 0)
  put(buoy, new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.7, 12), lambert('#d8402f')), 0, 1.35, 0)
  put(buoy, new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshLambertMaterial({ color: '#ffe08a', emissive: '#ffcf5a', emissiveIntensity: 0.7 })), 0, 1.8, 0)
  buoy.visible = false
  g.add(buoy)
  const buoyAt = new THREE.Vector3()
  const bob = { ax: 0, az: 0, vx: 0, vz: 0, hits: 0, last: -1, rang: false }
  const counter = floatingWords('0', 0.8, { w: 256, h: 128, font: '800 80px Georgia, serif' })
  counter.visible = false
  g.add(counter)
  const said: { s: THREE.Sprite; at: number }[] = []
  const bump = (dx: number, dz: number) => {
    if (now - bob.last < 0.35) return
    bob.last = now
    bob.vx += dz * 2.6
    bob.vz -= dx * 2.6
    bob.hits++
    tick()
    const s = floatingWords('You get what I mean?', 0.65, { w: 1024, h: 128, font: 'italic 700 64px Georgia, serif' })
    s.position.set(buoyAt.x + (Math.random() - 0.5), 2.3, buoyAt.z)
    g.add(s)
    said.push({ s, at: now })
    const old = counter.material.map
    counter.material.map = wordsTexture(String(bob.hits), { w: 256, h: 128, font: '800 80px Georgia, serif' })
    old?.dispose()
    if (bob.hits === 50 && !bob.rang) {
      bob.rang = true
      ;[0, 300, 600].forEach((ms) => window.setTimeout(ding, ms))
    }
  }
  clicks.push({ obj: buoy, fn: () => bump(Math.random() - 0.5, -1) })

  // The shades you didn't pick, drifting low over the water around you.
  const drift = drifters(g, sea, { x: 0, z: 3, w: 10, d: 8 }, 5, 0.45)

  let entered = 0
  let surfacedAt = -1
  let held = false
  let depthNow = 0
  let floorHere = 4
  let above = 0 // 0 = the camera is under water, 1 = above (blended across the waterline)
  const prev = new THREE.Vector3()
  const intro = () => Math.min(1, (now - entered) / RISE)
  const dip = () => Math.sin(Math.PI * Math.min(1, Math.max(0, (now - dipAt) / 1.1)))
  const bodyY = () => {
    const k = intro()
    return k < 1 ? -3.6 + (SWIM_Y + 3.6) * ease(k) : SWIM_Y + Math.sin(now * 1.8) * 0.04 - depthNow - dip() * 0.9
  }
  // Under water, the haze comes from the same ramp: the deeper you are (and the sea under you), the bluer.
  const underColor = () => seaColor(sea, 0.12 + (floorHere - 4) / 20 + depthNow / 7, 0.95)
  const fogColor = new THREE.Color()

  return {
    group: g,
    spawn: SPAWN.clone(),
    facing: Math.PI,
    sky: HAZE,
    fog: [30, 72],
    ownIntro: true,
    speed: 0.72,
    skyNow: () => fogColor.copy(underColor()).lerp(HAZE, above),
    fogNow: () => [1 + 29 * above, 26 - depthNow * 1.5 + (72 - 26 + depthNow * 1.5) * above],
    light: { hemi: 1.1, sun: 2.4, sunColor: '#fff2d8', target: new THREE.Vector3(0, 0, 0), from: new THREE.Vector3(0.3, 0.6, -1) },
    camera: (me, t, out) => {
      // Above the water: low and behind, so the horizon sits in view. Diving, it goes down with you.
      const sub = smooth(0, 1, depthNow)
      const ax = me.x
      const ay = 3 + (-0.6 - depthNow * 0.7 - 3) * sub
      const az = me.z + 7 - 1.2 * sub
      const ly = 0.2 + (-1.3 - depthNow - 0.2) * sub
      const lz = me.z - 7 + 4 * sub
      // Rising from the sand: beside you, looking up toward the light; then up through the surface.
      const head = bodyY() + 1.42
      const c = ease(Math.max(0, Math.min(1, (t - entered - RISE + 0.5) / 1.5)))
      const ux = me.x + 3.4
      const uy = Math.min(-0.7, head - 0.4)
      const uz = me.z + 2.4
      out.pos.set(ux + (ax - ux) * c, uy + (ay - uy) * c, uz + (az - uz) * c)
      out.look.set(me.x, head + 0.9 + (ly - head - 0.9) * c, me.z - 0.8 + (lz - me.z + 0.8) * c)
      above = smooth(-0.8, 0.15, out.pos.y)
    },
    walk: (me) => {
      if (intro() < 1) me.set(SPAWN.x, 0, SPAWN.z)
      const d = Math.hypot(me.x, me.z)
      if (d > BOUND) me.multiplyScalar(BOUND / d)
      return true
    },
    enter: (t) => {
      entered = t
      now = t
    },
    pose: (w, t, speed) => {
      const swim = Math.min(1, speed / 3)
      w.body.position.y = bodyY()
      // A slight lean into the stroke; head first when you dive.
      w.body.rotation.x = 0.25 * swim + Math.min(1, depthNow) * 0.6 + dip() * 0.5
      w.body.rotation.z = Math.sin(t * 3.5) * 0.05 * swim
      w.tail.rotation.x = -1.2
      facing = w.group.rotation.y
    },
    input: (keys) => {
      held = keys.has(' ')
    },
    read: (p) => {
      reading = p
    },
    update: (t, dt, me) => {
      now = t
      sea_.update(t)
      const under = 1 - above
      domeMat.opacity = above
      sunMat.opacity = above
      dome.position.set(me.x, 0, me.z)
      bedMat.emissiveMap!.offset.set(Math.sin(t * 0.13) * 0.4, t * 0.02)
      bedMat.emissiveIntensity = 0.26 + Math.sin(t * 1.3) * 0.05
      shafts.forEach((s, k) => (s.rotation.z = 0.12 + Math.sin(t * 0.3 + k) * 0.06))
      shaftMat.opacity = 0.06 * under

      // Breaking the surface.
      if (surfacedAt < 0 && t - entered > RISE) {
        surfacedAt = t
        splash(me)
        ;[0, 7, 12, 16, 19].forEach((n, j) => window.setTimeout(() => pianoNote(n + 2), 250 + j * 160))
      }
      const sa = t - splashT
      foam.position.set(splashAt.x, -0.06, splashAt.z)
      foam.scale.setScalar(1 + sa * 1.6)
      ;(foam.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.5 - sa * 0.4)
      drops.forEach((d) => {
        d.m.visible = sa < 1.2
        d.m.position.set(splashAt.x + d.v.x * sa, Math.max(-0.6, -0.1 + d.v.y * sa - 9 * sa * sa), splashAt.z + d.v.z * sa)
      })

      // Diving: hold space to go down, as far as just above the sand.
      floorHere = depthAt(me.x, me.z)
      const maxDown = Math.max(0, floorHere - 1.3)
      if (held && surfacedAt >= 0) depthNow = Math.min(maxDown, depthNow + dt * 1.8)
      else depthNow = Math.max(0, depthNow - dt * 2.6)
      const head = bodyY() + 1.42
      bubbles.forEach((b) => {
        const y = head + ((t * 1.3 + b.o) % 2.2)
        b.m.position.set(me.x + b.x + Math.sin(t * 3 + b.o) * 0.06, y, me.z + b.z)
        b.m.visible = (intro() < 1 || depthNow > 0.3) && y < -0.45
      })

      // Ripples: as you swim, and gently while you tread water.
      const moving = me.distanceTo(prev) / Math.max(dt, 1e-4)
      if (surfacedAt >= 0 && depthNow < 0.2 && t - lastRipple > (moving > 1 ? 0.4 : 1.6)) {
        lastRipple = t
        const r = ripples[rippleK++ % ripples.length]
        r.at = t
        r.m.position.set(me.x, -0.12, me.z)
      }
      ripples.forEach((r) => {
        const a = t - r.at
        r.m.scale.setScalar(1 + a * 1.6)
        ;(r.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.3 - a * 0.2)
      })

      // The far things: you can swim toward them all day.
      islands.forEach(({ isl, home }) => isl.position.set(home.x + me.x * 0.95, home.y, home.z + me.z * 0.95))
      boat.position.set(boatHome.x + Math.sin(t * 0.03) * 10 + me.x * 0.92, Math.sin(t * 1.1) * 0.1, boatHome.z + me.z * 0.92)
      boat.rotation.z = Math.sin(t * 0.9) * 0.05

      // Your shade.
      if (sea.picked === null && surfacedAt >= 0 && t - surfacedAt > 30) {
        let best = pools[0]
        for (const p of pools) if (p.at.distanceTo(me) < best.at.distanceTo(me)) best = p
        pick(best)
      }
      if (t - dipAt > 1 && t - dipAt - dt <= 1) splash(me)
      sea.shade.uSat.value = sea.picked === null ? 0.7 : 0.7 + 0.3 * Math.min(1, (t - pickedAt) / 3)
      pools.forEach((p) => {
        const halo = p.halo.material as THREE.MeshBasicMaterial
        const col = p.column.material as THREE.MeshBasicMaterial
        if (sea.picked === null) {
          const on = surfacedAt < 0 ? 0 : Math.min(1, (t - surfacedAt) / 1.5)
          halo.opacity = (0.32 + Math.sin(t * 2 + p.k) * 0.1) * on * above
          col.opacity = 0.28 * under
          p.orb.position.y = -0.02 + Math.sin(t * 1.4 + p.k) * 0.08
          if (surfacedAt >= 0 && Math.hypot(me.x - p.at.x, me.z - p.at.z) < 1.1) pick(p)
        } else if (p === chosen) {
          // Yours comes with you, just beside your shoulder.
          p.orb.position.lerp(new THREE.Vector3(me.x + 0.55, head - 0.1 + Math.sin(t * 3) * 0.06, me.z + 0.15), 0.1)
          p.orb.scale.setScalar(0.7)
          halo.opacity = Math.max(0, 0.45 - (t - pickedAt) * 0.4)
          p.halo.scale.setScalar(1 + (t - pickedAt) * 1.2)
          col.opacity = 0
        } else {
          // The others lift off the water and become the shades drifting around you.
          const f = Math.max(0, 1 - (t - pickedAt) / 1.5)
          halo.opacity = 0.5 * f
          col.opacity = 0
          p.orb.position.y += dt * 2
          p.orb.visible = f > 0
        }
      })
      drift(t, dt, me)

      // "merely": after a little while with your shade, or as soon as you've read that far.
      if (merelyAt < 0 && pickedAt >= 0 && t - pickedAt > 3 && (reading > 0.14 || t - pickedAt > 10)) startMerely(me)
      if (merelyAt >= 0) {
        const r = ease((t - merelyAt) / 2.2)
        word.position.y = -2.5 + r * 2.85 + Math.sin(t * 1.3) * 0.08
        word.rotation.z = Math.sin(t * 0.9) * 0.03
        if (spelledAt >= 0)
          word.children.forEach((b, j) => {
            // Spelled right, it hops letter by letter... then looks a lot weirder: it won't stop wobbling.
            const k = t - spelledAt
            b.position.y = Math.max(0, Math.sin(Math.min(Math.PI, (k - j * 0.12) * 5))) * 0.6
            b.rotation.z = k > 1.5 ? Math.sin(t * 2.2 + j * 1.9) * 0.1 : 0
          })
        buoyAt.set(wordAt.x + 7, 0, wordAt.z + 2)
        buoy.visible = r > 0.3
        for (const e of es) {
          if (e.state === 'adrift') {
            // They float away like shades of your life; get close and they slip a little further.
            const away = new THREE.Vector3(e.at.x - me.x, 0, e.at.z - me.z)
            const d = away.length()
            const wander = new THREE.Vector3(Math.sin(t * 0.4 + e.seed), 0, Math.cos(t * 0.33 + e.seed * 2)).multiplyScalar(0.45)
            if (d < 4) wander.add(away.normalize().multiplyScalar(1.3 * (1 - d / 4) + 0.3))
            e.v.lerp(wander, Math.min(1, dt * 1.5))
            e.at.addScaledVector(e.v, dt * (t - merelyAt < 1.5 ? 0.3 : 1))
            const fromWord = new THREE.Vector3(e.at.x - wordAt.x, 0, e.at.z - wordAt.z)
            if (fromWord.length() > 12) e.at.set(wordAt.x, 0, wordAt.z).addScaledVector(fromWord.setLength(12), 1)
            const db = Math.hypot(e.at.x, e.at.z)
            if (db > BOUND - 1) e.at.multiplyScalar((BOUND - 1) / db)
            e.b.position.set(e.at.x, 0.05 + Math.sin(t * 1.6 + e.seed) * 0.12 + (t - merelyAt < 2.2 ? word.position.y : 0), e.at.z)
            e.b.rotation.set(Math.sin(t * 0.8 + e.seed) * 0.2, t * 0.3 + e.seed, Math.sin(t * 1.2 + e.seed) * 0.25)
            if (!carrying && t - merelyAt > 2.2 && d < 1.5) {
              e.state = 'carried'
              carrying = e
              tick()
            }
          } else if (e.state === 'carried') {
            e.b.position.set(me.x, head + 0.95 + Math.sin(t * 5) * 0.05, me.z)
            e.b.rotation.set(0, facing, 0)
            const gap = slots.find((sl) => !sl.filled && Math.hypot(me.x - wordAt.x - sl.x, me.z - wordAt.z) < 1.7)
            if (gap) {
              gap.filled = true
              e.state = 'placed'
              word.remove(gap.block)
              e.b.position.set(gap.x, 0, 0)
              e.b.rotation.set(0, 0, 0)
              word.add(e.b)
              word.children.sort((a, b) => a.position.x - b.position.x)
              carrying = null
              tick()
              if (es.every((x) => x.state === 'placed')) {
                spelledAt = t
                ;[0, 4, 7].forEach((n, j) => window.setTimeout(() => pianoNote(n + 9), 200 + j * 110))
              }
            }
          }
        }
        // The buoy rocks on the swell, and harder when you bump it.
        const dx = me.x - buoyAt.x
        const dz = me.z - buoyAt.z
        if (buoy.visible && Math.hypot(dx, dz) < 1.1) bump(-dx, -dz)
        bob.vx += (-bob.ax * 9 - bob.vx * 1.6) * dt
        bob.vz += (-bob.az * 9 - bob.vz * 1.6) * dt
        bob.ax += bob.vx * dt
        bob.az += bob.vz * dt
        buoy.position.set(buoyAt.x, -0.55 + Math.sin(t * 1.7) * 0.12, buoyAt.z)
        buoy.rotation.set(bob.ax + Math.sin(t * 1.3) * 0.06, 0, bob.az + Math.cos(t * 1.1) * 0.06)
        counter.visible = bob.hits > 0
        counter.position.set(buoyAt.x, 3, buoyAt.z)
        for (let i = said.length - 1; i >= 0; i--) {
          const b = said[i]
          const k = t - b.at
          b.s.position.y = 2.3 + k * 0.9
          b.s.material.opacity = Math.max(0, 1 - k / 1.6)
          if (k > 1.6) {
            g.remove(b.s)
            b.s.material.map?.dispose()
            b.s.material.dispose()
            said.splice(i, 1)
          }
        }
      }
      prev.copy(me)
    },
    goal: () => sea.picked !== null && spelledAt >= 0,
    timeout: 200,
    get portal() {
      return merelyAt >= 0 ? new THREE.Vector3(wordAt.x - 6, 0, wordAt.z - 2) : new THREE.Vector3(0, 0, -14)
    },
    portalFacing: 0,
    hint: (me) => {
      if (surfacedAt < 0) return me
      if (sea.picked === null) {
        let best = pools[0]
        for (const p of pools) if (p.at.distanceTo(me) < best.at.distanceTo(me)) best = p
        return best.at
      }
      if (merelyAt < 0) return me
      if (carrying) {
        const sl = slots.find((s) => !s.filled)
        return sl ? slotWorld(sl) : null
      }
      const e = es.find((x) => x.state === 'adrift')
      if (e) return e.at.clone()
      return Math.hypot(me.x - buoyAt.x, me.z - buoyAt.z) > 4 && bob.hits < 3 ? buoyAt.clone() : null
    },
    clicks,
  }
}
