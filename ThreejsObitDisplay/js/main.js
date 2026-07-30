import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');

// ===== 场景 =====
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a2e);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(2, 1.5, 3);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 2.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

// ===== HDR 环境贴图 (IBL 光照) =====
new RGBELoader()
    .load('assets/env.hdr', (texture) => {
        texture.mapping = THREE.EquirectangularReflectionMapping;
        const pmremGenerator = new THREE.PMREMGenerator(renderer);
        pmremGenerator.compileEquirectangularShader();
        const envMap = pmremGenerator.fromEquirectangular(texture).texture;
        scene.environment = envMap;
        console.log('[HDR] Environment map loaded');
        texture.dispose();
        pmremGenerator.dispose();
    }, undefined, (err) => {
        console.warn('[HDR] Failed to load env.hdr:', err);
    });

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.autoRotate = true;
controls.autoRotateSpeed = 1.0;
controls.target.set(0, 0, 0);

// ===== 三指缩放（iPad） =====
let touch3StartY = 0;
let touch3Active = false;

renderer.domElement.addEventListener('touchstart', (e) => {
    if (e.touches.length === 3) {
        e.preventDefault();
        touch3Active = true;
        touch3StartY = (e.touches[0].clientY + e.touches[1].clientY + e.touches[2].clientY) / 3;
        controls.enabled = false;
    }
}, { passive: false });

renderer.domElement.addEventListener('touchmove', (e) => {
    if (touch3Active && e.touches.length === 3) {
        e.preventDefault();
        const y = (e.touches[0].clientY + e.touches[1].clientY + e.touches[2].clientY) / 3;
        const delta = y - touch3StartY;
        touch3StartY = y;
        // 上滑放大，下滑缩小
        const factor = 1 + delta * 0.005;
        const dir = new THREE.Vector3().subVectors(camera.position, controls.target);
        dir.multiplyScalar(factor);
        camera.position.copy(controls.target).add(dir);
    }
}, { passive: false });

renderer.domElement.addEventListener('touchend', (e) => {
    if (touch3Active && e.touches.length < 3) {
        touch3Active = false;
        // 等 OrbitControls 内部状态清理完再恢复
        requestAnimationFrame(() => { controls.enabled = true; });
    }
});

// ===== 灯光 (环境贴图提供主光，灯光作为补充) =====
const ambientLight = new THREE.AmbientLight(0xffffff, 0.15);
scene.add(ambientLight);

const dirLight = new THREE.DirectionalLight(0xffffff, 0.25);
dirLight.position.set(5, 8, 5);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(1024, 1024);
scene.add(dirLight);

const fillLight = new THREE.DirectionalLight(0x8888ff, 0.8);
fillLight.position.set(-3, 4, -3);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffaa44, 0.6);
rimLight.position.set(0, 2, -5);
scene.add(rimLight);

