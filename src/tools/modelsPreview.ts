/// <reference types="vite/client" />
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface ModelEntry {
  name: string;
  file: string;
  url: string;
  relPath: string;
  size: number;
  mtime: number;
  category: string;
}

interface ModelStats {
  meshes: number;
  triangles: number;
  vertices: number;
  dims: string;
  materials: { name: string; color: string; roughness?: number; metalness?: number }[];
  nodes: { name: string; depth: number; isMesh: boolean }[];
}

type LightPreset = 'studio' | 'bright' | 'dark';

const CATEGORY_ORDER = ['Tất cả', 'Characters', 'Enemies', 'Props', 'Weapons', 'VFX', 'World'];

function classifyModel(entry: Omit<ModelEntry, 'category'>): string {
  const p = entry.relPath.toLowerCase();
  if (p.startsWith('vfx/') || p.includes('vfx_')) return 'VFX';
  if (p.startsWith('player')) return 'Characters';
  if (p.startsWith('enemy_') || p.startsWith('boss_')) return 'Enemies';
  if (p.startsWith('weapon_')) return 'Weapons';
  if (p.startsWith('prop_')) return 'Props';
  return 'World';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        for (const value of Object.values(m)) {
          if (value instanceof THREE.Texture) {
            value.dispose();
          }
        }
        m.dispose();
      }
    }
  });
}

function computeStats(root: THREE.Object3D): ModelStats {
  let meshes = 0;
  let triangles = 0;
  let vertices = 0;
  const matMap = new Map<string, { name: string; color: string; roughness?: number; metalness?: number }>();
  const nodes: { name: string; depth: number; isMesh: boolean }[] = [];

  const visit = (obj: THREE.Object3D, depth: number) => {
    if (depth > 0) {
      nodes.push({
        name: obj.name || `(${obj.type})`,
        depth: depth - 1,
        isMesh: obj instanceof THREE.Mesh,
      });
    }
    if (obj instanceof THREE.Mesh) {
      meshes += 1;
      const geo = obj.geometry;
      const pos = geo.getAttribute('position');
      if (pos) vertices += pos.count;
      if (geo.index) {
        triangles += Math.round(geo.index.count / 3);
      } else if (pos) {
        triangles += Math.round(pos.count / 3);
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        const key = mat.uuid;
        if (!matMap.has(key)) {
          let color = '#888888';
          let roughness: number | undefined;
          let metalness: number | undefined;
          if (mat instanceof THREE.MeshStandardMaterial || mat instanceof THREE.MeshPhysicalMaterial) {
            color = `#${mat.color.getHexString()}`;
            roughness = mat.roughness;
            metalness = mat.metalness;
          } else if ('color' in mat && mat.color instanceof THREE.Color) {
            color = `#${mat.color.getHexString()}`;
          }
          matMap.set(key, {
            name: mat.name || mat.type,
            color,
            roughness,
            metalness,
          });
        }
      }
    }
    for (const child of obj.children) {
      visit(child, depth + 1);
    }
  };

  visit(root, 0);

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const dims =
    Number.isFinite(size.x) && (size.x > 0 || size.y > 0 || size.z > 0)
      ? `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`
      : '-';

  return {
    meshes,
    triangles,
    vertices,
    dims,
    materials: Array.from(matMap.values()),
    nodes,
  };
}

function fitModelToOrigin(model: THREE.Object3D): { box: THREE.Box3; size: THREE.Vector3; radius: number } {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  if (Number.isFinite(center.x)) {
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;
  }

  model.updateMatrixWorld(true);
  const adjustedBox = new THREE.Box3().setFromObject(model);
  const sphere = new THREE.Sphere();
  adjustedBox.getBoundingSphere(sphere);
  return {
    box: adjustedBox,
    size,
    radius: Math.max(sphere.radius, 0.25),
  };
}

class ThumbnailRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private loader = new GLTFLoader();
  private cache = new Map<string, { dataUrl: string; tris: number; dims: string }>();
  private queue: { entry: ModelEntry; onDone: (res: { dataUrl: string; tris: number; dims: string }) => void }[] = [];
  private busy = false;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setSize(360, 270);
    this.renderer.setPixelRatio(1);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xffffff, 0x2a3142, 0.9);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.8);
    dir.position.set(4, 7, 5);
    this.scene.add(dir);

    this.camera = new THREE.PerspectiveCamera(36, 360 / 270, 0.02, 500);
  }

  clearCache(): void {
    this.cache.clear();
  }

  enqueue(entry: ModelEntry, onDone: (res: { dataUrl: string; tris: number; dims: string }) => void): void {
    const cached = this.cache.get(entry.relPath);
    if (cached) {
      onDone(cached);
      return;
    }
    this.queue.push({ entry, onDone });
    if (!this.busy) {
      void this.processNext();
    }
  }

  private async processNext(): Promise<void> {
    this.busy = true;
    while (this.queue.length > 0) {
      const job = this.queue.shift();
      if (!job) break;
      const { entry, onDone } = job;
      const cached = this.cache.get(entry.relPath);
      if (cached) {
        onDone(cached);
        continue;
      }

      try {
        const gltf = await this.loader.loadAsync(`${entry.url}?v=${entry.mtime}`);
        const root = gltf.scene;
        const stats = computeStats(root);
        const { box, radius } = fitModelToOrigin(root);
        const target = new THREE.Vector3();
        box.getCenter(target);

        const dist = radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov * 0.5)) * 1.18;
        this.camera.position.set(target.x + dist * 0.62, target.y + dist * 0.42, target.z + dist * 0.72);
        this.camera.near = Math.max(0.01, dist * 0.01);
        this.camera.far = Math.max(100, dist * 20);
        this.camera.updateProjectionMatrix();
        this.camera.lookAt(target);

        this.scene.add(root);
        this.renderer.render(this.scene, this.camera);
        const dataUrl = this.renderer.domElement.toDataURL('image/png');
        this.scene.remove(root);
        disposeObject(root);

        const result = { dataUrl, tris: stats.triangles, dims: stats.dims };
        this.cache.set(entry.relPath, result);
        onDone(result);
      } catch (err) {
        console.warn('Thumbnail load failed:', entry.url, err);
      }

      await new Promise((r) => setTimeout(r, 8));
    }
    this.busy = false;
  }
}

class ModelInspector {
  private canvas: HTMLCanvasElement;
  private wrap: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private loader = new GLTFLoader();
  private grid: THREE.GridHelper;
  private axes: THREE.AxesHelper;
  private hemiLight: THREE.HemisphereLight;
  private dirLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private studioEnv: THREE.Texture;

  private currentModel: THREE.Object3D | null = null;
  private currentBBox: THREE.Box3Helper | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private animations: THREE.AnimationClip[] = [];
  private activeAction: THREE.AnimationAction | null = null;
  private animPlaying = true;
  private clock = new THREE.Clock();

  private wireframe = false;
  private showBBox = false;
  private defaultCamPos = new THREE.Vector3(3, 2, 3);
  private defaultTarget = new THREE.Vector3(0, 0.5, 0);
  private loadToken = 0;

