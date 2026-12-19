import * as T from "three";
import { createRenderer } from "@/city/renderer";
import { highway, vectorPath } from "@/city/transport";
export type Progress = {
  x: number;
  z: number;
  yaw: number;
  car: boolean;
  stage: number;
};
export const initial: Progress = { x: 1490, z: 0, yaw: 0, car: true, stage: 0 };
export const gates = [1720, 2080, 2530, 3010, 3350];
export const status = {
  speed: 0,
  hp: 100,
  enemy: 3,
  range: 230,
  side: 0,
  stage: 0,
  hit: false,
  shoot: false,
  car: true,
  ready: false,
  flat: false,
};
const clamp = T.MathUtils.clamp;
function models() {
  const car = new T.Group(),
    enemy = new T.Group();
  function part(
    group: T.Group,
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    lit = false,
  ) {
    const material = lit
      ? new T.MeshBasicMaterial({ color })
      : new T.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.35 });
    if (lit) material.color.multiplyScalar(3);
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  }
  const black = 0x161522,
    red = 0xff2910;
  part(car, black, 0, 0.65, 0, 3.5, 0.85, 7);
  part(car, 0x6a2633, 0, 1.1, 0, 3.64, 0.52, 6.96);
  part(car, 0x211d36, 0, 1.5, -0.1, 2.85, 0.68, 3.5);
  part(car, 0x643342, 0, 1.91, -0.11, 2.62, 0.17, 2.8);
  part(car, black, 0, 1.65, 1.7, 2.72, 0.15, 1.45).rotation.x = 0.49;
  for (let j = 0; j < 5; j++)
    part(car, 0x564459, 0, 1.94 - j * 0.116, 1.18 + j * 0.22, 2.8, 0.055, 0.1);
  part(car, black, 0, 1.1, 3.52, 3.68, 0.57, 0.16);
  part(car, red, 0, 1.15, 3.62, 3.62, 0.087, 0.08, true);
  part(car, 0xfcd699, 0, 0.61, 3.52, 0.68, 0.25, 0.05, true);
  part(car, black, 0, 1.72, 3.18, 3.88, 0.1, 0.52);
  for (const i of [-1, 1]) {
    part(car, black, i, 1.48, 3.2, 0.11, 0.46, 0.25);
    part(car, red, 1.25 * i, 0.975, 3.63, 1.02, 0.08, 0.08, true);
    part(car, 0x40cfff, i * 1.26, 0.45, 3.54, 0.44, 0.13, 0.16, true);
    part(car, red, i * 1.82, 0.64, 0, 0.07, 0.08, 6.35, true);
    for (const j of [-1, 1]) {
      const tire = new T.Mesh(
        new T.CylinderGeometry(0.67, 0.67, 0.56, 22),
        new T.MeshStandardMaterial({ color: 0x111021 }),
      );
      tire.rotation.z = Math.PI / 2;
      tire.position.set(i * 1.62, 0.67, j * 2.31);
      car.add(tire);
    }
    part(enemy, black, i * 2, 0, 0, 2.5, 0.46, 1);
    part(enemy, 0xff2211, i * 2.7, 0, 0, 0.4, 0.8, 1.3, true);
    part(enemy, 0xff3c11, i * 2.55, -0.58, 0, 1.14, 0.09, 1.31, true);
  }
  part(enemy, 0x433857, 0, 0, 0, 2.63, 1.6, 2.1);
  part(enemy, red, 0, 0, 1.1, 1.6, 0.43, 0.2, true);
  const gate = new T.Group();
  for (const side of [-1, 1]) {
    part(gate, 0x28fce5, side * 13, 6, 0, 0.35, 12, 0.55, true);
    part(gate, 0x28fce5, side * 1.45, 9.3, 0, 3.4, 0.36, 0.5, true).rotation.z =
      side * 0.47;
  }
  part(gate, 0x28fce5, 0, 12, 0, 26, 0.35, 0.55, true);
  part(gate, 0x28fce5, 0, 0.1, 0, 26, 0.15, 0.5, true);
  return { car, enemy, gate };
}
async function view(canvas: HTMLCanvasElement, signal: AbortSignal) {
  if (
    !canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
    })
  )
    return flatView(canvas);
  const renderer = await createRenderer(canvas, signal);
  const path = vectorPath(highway),
    length = path.getLength();
  const camera = new T.PerspectiveCamera(65, 1, 0.23, 9800),
    { car, enemy, gate } = models();
  const light = new T.DirectionalLight(0xffb091, 3);
  light.position.set(-8, 12, -5);
  renderer.scene.add(
    car,
    enemy,
    gate,
    new T.HemisphereLight(0x9accff, 0xff3409, 2.1),
    light,
  );
  function pose(d: number, z: number, h: number) {
    const t = d / length,
      p = path.getPointAt(t),
      v = path.getTangentAt(t);
    p.y = 43.13 + h;
    return p.addScaledVector(new T.Vector3(-v.z, 0, v.x), z);
  }
  return {
    flat: false,
    dispose() {
      for (const group of [car, enemy, gate])
        group.traverse((o) => {
          if (o instanceof T.Mesh) {
            o.geometry.dispose();
            o.material.dispose();
          }
        });
      renderer.dispose();
    },
    draw(p: Progress, h: typeof status, t: number) {
      if (!renderer.ready()) return;
      const a = p.car;
      car.visible = a;
      car.position.copy(pose(p.x, p.z, 0));
      car.lookAt(pose(p.x - 3, p.z - p.yaw, 0));
      gate.visible = h.enemy === 0;
      gate.position.copy(pose(p.x + h.range, 0, 0));
      gate.lookAt(pose(p.x + h.range - 4, 0, 0));
      enemy.visible = h.enemy > 0;
      enemy.position.copy(
        pose(p.x + h.range, h.side, 4.4 + Math.sin(t * 3) * 0.44),
      );
      enemy.lookAt(pose(p.x + h.range - 4, h.side, 4));
      camera.aspect = canvas.clientWidth / canvas.clientHeight;
      camera.fov = (a ? 62 : 73) + h.speed / 24;
      camera.updateProjectionMatrix();
      camera.position.copy(
        pose(
          p.x - (a ? 12 : 0),
          p.z,
          a ? 5.4 : 2.7 + Math.sin(t * 10) * h.speed * 0.004,
        ),
      );
      camera.lookAt(pose(p.x + 24, p.z + p.yaw * 2, a ? 1.6 : 3.1));
      camera.updateMatrixWorld();
      renderer.render(
        camera,
        120,
        t,
        { grid: false, traffic: true, roads: false },
        true,
      );
    },
  };
}
function flatView(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  return {
    flat: true,
    dispose() {},
    draw(p: Progress, h: typeof status, t: number) {
      const w = (canvas.width = canvas.clientWidth),
        b = (canvas.height = canvas.clientHeight);
      const line = (
        color: string,
        x: number,
        y: number,
        u: number,
        v: number,
        size: number,
      ) => {
        c.strokeStyle = color;
        c.lineWidth = size;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(u, v);
        c.stroke();
      };
      c.translate(w / 2, b * 0.46);
      c.fillStyle = "#121224";
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(-2 * w, b);
      c.lineTo(2 * w, b);
      c.fill();
      for (let i = -2; i <= 2; i++) {
        c.setLineDash(i % 2 ? [30, 22] : []);
        c.lineDashOffset = p.x * 3;
        line(i % 2 ? "#97adcb" : "#f64", 0, 0, (i * 7 - p.z) * b * 0.13, b, 4);
      }
      const k = b / Math.max(h.range, 8);
      if (h.enemy) {
        c.fillStyle = "#ff3423";
        c.fillRect(
          k * (h.side - p.z - 3),
          k * 1 + Math.sin(t * 3) * 5,
          6 * k,
          k * 0.8,
        );
      }
      if (p.car) {
        c.fillStyle = "#271d2a";
        c.fillRect(-95, b * 0.32, 190, 65);
        c.fillRect(-70, b * 0.32 - 26, 140, 40);
        c.fillStyle = "red";
        c.fillRect(-93, b * 0.32 + 15, 186, 7);
      }
    },
  };
}
export async function play(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  p: Progress,
  keys: Set<string>,
  paused: () => boolean,
  update: (h: typeof status) => void,
  save: () => void,
) {
  const scene = await view(canvas, signal);
  if (signal.aborted) {
    scene.dispose();
    return;
  }
  const h = {
    ...status,
    ready: true,
    flat: scene.flat,
    stage: p.stage,
    car: p.car,
    enemy: 3 + p.stage,
  };
  let time = 0,
    shot = -1,
    damage = -2,
    last = performance.now(),
    v = 0,
    frame = 0,
    draw = 0;
  const key = (...codes: string[]) => codes.some((code) => keys.has(code));
  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused() || h.hp <= 0 || p.stage >= 5) return;
    time += dt;
    if (keys.delete("KeyE")) {
      p.car = !p.car;
      v = 0;
    }
    const move = +key("KeyW", "ArrowUp") - +key("KeyS", "ArrowDown"),
      turn = +key("KeyD", "ArrowRight") - +key("KeyA", "ArrowLeft");
    v = T.MathUtils.damp(
      v,
      move * (p.car ? (key("ShiftLeft", "ShiftRight") ? 90 : 55) : 12),
      p.car ? 2 : 9,
      dt,
    );
    p.yaw = T.MathUtils.damp(p.yaw, turn, 8, dt);
    p.z = clamp(p.z + p.yaw * dt * (p.car ? 16 : 9), -11, 11);
    const gate = gates[p.stage];
    p.x = clamp(p.x + v * dt, 1350, gate - (h.enemy ? 20 : 0));
    if (p.x >= gate - 20 && h.enemy && v > 0) v = 0;
    h.speed = Math.round(Math.abs(v) * 3.6);
    h.car = p.car;
    h.range = gate - p.x;
    h.side = 6 * Math.sin(time * 0.95 + p.stage);
    h.stage = p.stage;
    if (key("Space") && time - shot > 0.17) {
      shot = time;
      if (h.enemy && h.range < 155 && Math.abs(h.side - p.z) < 4.6) h.enemy--;
    }
    if (h.enemy && h.range < 100 && time - damage > 1.6) {
      damage = time;
      h.hp = Math.max(0, h.hp - 10);
    }
    h.hit = time - damage < 0.23;
    h.shoot = time - shot < 0.09;
    if (p.x >= gate) {
      p.stage++;
      h.stage = p.stage;
      h.hp = 100;
      h.enemy = 3 + p.stage;
      if (p.stage === 5) h.enemy = 0;
      save();
    }
    scene.draw(p, h, time);
    if (now - draw > 32 || h.hp <= 0 || p.stage === 5) {
      update({ ...h });
      draw = now;
    }
  }
  frame = requestAnimationFrame(tick);
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(frame);
      scene.dispose();
    },
    { once: true },
  );
}