// ===== 地面 =====
const groundGeo = new THREE.PlaneGeometry(50, 50);
const groundMat = new THREE.MeshStandardMaterial({
    color: 0x222244,
    metalness: 0.1,
    roughness: 0.9,
});
const ground = new THREE.Mesh(groundGeo, groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
ground.visible = false;
scene.add(ground);

const gridHelper = new THREE.GridHelper(50, 50, 0x334466, 0x223344);
gridHelper.visible = false;
scene.add(gridHelper);

const axesHelper = new THREE.AxesHelper(2);
axesHelper.visible = false;
scene.add(axesHelper);

// ===== 状态 =====
let currentModel = null;
let modelVertices = 0;
let modelFaces = 0;
let originalMaterials = new Map();
let lastObjectURL = null;   // 上传模型用的对象 URL，加载完释放
const wireframeMat = new THREE.MeshBasicMaterial({ color: 0x6ab0ff, wireframe: true, side: THREE.DoubleSide });

// ===== UI =====
const ui = {
    btnReset: document.getElementById('btn-reset'),
    btnAuto: document.getElementById('btn-auto'),
    btnUpload: document.getElementById('btn-upload'),
    fileInput: document.getElementById('file-input'),
    showGrid: document.getElementById('show-grid'),
    showWireframe: document.getElementById('show-wireframe'),
    showAxes: document.getElementById('show-axes'),
    lightSlider: document.getElementById('light-slider'),
    lightVal: document.getElementById('light-val'),
    modelInfo: document.getElementById('model-info'),
    fps: document.getElementById('fps'),
    vertices: document.getElementById('vertices'),
    faces: document.getElementById('faces'),
    loading: document.getElementById('loading'),
    loadingProgress: document.getElementById('loading-progress'),
    // 相机控制
    camPx: document.getElementById('cam-px'), camPxVal: document.getElementById('cam-px-val'),
    camPy: document.getElementById('cam-py'), camPyVal: document.getElementById('cam-py-val'),
    camPz: document.getElementById('cam-pz'), camPzVal: document.getElementById('cam-pz-val'),
    camTx: document.getElementById('cam-tx'), camTxVal: document.getElementById('cam-tx-val'),
    camTy: document.getElementById('cam-ty'), camTyVal: document.getElementById('cam-ty-val'),
    camTz: document.getElementById('cam-tz'), camTzVal: document.getElementById('cam-tz-val'),
    camZoom: document.getElementById('cam-zoom'), camZoomVal: document.getElementById('cam-zoom-val'),
    btnCamReset: document.getElementById('btn-cam-reset'),
};

// ===== 相机 UI 控制 =====
const camDefaults = { px: 2, py: 1.5, pz: 3, tx: 0, ty: 0, tz: 0 };

function syncCameraUI() {
    ui.camPx.value = camera.position.x.toFixed(1);
    ui.camPxVal.textContent = camera.position.x.toFixed(1);
    ui.camPy.value = camera.position.y.toFixed(1);
    ui.camPyVal.textContent = camera.position.y.toFixed(1);
    ui.camPz.value = camera.position.z.toFixed(1);
    ui.camPzVal.textContent = camera.position.z.toFixed(1);
    ui.camTx.value = controls.target.x.toFixed(1);
    ui.camTxVal.textContent = controls.target.x.toFixed(1);
    ui.camTy.value = controls.target.y.toFixed(1);
    ui.camTyVal.textContent = controls.target.y.toFixed(1);
    ui.camTz.value = controls.target.z.toFixed(1);
    ui.camTzVal.textContent = controls.target.z.toFixed(1);
    // 同步缩放（相机到目标点距离）
    const dist = camera.position.distanceTo(controls.target);
    ui.camZoom.value = dist.toFixed(1);
    ui.camZoomVal.textContent = dist.toFixed(1);
}

function bindCameraSlider(slider, valEl, onChange) {
    slider.addEventListener('input', () => {
        const v = parseFloat(slider.value);
        valEl.textContent = v.toFixed(1);
        onChange(v);
    });
}

bindCameraSlider(ui.camPx, ui.camPxVal, v => { camera.position.x = v; });
bindCameraSlider(ui.camPy, ui.camPyVal, v => { camera.position.y = v; });
bindCameraSlider(ui.camPz, ui.camPzVal, v => { camera.position.z = v; });
bindCameraSlider(ui.camTx, ui.camTxVal, v => { controls.target.x = v; });
bindCameraSlider(ui.camTy, ui.camTyVal, v => { controls.target.y = v; });
bindCameraSlider(ui.camTz, ui.camTzVal, v => { controls.target.z = v; });

ui.camZoom.addEventListener('input', () => {
    const dist = parseFloat(ui.camZoom.value);
    ui.camZoomVal.textContent = dist.toFixed(1);
    // 沿当前方向缩放（保持目标点不变）
    const dir = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, dist);
});

ui.btnCamReset.addEventListener('click', () => {
    if (currentModel) {
        fitCameraToModel(currentModel);
    } else {
        camera.position.set(camDefaults.px, camDefaults.py, camDefaults.pz);
        controls.target.set(camDefaults.tx, camDefaults.ty, camDefaults.tz);
        controls.update();
    }
    syncCameraUI();
});