  constructor(canvas: HTMLCanvasElement, wrap: HTMLElement) {
    this.canvas = canvas;
    this.wrap = wrap;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x141821);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.studioEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = this.studioEnv;

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.02, 500);
    this.camera.position.copy(this.defaultCamPos);

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 1.6;

    this.hemiLight = new THREE.HemisphereLight(0xffffff, 0x252b3b, 0.85);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xffffff, 1.8);
    this.dirLight.position.set(5, 9, 6);
    this.scene.add(this.dirLight);

    this.rimLight = new THREE.DirectionalLight(0x88ccff, 0.65);
    this.rimLight.position.set(-6, 4, -5);
    this.scene.add(this.rimLight);

    this.grid = new THREE.GridHelper(12, 24, 0x3b475e, 0x232a38);
    this.scene.add(this.grid);

    this.axes = new THREE.AxesHelper(1.2);
    this.scene.add(this.axes);

    const resizeObserver = new ResizeObserver(() => this.resize());
    resizeObserver.observe(this.wrap);
    this.resize();
    this.animate();
  }

  resize(): void {
    const w = this.wrap.clientWidth;
    const h = this.wrap.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const dt = this.clock.getDelta();
    if (this.mixer && this.animPlaying) {
      this.mixer.update(dt);
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled;
  }

  setGridVisible(visible: boolean): void {
    this.grid.visible = visible;
    this.axes.visible = visible;
  }

  setWireframe(enabled: boolean): void {
    this.wireframe = enabled;
    if (!this.currentModel) return;
    this.currentModel.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && 'wireframe' in m) {
            (m as THREE.MeshStandardMaterial).wireframe = enabled;
          }
        }
      }
    });
  }

  setBoundingBoxVisible(visible: boolean): void {
    this.showBBox = visible;
    if (this.currentBBox) {
      this.currentBBox.visible = visible;
    }
  }

  setLightPreset(preset: LightPreset): void {
    if (preset === 'studio') {
      this.scene.background = new THREE.Color(0x141821);
      this.scene.environment = this.studioEnv;
      this.hemiLight.intensity = 0.85;
      this.dirLight.intensity = 1.8;
      this.rimLight.intensity = 0.65;
      this.renderer.toneMappingExposure = 1.1;
    } else if (preset === 'bright') {
      this.scene.background = new THREE.Color(0x2d3748);
      this.scene.environment = this.studioEnv;
      this.hemiLight.intensity = 1.35;
      this.dirLight.intensity = 2.4;
      this.rimLight.intensity = 0.8;
      this.renderer.toneMappingExposure = 1.25;
    } else {
      this.scene.background = new THREE.Color(0x07080b);
      this.scene.environment = null;
      this.hemiLight.intensity = 0.2;
      this.dirLight.intensity = 0.45;
      this.rimLight.intensity = 0.25;
      this.renderer.toneMappingExposure = 1.3;
    }
  }

  resetCamera(): void {
    this.camera.position.copy(this.defaultCamPos);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  playAnimation(index: number): void {
    if (!this.mixer || index < 0 || index >= this.animations.length) return;
    this.activeAction?.stop();
    const clip = this.animations[index];
    this.activeAction = this.mixer.clipAction(clip);
    this.activeAction.reset().play();
    this.animPlaying = true;
  }

  toggleAnimation(): boolean {
    this.animPlaying = !this.animPlaying;
    return this.animPlaying;
  }

  async loadModel(
    entry: ModelEntry,
    bustCache = false
  ): Promise<{ stats: ModelStats; animations: THREE.AnimationClip[] }> {
    const token = ++this.loadToken;
    const url = bustCache ? `${entry.url}?t=${Date.now()}` : `${entry.url}?v=${entry.mtime}`;
    const gltf: GLTF = await this.loader.loadAsync(url);

    if (token !== this.loadToken) {
      disposeObject(gltf.scene);
      throw new Error('Cancelled');
    }

    if (this.currentModel) {
      this.scene.remove(this.currentModel);
      disposeObject(this.currentModel);
      this.currentModel = null;
    }
    if (this.currentBBox) {
      this.scene.remove(this.currentBBox);
      this.currentBBox.dispose();
      this.currentBBox = null;
    }
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
      this.activeAction = null;
    }

    const root = gltf.scene;
    const stats = computeStats(root);
    const { box, radius } = fitModelToOrigin(root);
    this.scene.add(root);
    this.currentModel = root;

    this.currentBBox = new THREE.Box3Helper(box, 0x38bdf8);
    this.currentBBox.visible = this.showBBox;
    this.scene.add(this.currentBBox);

    if (this.wireframe) {
      this.setWireframe(true);
    }

    const target = new THREE.Vector3();
    box.getCenter(target);
    const dist = (radius / Math.sin(THREE.MathUtils.degToRad(this.camera.fov * 0.5))) * 1.3;
    this.defaultTarget.copy(target);
    this.defaultCamPos.set(target.x + dist * 0.65, target.y + dist * 0.42, target.z + dist * 0.72);
    this.camera.near = Math.max(0.01, dist * 0.005);
    this.camera.far = Math.max(200, dist * 30);
    this.camera.updateProjectionMatrix();
    this.resetCamera();

    const gridScale = Math.max(0.5, Math.min(8, Math.ceil(radius * 2) / 3));
    this.grid.scale.setScalar(gridScale);
    this.axes.scale.setScalar(Math.max(0.4, radius * 0.6));

    this.animations = gltf.animations ?? [];
    if (this.animations.length > 0) {
      this.mixer = new THREE.AnimationMixer(root);
      this.playAnimation(0);
    }

    return { stats, animations: this.animations };
  }
}

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

