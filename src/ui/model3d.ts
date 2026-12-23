import { Box3, DirectionalLight, Group, HemisphereLight, Mesh, NeutralToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, Vector3, WebGLRenderer } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const FOV = 26;
const REST = { yaw: -0.5, pitch: 0.2 };

/** Put a model in `host` and let the reader turn it. Resolves to a function that removes it; rejects when it cannot be shown. */
export async function showModel(host: HTMLElement, url: string, calm: boolean, onLost: () => void) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
  const cv = renderer.domElement;
  let gone = false;
  let raf = 0;
  const free = () => {
    if (gone) return;
    gone = true;
    cancelAnimationFrame(raf);
    size.disconnect();
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      [o.material].flat().forEach((m) => m.dispose());
    });
    scene.environment?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    cv.remove();
  };
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  const size = new ResizeObserver(() => fit());
  let reach = { h: 1, r: 1 };
  const yaw = { at: calm ? REST.yaw : REST.yaw - Math.PI * 1.6, to: REST.yaw };
  const pitch = { at: REST.pitch, to: REST.pitch };
  let grow = calm ? 1 : 0;
  let last = 0;

  const draw = (now: number) => {
    raf = 0;
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const k = calm ? 1 : 1 - Math.exp(-dt * 5);
    yaw.at += (yaw.to - yaw.at) * k;
    pitch.at += (pitch.to - pitch.at) * k;
    grow = Math.min(1, grow + dt / 0.5);
    stand.rotation.y = yaw.at;
    stand.scale.setScalar(0.4 + 0.6 * (1 - (1 - grow) ** 3));
    const tan = Math.tan((FOV * Math.PI) / 360);
    const dist = (Math.max(reach.h / 2, reach.r / camera.aspect) / tan) * 1.16 + reach.r;
    camera.position.set(0, reach.h / 2 + Math.sin(pitch.at) * dist, Math.cos(pitch.at) * dist);
    camera.lookAt(0, reach.h / 2, 0);
    renderer.render(scene, camera);
    if (grow < 1 || Math.abs(yaw.to - yaw.at) + Math.abs(pitch.to - pitch.at) > 0.002) wake();
    else last = 0;
  };
  const wake = () => {
    if (!raf && !gone) raf = requestAnimationFrame(draw);
  };
  const fit = () => {
    const [w, h] = [Math.max(1, host.clientWidth), Math.max(1, host.clientHeight)];
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wake();
  };
  const stand = new Group();
  scene.add(stand);

  try {
    const { scene: model } = await new GLTFLoader().loadAsync(url);
    model.traverse((o) => {
      if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
    });
    const box = new Box3().setFromObject(model);
    const [mid, dim] = [box.getCenter(new Vector3()), box.getSize(new Vector3())];
    const s = 2 / Math.max(dim.x, dim.y, dim.z);
    model.scale.setScalar(s);
    model.position.set(-mid.x * s, -box.min.y * s, -mid.z * s);
    stand.add(model);
    reach = { h: dim.y * s, r: (Math.max(dim.x, dim.z) / 2) * s };

    renderer.toneMapping = NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    const env = new PMREMGenerator(renderer);
    scene.environment = env.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.45;
    env.dispose();
    scene.add(new HemisphereLight("#dcefff", "#e6c49a", 1.1));
    const sun = new DirectionalLight("#fff0d6", 2.6);
    sun.position.set(-3, 5, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 5;
    sun.shadow.normalBias = 0.02;
    Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 14 });
    scene.add(sun);
    const floor = new Mesh(new PlaneGeometry(12, 12), new ShadowMaterial({ color: "#1c2940", opacity: 0.24 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
  } catch (e) {
    free();
    throw e;
  }

  const turn = (dx: number, dy: number) => {
    yaw.to += dx;
    pitch.to = Math.max(-0.5, Math.min(1.2, pitch.to + dy));
    wake();
  };
  let held: { x: number; y: number } | null = null;
  cv.addEventListener("pointerdown", (e) => {
    held = { x: e.clientX, y: e.clientY };
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", (e) => {
    if (!held) return;
    turn((e.clientX - held.x) * 0.012, (e.clientY - held.y) * 0.008);
    held = { x: e.clientX, y: e.clientY };
  });
  for (const type of ["pointerup", "pointercancel"] as const) cv.addEventListener(type, () => (held = null));
  // Arrow keys also browse words, so a focused model keeps them.
  cv.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: [-0.4, 0], ArrowRight: [0.4, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    turn(step[0], step[1]);
  });
  cv.addEventListener("webglcontextlost", () => !gone && onLost());
  host.appendChild(cv);
  size.observe(host);
  fit();
  return { cv, free };
}