// ===== 工具函数 =====
function countMeshStats(object) {
    let verts = 0;
    let faces = 0;
    object.traverse((child) => {
        if (child.isMesh && child.geometry) {
            const geo = child.geometry;
            verts += geo.attributes.position ? geo.attributes.position.count : 0;
            if (geo.index) {
                faces += geo.index.count / 3;
            } else if (geo.attributes.position) {
                faces += geo.attributes.position.count / 3;
            }
        }
    });
    return { verts, faces };
}

function fitCameraToModel(model) {
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z);
    const fov = camera.fov * (Math.PI / 180);
    let dist = maxDim / (2 * Math.tan(fov / 2));
    dist *= 1.5;

    controls.target.copy(center);
    camera.position.set(
        center.x + dist * 0.7,
        center.y + dist * 0.5,
        center.z + dist * 0.7
    );
    camera.lookAt(center);
    controls.update();

    // 调整地面位置
    ground.position.y = box.min.y;
    gridHelper.position.y = box.min.y;

    // 坐标轴随模型大小自适应：放在模型中心，长度 = maxDim
    axesHelper.position.copy(center);
    axesHelper.scale.setScalar(maxDim / 2);

    // 调整相机近远裁剪面
    camera.near = maxDim * 0.001;
    camera.far = maxDim * 100;
    camera.updateProjectionMatrix();
}

function showLoading(visible) {
    if (visible) {
        ui.loading.classList.remove('hidden');
    } else {
        ui.loading.classList.add('hidden');
    }
}

function updateProgress(pct) {
    ui.loadingProgress.style.width = `${pct}%`;
}

function showError(msg) {
    console.error(msg);
    alert(msg);
}

function resetLighting(defaultVal) {
    if (defaultVal === undefined) defaultVal = 0.1;
    ui.lightSlider.value = defaultVal;
    ui.lightVal.textContent = defaultVal.toFixed(1);
    dirLight.intensity = defaultVal * 2.5;
    ambientLight.intensity = defaultVal * 1.5;
    // 同步更新材质环境反射强度
    if (currentModel) {
        currentModel.traverse((child) => {
            if (child.isMesh) {
                const mats = Array.isArray(child.material) ? child.material : [child.material];
                mats.forEach(m => { if (m && m.envMapIntensity !== undefined) m.envMapIntensity = defaultVal * 3.0; });
            }
        });
    }
}

function updateInfo() {
    ui.vertices.textContent = modelVertices.toLocaleString();
    ui.faces.textContent = modelFaces.toLocaleString();
}

// ===== 模型加载 =====
// 释放模型占用的 GPU 资源（geometry / material / texture），跳过共享的线框材质
function disposeObject(obj) {
    obj.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        // 线框模式下真实材质存在 originalMaterials 里，mesh.material 是共享的 wireframeMat
        const orig = originalMaterials.get(child.uuid);
        const mats = orig
            ? (Array.isArray(orig) ? orig : [orig])
            : (Array.isArray(child.material) ? child.material : [child.material]);
        mats.forEach(m => {
            if (!m || m === wireframeMat) return;
            for (const key in m) {
                const v = m[key];
                if (v && v.isTexture) v.dispose();
            }
            m.dispose();
        });
    });
}

function setupModel(model, lightVal) {
    // 移除旧模型
    if (currentModel) {
        disposeObject(currentModel);
        scene.remove(currentModel);
        originalMaterials.clear();
    }

    // 重置灯光到默认值
    // (moved below so currentModel is already set)

    // 设置阴影 + DoubleSide（兼容数组材质）并保存原始材质
    model.traverse((child) => {
        if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach(m => {
                if (!m) return;
                m.side = THREE.DoubleSide;
                // 强金属质感
                if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
                    m.metalness = 0.9;
                    m.roughness = 0.15;
                    m.envMapIntensity = 3.0;
                }
            });
            // 修复镜像模型法线反面问题
            const worldScale = new THREE.Vector3();
            child.getWorldScale(worldScale);
            if (worldScale.x * worldScale.y * worldScale.z < 0) {
                if (child.geometry.index) {
                    const index = child.geometry.index;
                    for (let i = 0; i < index.count; i += 3) {
                        const a = index.getX(i);
                        index.setX(i, index.getX(i + 2));
                        index.setX(i + 2, a);
                    }
                }
                child.geometry.computeVertexNormals();
            }
            originalMaterials.set(child.uuid, child.material);
        }
    });

    currentModel = model;
    scene.add(model);

    // 重置灯光到默认值
    resetLighting(lightVal);

    // 统计
    const stats = countMeshStats(model);
    modelVertices = stats.verts;
    modelFaces = stats.faces;
    updateInfo();

    // 若线框开关处于开启状态，对新模型应用
    if (ui.showWireframe.checked) setWireframe(true);

    // 适配相机
    fitCameraToModel(model);

    // 模型已载入内存，释放上传用的对象 URL
    if (lastObjectURL) { URL.revokeObjectURL(lastObjectURL); lastObjectURL = null; }

    showLoading(false);
}