async function bootstrap(): Promise<void> {
  const isLocalHost =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === '[::1]';
  if (!import.meta.env.DEV || !isLocalHost) {
    document.body.innerHTML = '';
    throw new Error('Model gallery preview is only available in local development.');
  }

  const modelCountEl = el<HTMLElement>('model-count');
  const searchInput = el<HTMLInputElement>('search-input');
  const categoryFiltersEl = el<HTMLElement>('category-filters');
  const galleryView = el<HTMLElement>('gallery-view');
  const galleryGrid = el<HTMLElement>('gallery-grid');
  const inspectorView = el<HTMLElement>('inspector-view');
  const sidebarList = el<HTMLElement>('sidebar-list');
  const viewportWrap = el<HTMLElement>('viewport-wrap');
  const viewportCanvas = el<HTMLCanvasElement>('viewport-canvas');
  const viewportLoading = el<HTMLElement>('viewport-loading');

  const btnModeGallery = el<HTMLButtonElement>('btn-mode-gallery');
  const btnModeInspector = el<HTMLButtonElement>('btn-mode-inspector');
  const btnRescan = el<HTMLButtonElement>('btn-rescan');
  const btnBack = el<HTMLButtonElement>('btn-back');
  const btnAutorotate = el<HTMLButtonElement>('btn-autorotate');
  const btnWireframe = el<HTMLButtonElement>('btn-wireframe');
  const btnGrid = el<HTMLButtonElement>('btn-grid');
  const btnBBox = el<HTMLButtonElement>('btn-bbox');
  const lightPreset = el<HTMLSelectElement>('light-preset');
  const btnResetCam = el<HTMLButtonElement>('btn-reset-cam');
  const btnReloadModel = el<HTMLButtonElement>('btn-reload-model');

  const infoTitle = el<HTMLElement>('info-title');
  const infoPath = el<HTMLElement>('info-path');
  const statSize = el<HTMLElement>('stat-size');
  const statTris = el<HTMLElement>('stat-tris');
  const statMeshes = el<HTMLElement>('stat-meshes');
  const statDims = el<HTMLElement>('stat-dims');
  const animSection = el<HTMLElement>('anim-section');
  const animSelect = el<HTMLSelectElement>('anim-select');
  const btnAnimToggle = el<HTMLButtonElement>('btn-anim-toggle');
  const matCount = el<HTMLElement>('mat-count');
  const matList = el<HTMLElement>('mat-list');
  const nodeCount = el<HTMLElement>('node-count');
  const nodeList = el<HTMLElement>('node-list');

  const thumbRenderer = new ThumbnailRenderer();
  const inspector = new ModelInspector(viewportCanvas, viewportWrap);

  let allModels: ModelEntry[] = [];
  let filteredModels: ModelEntry[] = [];
  let activeCategory = 'Tất cả';
  let searchQuery = '';
  let viewMode: 'gallery' | 'inspector' = 'gallery';
  let selectedModel: ModelEntry | null = null;
  let autoRotate = true;
  let wireframe = false;
  let showGrid = true;
  let showBBox = false;

  function setMode(mode: 'gallery' | 'inspector'): void {
    viewMode = mode;
    btnModeGallery.classList.toggle('active', mode === 'gallery');
    btnModeInspector.classList.toggle('active', mode === 'inspector');
    galleryView.style.display = mode === 'gallery' ? 'block' : 'none';
    inspectorView.classList.toggle('visible', mode === 'inspector');

    if (mode === 'inspector') {
      inspector.resize();
      if (!selectedModel && filteredModels.length > 0) {
        void openInspector(filteredModels[0]);
      } else if (selectedModel) {
        renderSidebar();
      }
    }
  }

  function renderCategoryPills(): void {
    const counts = new Map<string, number>();
    counts.set('Tất cả', allModels.length);
    for (const m of allModels) {
      counts.set(m.category, (counts.get(m.category) ?? 0) + 1);
    }

    categoryFiltersEl.innerHTML = '';
    for (const cat of CATEGORY_ORDER) {
      const count = counts.get(cat) ?? 0;
      if (cat !== 'Tất cả' && count === 0) continue;
      const btn = document.createElement('button');
      btn.className = `pill${activeCategory === cat ? ' active' : ''}`;
      btn.textContent = `${cat} (${count})`;
      btn.addEventListener('click', () => {
        activeCategory = cat;
        applyFilter();
      });
      categoryFiltersEl.appendChild(btn);
    }
  }

  function applyFilter(): void {
    const q = searchQuery.trim().toLowerCase();
    filteredModels = allModels.filter((m) => {
      if (activeCategory !== 'Tất cả' && m.category !== activeCategory) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.relPath.toLowerCase().includes(q)) return false;
      return true;
    });
    modelCountEl.textContent = `${filteredModels.length} / ${allModels.length} models`;
    renderCategoryPills();
    renderGallery();
    renderSidebar();
  }

  function renderGallery(): void {
    galleryGrid.innerHTML = '';
    if (filteredModels.length === 0) {
      galleryGrid.innerHTML = '<div class="empty-msg">Không tìm thấy model nào phù hợp.</div>';
      return;
    }

    for (const entry of filteredModels) {
      const card = document.createElement('div');
      card.className = 'card';

      const thumb = document.createElement('div');
      thumb.className = 'thumb';
      const placeholder = document.createElement('span');
      placeholder.className = 'thumb-placeholder';
      placeholder.textContent = 'Đang render...';
      thumb.appendChild(placeholder);

      const catBadge = document.createElement('span');
      catBadge.className = 'thumb-cat';
      catBadge.textContent = entry.category;
      thumb.appendChild(catBadge);

      const body = document.createElement('div');
      body.className = 'card-body';

      const title = document.createElement('div');
      title.className = 'card-title';
      title.textContent = entry.name;
      title.title = entry.relPath;

      const meta = document.createElement('div');
      meta.className = 'card-meta';
      const sizeSpan = document.createElement('span');
      sizeSpan.textContent = formatBytes(entry.size);
      const trisSpan = document.createElement('span');
      trisSpan.textContent = '...';
      meta.append(sizeSpan, trisSpan);

      body.append(title, meta);
      card.append(thumb, body);

      card.addEventListener('click', () => {
        void openInspector(entry);
      });

      galleryGrid.appendChild(card);

      thumbRenderer.enqueue(entry, ({ dataUrl, tris }) => {
        const img = document.createElement('img');
        img.src = dataUrl;
        img.alt = entry.name;
        placeholder.replaceWith(img);
        trisSpan.textContent = `${tris.toLocaleString()} tris`;
      });
    }
  }

  function renderSidebar(): void {
    sidebarList.innerHTML = '';
    for (const entry of filteredModels) {
      const item = document.createElement('div');
      item.className = `sidebar-item${selectedModel?.relPath === entry.relPath ? ' active' : ''}`;
      item.dataset.relPath = entry.relPath;

      const name = document.createElement('div');
      name.className = 'sidebar-name';
      name.textContent = entry.name;

      const sub = document.createElement('div');
      sub.className = 'sidebar-sub';
      sub.innerHTML = `<span>${entry.category}</span><span>${formatBytes(entry.size)}</span>`;

      item.append(name, sub);
      item.addEventListener('click', () => {
        void openInspector(entry);
      });
      sidebarList.appendChild(item);
    }
  }

  async function openInspector(entry: ModelEntry, bustCache = false): Promise<void> {
    selectedModel = entry;
    if (viewMode !== 'inspector') {
      setMode('inspector');
    } else {
      renderSidebar();
    }

    const activeRow = sidebarList.querySelector<HTMLElement>('.sidebar-item.active');
    activeRow?.scrollIntoView({ block: 'nearest' });

    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('model', entry.name);
    window.history.replaceState(null, '', nextUrl.toString());

    infoTitle.textContent = entry.name;
    infoPath.textContent = `public/models/${entry.relPath}`;
    statSize.textContent = formatBytes(entry.size);
    viewportLoading.classList.add('visible');

    try {
      const { stats, animations } = await inspector.loadModel(entry, bustCache);
      statTris.textContent = stats.triangles.toLocaleString();
      statMeshes.textContent = `${stats.meshes} / ${stats.vertices.toLocaleString()}`;
      statDims.textContent = stats.dims;

      if (animations.length > 0) {
        animSection.style.display = 'block';
        animSelect.innerHTML = '';
        animations.forEach((clip, idx) => {
          const opt = document.createElement('option');
          opt.value = String(idx);
          opt.textContent = `${clip.name || `Clip ${idx + 1}`} (${clip.duration.toFixed(2)}s)`;
          animSelect.appendChild(opt);
        });
        btnAnimToggle.textContent = 'Tạm dừng';
      } else {
        animSection.style.display = 'none';
      }

      matCount.textContent = String(stats.materials.length);
      matList.innerHTML = '';
      for (const mat of stats.materials) {
        const row = document.createElement('div');
        row.className = 'mat-row';
        const sw = document.createElement('span');
        sw.className = 'swatch';
        sw.style.background = mat.color;
        const label = document.createElement('span');
        const extra =
          mat.roughness !== undefined && mat.metalness !== undefined
            ? ` (R:${mat.roughness.toFixed(2)} M:${mat.metalness.toFixed(2)})`
            : '';
        label.textContent = `${mat.name}${extra}`;
        label.style.overflow = 'hidden';
        label.style.textOverflow = 'ellipsis';
        label.style.whiteSpace = 'nowrap';
        row.append(sw, label);
        matList.appendChild(row);
      }

      nodeCount.textContent = String(stats.nodes.length);
      nodeList.innerHTML = '';
      for (const node of stats.nodes) {
        const row = document.createElement('div');
        row.className = 'node-row';
        row.style.paddingLeft = `${6 + node.depth * 12}px`;
        row.textContent = `${node.isMesh ? '◆' : '▸'} ${node.name}`;
        nodeList.appendChild(row);
      }
    } catch (err) {
      if ((err as Error).message !== 'Cancelled') {
        console.error('Failed to load model:', entry.url, err);
        statTris.textContent = 'Lỗi tải';
      }
    } finally {
      viewportLoading.classList.remove('visible');
    }
  }

  async function fetchModels(rescan = false): Promise<void> {
    if (rescan) {
      thumbRenderer.clearCache();
    }
    const resp = await fetch(`/__models.json?t=${Date.now()}`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const payload = (await resp.json()) as { models: Omit<ModelEntry, 'category'>[] };
    allModels = payload.models.map((m) => ({ ...m, category: classifyModel(m) }));
    applyFilter();
  }

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    applyFilter();
  });

  btnModeGallery.addEventListener('click', () => setMode('gallery'));
  btnModeInspector.addEventListener('click', () => setMode('inspector'));
  btnBack.addEventListener('click', () => setMode('gallery'));

  btnRescan.addEventListener('click', async () => {
    await fetchModels(true);
    if (viewMode === 'inspector' && selectedModel) {
      const updated = allModels.find((m) => m.relPath === selectedModel?.relPath);
      if (updated) await openInspector(updated, true);
    }
  });

  btnAutorotate.addEventListener('click', () => {
    autoRotate = !autoRotate;
    btnAutorotate.classList.toggle('active', autoRotate);
    inspector.setAutoRotate(autoRotate);
  });

  btnWireframe.addEventListener('click', () => {
    wireframe = !wireframe;
    btnWireframe.classList.toggle('active', wireframe);
    inspector.setWireframe(wireframe);
  });

  btnGrid.addEventListener('click', () => {
    showGrid = !showGrid;
    btnGrid.classList.toggle('active', showGrid);
    inspector.setGridVisible(showGrid);
  });

  btnBBox.addEventListener('click', () => {
    showBBox = !showBBox;
    btnBBox.classList.toggle('active', showBBox);
    inspector.setBoundingBoxVisible(showBBox);
  });

  lightPreset.addEventListener('change', () => {
    inspector.setLightPreset(lightPreset.value as LightPreset);
  });

  btnResetCam.addEventListener('click', () => inspector.resetCamera());

  btnReloadModel.addEventListener('click', () => {
    if (selectedModel) {
      void openInspector(selectedModel, true);
    }
  });

  animSelect.addEventListener('change', () => {
    inspector.playAnimation(Number(animSelect.value));
    btnAnimToggle.textContent = 'Tạm dừng';
  });

  btnAnimToggle.addEventListener('click', () => {
    const playing = inspector.toggleAnimation();
    btnAnimToggle.textContent = playing ? 'Tạm dừng' : 'Phát';
  });

  window.addEventListener('keydown', (e) => {
    const activeTag = (document.activeElement?.tagName ?? '').toLowerCase();
    if (e.key === '/' && activeTag !== 'input') {
      e.preventDefault();
      searchInput.focus();
      return;
    }
    if (activeTag === 'input' || activeTag === 'select') return;

    if (e.key === 'Escape' && viewMode === 'inspector') {
      setMode('gallery');
    } else if ((e.key === 'r' || e.key === 'R') && viewMode === 'inspector') {
      inspector.resetCamera();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && viewMode === 'inspector' && filteredModels.length > 0) {
      e.preventDefault();
      const idx = filteredModels.findIndex((m) => m.relPath === selectedModel?.relPath);
      const delta = e.key === 'ArrowDown' ? 1 : -1;
      const nextIdx = (idx + delta + filteredModels.length) % filteredModels.length;
      void openInspector(filteredModels[nextIdx]);
    }
  });

  await fetchModels();

  const initialModel = new URLSearchParams(window.location.search).get('model');
  if (initialModel) {
    const found = allModels.find(
      (m) => m.name.toLowerCase() === initialModel.toLowerCase() || m.file.toLowerCase() === initialModel.toLowerCase()
    );
    if (found) {
      await openInspector(found);
    }
  }
}

void bootstrap();
