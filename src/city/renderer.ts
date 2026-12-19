import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  Camera,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  MirroredRepeatWrapping,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import { City, lightExtent } from './geometry'
import { makeTransport } from './transport'
import { makeLandmarks } from './landmarks'
import { makeBlocks } from './blocks'
import { makeTrails, makeNoise } from './traffic'
import * as shaders from './shaders'

export type Effects = { traffic: boolean; roads: boolean; grid: boolean }
export type CityRenderer = Awaited<ReturnType<typeof createRenderer>>

export async function createRenderer(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const loader = new TextureLoader()
  const [atlas, signs, panorama] = await Promise.all(
    ['/city/metals.webp','/city/ads.webp','/city/horizon.webp'].map((url) => loader.loadAsync(url)),
  )
  signal.throwIfAborted()
  const context = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  })
  if (!context) throw new Error('WebGL 2 unavailable')
  const renderer = new WebGLRenderer({ canvas, context, alpha: false, antialias: false })
  const gl = context
  const debug = gl.getExtension('WEBGL_debug_renderer_info')
  const software = !!debug && /swiftshader|llvmpipe|software/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL))
  const scene = new Scene(),
    floor = new Group()
  const city = new City()
  makeTransport(city)
  makeLandmarks(city)
  makeBlocks(city)
  const spill = new CanvasTexture(city.lightMap.canvas)
  spill.flipY = false
  const trails = makeTrails(city),
    ripple = makeNoise(city)
  panorama.wrapS = MirroredRepeatWrapping
  atlas.anisotropy = software ? 1 : 4

  const mirror = new WebGLRenderTarget(1, 1)
  const main = new WebGLRenderTarget(1, 1, { samples: 4 })
  const blur = Array.from({ length: 5 }, () => new WebGLRenderTarget(1, 1, { depthBuffer: false }))
  const uniforms = {
    atlas: { value: atlas },
    signs: { value: signs },
    panorama: { value: panorama },
    lightMap: { value: spill },
    lightSize: { value: lightExtent },
    trails: { value: trails },
    ripple: { value: ripple },
    reflection: { value: mirror.texture },
    screen: { value: new Vector2() },
    lampScale: { value: 1 },
    radius: { value: 1 },
    clockTime: { value: 0 },
    elevation: { value: 0 },
    roadsVisible: { value: 0 },
  }

  function material(fragmentShader: string) {
    return new ShaderMaterial({ uniforms, vertexShader: shaders.vertex, fragmentShader })
  }
  const cityMesh = new Mesh(city.walls.geometry(software), material(shaders.masonry))
  const roadMesh = new Mesh(city.roads.geometry(), material(shaders.roads))
  roadMesh.material.side = DoubleSide
  const river = new Mesh(city.river.geometry(), material(shaders.water))
  const ground = new Mesh(new PlaneGeometry(11000, 11000, 64, 64).rotateX(-Math.PI / 2), material(shaders.ground))
  const sky = new Mesh(
    new CylinderGeometry(5400, 5400, 5700, 64, 1, true),
    new ShaderMaterial({
      uniforms,
      side: BackSide,
      vertexShader: `
      varying vec2 uvSky;
      void main(){
        uvSky = vec2(uv.x*3.+.5,uv.y*1.88-.52);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
      fragmentShader: shaders.sky,
    }),
  )
  const buffer = new InterleavedBuffer(new Float32Array(city.lamps), 8)
  const lamps = new BufferGeometry()
  lamps.setAttribute('position', new InterleavedBufferAttribute(buffer, 3, 0))
  lamps.setAttribute('tint', new InterleavedBufferAttribute(buffer, 3, 3))
  lamps.setAttribute('uv', new InterleavedBufferAttribute(buffer, 2, 6))
  lamps.setAttribute('kind', new InterleavedBufferAttribute(buffer, 1, 6))
  const lights = new Points(
    lamps,
    new ShaderMaterial({
      uniforms,
      vertexShader: shaders.vertex,
      fragmentShader: shaders.lights,
      defines: { LIGHTS: 1 },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
  )
  sky.renderOrder = 5
  cityMesh.renderOrder = 0
  roadMesh.renderOrder = 1
  river.renderOrder = 2
  ground.renderOrder = 3
  floor.add(ground, river)
  scene.add(cityMesh, roadMesh, floor, sky, lights)

  const plane = new PlaneGeometry(2, 2)
  const flat = new Camera(),
    reflected = new PerspectiveCamera(),
    direction = new Vector3()
  const filter = new Mesh(
    plane,
    new ShaderMaterial({
      uniforms: { source: { value: main.texture }, delta: { value: new Vector2() }, first: { value: true } },
      vertexShader: shaders.quad,
      fragmentShader: shaders.bloom,
      depthWrite: false,
      depthTest: false,
    }),
  )
  const output = new Mesh(
    plane,
    new ShaderMaterial({
      uniforms: {
        source: { value: main.texture },
        grid: { value: 0 },
        ...Object.fromEntries(blur.map((m, i) => ['b' + i, { value: m.texture }])),
      },
      vertexShader: shaders.quad,
      fragmentShader: shaders.composite,
      depthWrite: false,
      depthTest: false,
    }),
  )
  filter.frustumCulled = output.frustumCulled = false
  let fence: WebGLSync | null = null
  let reflectionPose: Matrix4 | null = null

  function ready() {
    if (!fence) return true
    if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return false
    gl.deleteSync(fence)
    fence = null
    return true
  }

  function resize(moving: boolean, animate: boolean) {
    const area = canvas.clientWidth * canvas.clientHeight
    const cap = !software ? 2500000 : moving ? 268000 : animate ? 482000 : 2500000
    const scale = Math.min(window.devicePixelRatio, 2, Math.sqrt(cap / area))
    const width = Math.max(1, Math.round(canvas.clientWidth * scale))
    const height = Math.max(1, Math.round(canvas.clientHeight * scale))
    const samples = software && (moving || animate) ? 0 : 4
    if (main.width === width && main.height === height && main.samples === samples) return
    reflectionPose = null
    renderer.setSize(width, height, false)
    if (main.samples !== samples) main.dispose()
    main.samples = samples
    main.setSize(width, height)
    mirror.setSize(Math.ceil(width * 0.46), Math.ceil(height * 0.46))
    uniforms.screen.value.set(width, height)
    blur.forEach((m, i) => m.setSize(Math.ceil(width / 2 ** (i + 1)), Math.ceil(height / 2 ** (i + 1))))
  }

  function render(camera: PerspectiveCamera, radius: number, time: number, effects: Effects, moving = false) {
    resize(moving, effects.traffic)
    camera.getWorldDirection(direction)
    uniforms.elevation.value = Math.max(0, (-direction.y - 0.79) / 0.21)
    uniforms.radius.value = radius
    uniforms.clockTime.value = time
    uniforms.roadsVisible.value = +effects.roads
    output.material.uniforms.grid.value = +effects.grid
    const draft = moving && software
    cityMesh.geometry.setDrawRange(0, draft ? cityMesh.geometry.userData.draftCount : Infinity)

    // Reflect the view across the horizontal canal plane, then distort the reflected image on the water.
    if (!draft && (!software || !effects.traffic || !reflectionPose?.equals(camera.matrixWorld))) {
      reflected.copy(camera)
      reflected.position.y = -camera.position.y
      direction.y *= -1
      reflected.lookAt(direction.add(reflected.position))
      floor.visible = false
      uniforms.lampScale.value = camera.projectionMatrix.elements[5] * mirror.height * 0.5
      renderer.setRenderTarget(mirror)
      renderer.render(scene, reflected)
      if (software) reflectionPose = camera.matrixWorld.clone()
    }
    floor.visible = true
    uniforms.lampScale.value = camera.projectionMatrix.elements[5] * main.height * 0.5
    renderer.setRenderTarget(main)
    renderer.render(scene, camera)

    // Diffuse bright pixels over five spatial scales, preserving detail in the original image.
    const opt = filter.material.uniforms
    blur.forEach((target, i) => {
      const input = i ? blur[i - 1] : main
      const step = i ? 0.81 : 0.51
      opt.source.value = input.texture
      opt.delta.value.set(step / input.width, step / input.height)
      opt.first.value = i === 0
      renderer.setRenderTarget(target)
      renderer.render(filter, flat)
    })
    renderer.setRenderTarget(null)
    renderer.render(output, flat)
    // Do not queue intermediate camera poses faster than a software adapter can draw them.
    if (software) {
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      gl.flush()
    }
  }

  function dispose() {
    gl.deleteSync(fence)
    for (const obj of [sky, lights, cityMesh, roadMesh, ground, river, filter, output]) {
      obj.material.dispose()
      obj.geometry.dispose()
    }
    for (const t of [main, mirror, ...blur, atlas, signs, panorama, spill, trails, ripple]) t.dispose()
    renderer.dispose()
  }

  return { scene, render, dispose, software, ready, rooftops: city.rooftops }
}