// 按文件名查找灯光配置
function getLightConfig(filename) {
    for (const [path, val] of Object.entries(modelLightConfig)) {
        if (path.endsWith(filename)) return val;
    }
    return undefined; // 使用默认值
}

function loadFBX(url, filename) {
    showLoading(true);
    updateProgress(0);

    const loader = new FBXLoader();
    loader.load(
        url,
        (fbx) => {
            ui.modelInfo.textContent = `模型: ${filename}`;
            setupModel(fbx, getLightConfig(filename));
        },
        (progress) => {
            if (progress.total > 0) {
                updateProgress((progress.loaded / progress.total) * 100);
            }
        },
        (error) => {
            showError(`[FBX] 加载失败: ${filename}\n${error.message || error}`);
            showLoading(false);
        }
    );
}

function loadGLTF(url, filename) {
    showLoading(true);
    updateProgress(0);

    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.load(
        url,
        (gltf) => {
            ui.modelInfo.textContent = `模型: ${filename}`;
            setupModel(gltf.scene, getLightConfig(filename));
        },
        (progress) => {
            if (progress.total > 0) {
                updateProgress((progress.loaded / progress.total) * 100);
            }
        },
        (error) => {
            showError(`[GLTF] 加载失败: ${filename}\n${error.message || error}`);
            showLoading(false);
        }
    );
}

function loadOBJ(url, filename) {
    showLoading(true);
    updateProgress(0);

    const loader = new OBJLoader();
    loader.load(
        url,
        (obj) => {
            ui.modelInfo.textContent = `模型: ${filename}`;
            setupModel(obj, getLightConfig(filename));
        },
        (progress) => {
            if (progress.total > 0) {
                updateProgress((progress.loaded / progress.total) * 100);
            }
        },
        (error) => {
            showError(`[OBJ] 加载失败: ${filename}\n${error.message || error}`);
            showLoading(false);
        }
    );
}

function loadModelFromFile(file) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (lastObjectURL) { URL.revokeObjectURL(lastObjectURL); lastObjectURL = null; }
    const url = URL.createObjectURL(file);
    lastObjectURL = url;

    if (ext === 'fbx') {
        loadFBX(url, file.name);
    } else if (ext === 'glb' || ext === 'gltf') {
        loadGLTF(url, file.name);
    } else if (ext === 'obj') {
        loadOBJ(url, file.name);
    } else {
        showError(`不支持的格式: .${ext}`);
    }
}

function loadModelFromURL(url, filename) {
    const ext = filename.split('.').pop().toLowerCase();
    if (ext === 'fbx') {
        loadFBX(url, filename);
    } else if (ext === 'glb' || ext === 'gltf') {
        loadGLTF(url, filename);
    } else if (ext === 'obj') {
        loadOBJ(url, filename);
    }
}

// ===== 线框模式 =====
function setWireframe(enabled) {
    if (!currentModel) return;
    // 复用同一个线框材质，兼容数组材质、保留原材质用于恢复
    currentModel.traverse((child) => {
        if (!child.isMesh) return;
        if (enabled) {
            if (!originalMaterials.has(child.uuid)) {
                originalMaterials.set(child.uuid, child.material);
            }
            child.material = wireframeMat;
        } else {
            const orig = originalMaterials.get(child.uuid);
            if (orig) child.material = orig;
        }
    });
}

