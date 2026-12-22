import {
  BoxGeometry, CanvasTexture, Color, DirectionalLight, Fog, Group, HemisphereLight, Mesh,
  MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, RepeatWrapping, Scene,
  SRGBColorSpace, WebGLRenderer,
} from 'three';
import type { ChassisSpec, SceneSpec, SimView } from '../types';

const SKY = 0xd9d4c7;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Phase 0 view: flat ground, solid boxes, and one box standing in for the mech. */
export class View {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(60, 1, 0.5, 1200);
  private readonly sun = new DirectionalLight(0xfff1d8, 2.4);
  private readonly mech = new Group();

  constructor(canvas: HTMLCanvasElement, sceneSpec: SceneSpec, chassis: ChassisSpec) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    // Reset by hand each frame. The automatic reset would drop the shadow pass from the counts.
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color(SKY);
    this.scene.fog = new Fog(SKY, 200, 700);
    this.scene.add(new HemisphereLight(0xf4f1ea, 0x8a7f70, 1.6));

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.1;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -90;
    cam.right = cam.top = 90;
    cam.far = 300;
    this.scene.add(this.sun, this.sun.target);

    const { size, cells, heights } = sceneSpec.terrain;
    const surface = new PlaneGeometry(size, size, cells, cells);
    surface.rotateX(-Math.PI / 2);
    const at = surface.getAttribute('position');
    // PlaneGeometry runs row by row, the height map column by column.
    for (let i = 0; i < at.count; i++) {
      const col = i % (cells + 1);
      at.setY(i, heights[col * (cells + 1) + Math.floor(i / (cells + 1))] ?? 0);
    }
    surface.computeVertexNormals();
    const ground = new Mesh(surface, new MeshLambertMaterial({ map: this.gridTexture(size / 10) }));
    ground.receiveShadow = true;
    this.scene.add(ground);

    const solid = new MeshLambertMaterial({ color: 0x8d8d8a });
    for (const b of sceneSpec.boxes) {
      const mesh = this.box(b.half.x * 2, b.half.y * 2, b.half.z * 2, solid);
      mesh.position.set(b.center.x, b.center.y, b.center.z);
      mesh.rotation.y = b.yaw;
      this.scene.add(mesh);
    }

    const width = chassis.radius * 2;
    const body = this.box(width, chassis.height, width, new MeshLambertMaterial({ color: 0x4f7f78 }));
    body.position.y = chassis.height / 2;
    // A block on top, jutting out over the front, so its facing is readable from behind.
    const nose = this.box(width * 0.4, 1, width * 0.9, new MeshLambertMaterial({ color: 0xe8c15a }));
    nose.position.set(0, chassis.height + 0.5, -chassis.radius);
    this.mech.add(body, nose);
    this.scene.add(this.mech);
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.renderer.setPixelRatio(Math.min(pixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  render(state: SimView, alpha: number): void {
    const m = state.mechs[0];
    if (!m) return;
    const from = m.prevPose;
    const to = m.pose;
    const x = lerp(from.position.x, to.position.x, alpha);
    const y = lerp(from.position.y, to.position.y, alpha);
    const z = lerp(from.position.z, to.position.z, alpha);
    // legYaw is never wrapped, so a plain lerp can't spin the long way round.
    const yaw = lerp(from.legYaw, to.legYaw, alpha);
    this.mech.position.set(x, y, z);
    this.mech.rotation.y = yaw;

    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    this.camera.position.set(x + sin * 30, y + 18, z + cos * 30);
    this.camera.lookAt(x - sin * 12, y + 6, z - cos * 12);
    this.sun.position.set(x + 60, y + 110, z + 45);
    this.sun.target.position.set(x, y, z);

    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
  }

  /** One square per tile, so speed is readable against the ground. */
  private gridTexture(tiles: number): CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const g = canvas.getContext('2d');
    if (g) {
      g.fillStyle = '#7d766a';
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = '#b8b0a0';
      g.fillRect(3, 3, 250, 250);
    }
    const texture = new CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(tiles, tiles);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return texture;
  }

  private box(w: number, h: number, d: number, material: MeshLambertMaterial): Mesh {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}