// ===== UI 事件 =====
ui.btnReset.addEventListener('click', () => {
    if (currentModel) {
        fitCameraToModel(currentModel);
    } else {
        camera.position.set(camDefaults.px, camDefaults.py, camDefaults.pz);
        controls.target.set(camDefaults.tx, camDefaults.ty, camDefaults.tz);
    }
    controls.update();
    syncCameraUI();
});

ui.btnAuto.addEventListener('click', () => {
    controls.autoRotate = !controls.autoRotate;
    ui.btnAuto.classList.toggle('active', controls.autoRotate);
    ui.btnAuto.textContent = controls.autoRotate ? '停止旋转' : '自动旋转';
});

ui.btnUpload.addEventListener('click', () => {
    ui.fileInput.click();
});

ui.fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        loadModelFromFile(e.target.files[0]);
    }
});

ui.showGrid.addEventListener('change', (e) => {
    gridHelper.visible = e.target.checked;
});

ui.showWireframe.addEventListener('change', (e) => {
    setWireframe(e.target.checked);
});

ui.showAxes.addEventListener('change', (e) => {
    axesHelper.visible = e.target.checked;
});

ui.lightSlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    ui.lightVal.textContent = val.toFixed(1);
    dirLight.intensity = val * 2.5;
    ambientLight.intensity = val * 1.5;
    // 环境贴图反射强度随滑动条变化
    if (currentModel) {
        currentModel.traverse((child) => {
            if (child.isMesh) {
                const mats = Array.isArray(child.material) ? child.material : [child.material];
                mats.forEach(m => { if (m && m.envMapIntensity !== undefined) m.envMapIntensity = val * 3.0; });
            }
        });
    }
});

// 拖放支持
container.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    container.style.outline = '2px dashed #6ab0ff';
});

container.addEventListener('dragleave', (e) => {
    e.preventDefault();
    container.style.outline = 'none';
});

container.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    container.style.outline = 'none';
    if (e.dataTransfer.files.length > 0) {
        loadModelFromFile(e.dataTransfer.files[0]);
    }
});

// 窗口大小变化
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// ===== FPS 计数 =====
let frameCount = 0;
let lastFpsTime = performance.now();

function updateFps() {
    frameCount++;
    const now = performance.now();
    if (now - lastFpsTime >= 1000) {
        ui.fps.textContent = frameCount;
        frameCount = 0;
        lastFpsTime = now;
    }
}

// ===== 渲染循环 =====
function animate() {
    requestAnimationFrame(animate);
    controls.update();
    // 鼠标拖拽后同步相机 UI
    syncCameraUI();
    renderer.render(scene, camera);
    updateFps();
}

// ===== 启动 =====
// 初始化按钮状态
ui.btnAuto.classList.add('active');
ui.btnAuto.textContent = '停止旋转';

// 尝试加载默认模型（优先 GLB）
const modelLightConfig = {
    'model/kuavo1new_draco.glb': 0.1,
    'model/five_opt.glb': 0.5,
};
const modelCandidates = Object.keys(modelLightConfig);
let defaultLoaded = false;

function tryLoadDefault(paths, idx) {
    if (defaultLoaded) return;
    if (idx >= paths.length) {
        showLoading(false);
        ui.modelInfo.textContent = '模型: 未找到默认模型';
        return;
    }
    const path = paths[idx];
    const name = path.split('/').pop();
    const ext = name.split('.').pop().toLowerCase();

    showLoading(true);
    ui.modelInfo.textContent = `模型: ${name}`;

    const loader = ext === 'fbx' ? new FBXLoader()
        : (ext === 'glb' || ext === 'gltf') ? (() => { const l = new GLTFLoader(); l.setDRACOLoader(dracoLoader); return l; })()
        : null;

    if (!loader) { tryLoadDefault(paths, idx + 1); return; }

    loader.load(
        encodeURI(path),
        (result) => {
            if (defaultLoaded) return;
            defaultLoaded = true;
            const model = result.scene || result;
            setupModel(model, modelLightConfig[path]);
        },
        (progress) => {
            if (progress.total > 0) updateProgress((progress.loaded / progress.total) * 100);
        },
        () => {
            if (!defaultLoaded) tryLoadDefault(paths, idx + 1);
        }
    );
}

tryLoadDefault(modelCandidates, 0);

animate();
