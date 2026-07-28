import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { RobotArm } from './RobotArm.js';
import { TrajectoryManager } from './TrajectoryManager.js';

// ===== 场景 =====
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a2e);
// scene.fog = new THREE.Fog(0x1a1a2e, 10, 30);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(1, 1.5, 2);
camera.lookAt(0, 0.6, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
container.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0.6, 0);
controls.enableDamping = true;

// 灯光
scene.add(new THREE.AmbientLight(0xffffff, 2));
const dirLight = new THREE.DirectionalLight(0xffffff, 2);
dirLight.position.set(5, 8, 5);
dirLight.castShadow = true;
scene.add(dirLight);

// 地面
const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 20),
    new THREE.MeshStandardMaterial({ color: 0x222244, metalness: 0.2, roughness: 0.8 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
scene.add(new THREE.GridHelper(20, 20, 0x334466, 0x223344));

// ===== 状态 =====
let robot, trajectory, ikSphere, lastIkSpherePos, ikActive = false;

// ===== UI =====
const ui = {
    btnInit: document.getElementById('btn-init'),
    btnPlay: document.getElementById('btn-play'),
    btnStop: document.getElementById('btn-stop'),
    btnRecord: document.getElementById('btn-record'),
    btnExport: document.getElementById('btn-export'),
    btnUpload: document.getElementById('btn-upload'),
    fileUpload: document.getElementById('file-upload'),
    btnClear: document.getElementById('btn-clear'),
    showTrail: document.getElementById('show-trail'),
    showAxes: document.getElementById('show-axes'),
    delaySlider: document.getElementById('delay-slider'),
    delayVal: document.getElementById('delay-val'),
    speedSlider: document.getElementById('speed-slider'),
    speedVal: document.getElementById('speed-val'),
    ikStatus: document.getElementById('ik-status'),
    jointSliders: document.getElementById('joint-sliders'),
    fps: document.getElementById('fps'),
    progress: document.getElementById('progress'),
    btnModelGlb: document.getElementById('btn-model-glb'),
    btnModelFbx: document.getElementById('btn-model-fbx'),
};

// ===== 关节滑动条 =====
const jointAngleSliders = [];

function createJointSliders() {
    const container = ui.jointSliders;
    const jointLimits = [
        { min: -160, max: 160 },   // A1
        { min: -130, max: 130 },   // A2
        { min: -170, max: 170 },   // A3
        { min: -107, max: 154 },   // A4
        { min: -170, max: 170 },   // A5
        { min: -80,  max: 260 },   // A6
        { min: -170, max: 170 },   // A7
    ];
    const defaultAngles = [0, -40.78, -0.02, 90.33, 0.09, -39.89, 0];
    for (let i = 0; i < 7; i++) {
        const row = document.createElement('div');
        row.className = 'joint-slider-row';

        const label = document.createElement('span');
        label.className = 'joint-label';
        label.textContent = `A${i + 1}`;

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.min = jointLimits[i].min;
        slider.max = jointLimits[i].max;
        slider.step = 1;
        slider.value = defaultAngles[i];

        const val = document.createElement('span');
        val.className = 'joint-val';
        val.textContent = `${defaultAngles[i]}°`;

        slider.addEventListener('input', () => {
            const angle = parseFloat(slider.value);
            val.textContent = `${angle}°`;
            if (robot) {
                robot.currentAngles[i] = angle;
                robot.applyJointAngles(robot.currentAngles);
                // 同步 IK 球到末端
                if (ikSphere) {
                    const ee = robot.getEndEffectorPosition();
                    ikSphere.position.copy(ee);
                    lastIkSpherePos.copy(ee);
                }
            }
        });

        row.appendChild(label);
        row.appendChild(slider);
        row.appendChild(val);
        container.appendChild(row);

        jointAngleSliders.push({ slider, val });
    }
}

function syncSlidersToRobot() {
    if (!robot) return;
    for (let i = 0; i < 7; i++) {
        const angle = Math.round(robot.currentAngles[i]);
        jointAngleSliders[i].slider.value = angle;
        jointAngleSliders[i].val.textContent = `${angle}°`;
    }
}

function updateIkStatus() {
    if (!trajectory) return;
    let s = '空闲';
    if (trajectory.isRecording) s = `录制中 (${trajectory.getSampleCount()} 帧)`;
    else if (ikActive) s = 'IK 激活';
    else if (trajectory.isPlaying) s = '播放中';
    ui.ikStatus.textContent = `状态: ${s}`;
}

// ===== 加载模型 (GLB / FBX 两套都支持) =====
// 解码器路径与 three 同源 (jsdelivr)，避免 gstatic 在国内被墙导致一直转圈
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/draco/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

const fbxLoader = new FBXLoader();

// 候选模型列表：按顺序尝试，前面的优先。
// GLB 是米制(无需缩放)；FBX 是厘米(需 ×0.03)。
const modelCandidates = [
    { path: 'models/robot_draco.glb', type: 'gltf', scale: 1.0 },
    { path: 'models/robot.FBX',       type: 'fbx',  scale: 0.03 },
    { path: 'models/robot.fbx',       type: 'fbx',  scale: 0.03 },
];

let modelLoaded = false;
let currentModelType = 'gltf';   // 当前已加载的模型格式，用于按钮高亮

function tryLoadModel(candidates = modelCandidates, idx = 0) {
    if (modelLoaded) return;
    if (idx >= candidates.length) {
        console.warn('[Model] All candidates failed, using procedural robot');
        initRobot(null);
        return;
    }
    const cand = candidates[idx];
    const loader = cand.type === 'gltf' ? gltfLoader : fbxLoader;
    console.log(`[Model] Trying ${cand.path} (${cand.type})`);
    loader.load(cand.path,
        (result) => {
            if (modelLoaded) return;
            modelLoaded = true;
            const model = cand.type === 'gltf' ? result.scene : result;
            currentModelType = cand.type;
            updateModelButtons();
            console.log(`[Model] Loaded: ${cand.path}`);
            initRobot(model, cand.scale);
        },
        (p) => {
            if (p.total > 0)
                document.title = `TestRobot - Loading ${Math.round((p.loaded / p.total) * 100)}%`;
        },
        (err) => {
            console.warn(`[Model] Failed ${cand.path}:`, err);
            if (!modelLoaded) tryLoadModel(candidates, idx + 1);
        }
    );
}

// 切换模型格式：清理当前场景后加载指定格式
function switchModel(type) {
    ikActive = false;
    isDragging = false;
    if (ikSphere) {
        scene.remove(ikSphere);
        ikSphere.geometry.dispose();
        ikSphere.material.dispose();
        ikSphere = null;
    }
    if (trajectory) { trajectory.dispose(); trajectory = null; }
    if (robot) { robot.dispose(); robot = null; }
    modelLoaded = false;
    currentModelType = type;
    updateModelButtons();
    const cand = modelCandidates.find(c => c.type === type) || modelCandidates[0];
    tryLoadModel([cand], 0);
}

function updateModelButtons() {
    if (ui.btnModelGlb) ui.btnModelGlb.className = 'btn ' + (currentModelType === 'gltf' ? 'blue' : 'gray');
    if (ui.btnModelFbx) ui.btnModelFbx.className = 'btn ' + (currentModelType === 'fbx' ? 'blue' : 'gray');
}

function initRobot(model, scale = 1.0) {
    document.title = 'TestRobot';

    if (!model) {
        console.warn('[GLB] No model, using procedural');
        robot = new RobotArm(scene, 'leader', 0x6ab0ff);
        robot.group.position.set(0, 0, 0);
        robot.applyJointAngles(robot.defaultAngles);
        syncSlidersToRobot();
        ikSphere = createIkSphere();
        const ee = robot.getEndEffectorPosition();
        ikSphere.position.copy(ee);
        lastIkSpherePos = ee.clone();
        trajectory = new TrajectoryManager(scene, robot);
        fetch('models/trajectory.json')
            .then(r => r.json())
            .then(data => trajectory.importTrajectory(data))
            .catch(() => trajectory.generateDemoTrajectory(5));
        bindUI();
        return;
    }

    // 调试：打印模型中所有子物体名称
    console.log('[GLB] Model children:');
    model.traverse((child) => {
        console.log(`  ${child.name} (${child.type})`);
        // 过滤掉 Max 导出的辅助线
        if (child.name.startsWith('Line_')) {
            child.visible = false;
        }
    });

    // 调试：打印模型边界
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    console.log(`[GLB] Bounds: size=${size.x.toFixed(2)},${size.y.toFixed(2)},${size.z.toFixed(2)} center=${center.x.toFixed(2)},${center.y.toFixed(2)},${center.z.toFixed(2)}`);

    // 查找 Link 链
    const linkNames = Array.from({ length: 8 }, (_, i) => `Link${i}_simple_${i + 1}`);
    let linkTransforms = [];

    model.traverse((child) => {
        const idx = linkNames.indexOf(child.name);
        if (idx >= 0) linkTransforms.push({ name: child.name, object: child, index: idx });
    });
    linkTransforms.sort((a, b) => a.index - b.index);

    console.log(`[GLB] Found links: ${linkTransforms.map(l => l.name).join(', ')}`);

    // 给所有 Mesh 设置 DoubleSide，去掉反面剔除
    const defaultMat = new THREE.MeshStandardMaterial({
        color: 0x888899,
        metalness: 0.4,
        roughness: 0.5,
        side: THREE.DoubleSide,
    });
    model.traverse((child) => {
        if (child.isMesh) {
            if (!child.material || child.material.length === 0) {
                child.material = defaultMat;
            } else {
                // 统一设置 DoubleSide
                if (Array.isArray(child.material)) {
                    child.material.forEach(m => { m.side = THREE.DoubleSide; });
                } else {
                    child.material.side = THREE.DoubleSide;
                }
            }
            child.castShadow = true;
            child.receiveShadow = true;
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
        }
    });

    // 缩放：GLB 米制 scale=1.0；FBX 厘米 scale=0.03
    model.scale.setScalar(scale);

    if (linkTransforms.length >= 2) {
        try {
            console.log('[init] Creating RobotArm...');
            robot = new RobotArm(scene, 'leader', 0x6ab0ff, linkTransforms);
            robot.group.add(model);
            robot.group.position.set(0, 0, 0);
            robot.applyJointAngles(robot.defaultAngles);
            syncSlidersToRobot();

            console.log('[init] Creating IK sphere...');
            ikSphere = createIkSphere();
            const ee = robot.getEndEffectorPosition();
            console.log('[init] End effector:', ee);
            ikSphere.position.copy(ee);
            lastIkSpherePos = ee.clone();

            console.log('[init] Creating TrajectoryManager...');
            if (trajectory) trajectory.dispose();
            trajectory = new TrajectoryManager(scene, robot);

            // 加载默认轨迹
            fetch('models/trajectory.json')
                .then(r => r.json())
                .then(data => {
                    trajectory.importTrajectory(data);
                    console.log(`[init] Default trajectory loaded: ${data.duration}s`);
                })
                .catch(() => {
                    trajectory.generateDemoTrajectory(5);
                    console.log('[init] trajectory.json not found, using demo');
                });

            console.log('[init] Calling bindUI...');
            bindUI();
            console.log('[init] Done!');
        } catch (err) {
            console.error('[init] ERROR:', err);
        }
    } else {
        console.warn('[GLB] No links found');
    }
}

// ===== 拖拽 =====
function createIkSphere() {
    const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 32, 32),
        new THREE.MeshStandardMaterial({
            color: 0x00ffff,
            emissive: 0x00ffff,
            emissiveIntensity: 0.4,
            transparent: true,
            opacity: 0.8,
        })
    );
    sphere.castShadow = true;
    scene.add(sphere);
    return sphere;
}

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
let isDragging = false;
const dragPlane = new THREE.Plane();
const dragOffset = new THREE.Vector3();

renderer.domElement.addEventListener('pointerdown', (e) => {
    if (!ikSphere || !trajectory?.isRecording) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObject(ikSphere);
    console.log('[Drag] pointerdown, hits=', hits.length, 'spherePos=', ikSphere.position.toArray().map(v=>v.toFixed(3)));
    if (hits.length > 0) {
        isDragging = true;
        controls.enabled = false;
        dragPlane.setFromNormalAndCoplanarPoint(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2), ikSphere.position);
        dragOffset.copy(hits[0].point).sub(ikSphere.position);
    }
});

renderer.domElement.addEventListener('pointermove', (e) => {
    if (!isDragging || !ikSphere || !robot) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(mouse, camera);
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(dragPlane, pt)) {
        ikSphere.position.copy(pt.sub(dragOffset));
        // 拖拽时实时求解 IK
        if (!ikActive) { ikActive = true; trajectory.isPlaying = false; }
        robot.solveIK(ikSphere.position);
        lastIkSpherePos.copy(ikSphere.position);
        updateIkStatus();
    }
});

renderer.domElement.addEventListener('pointerup', () => { isDragging = false; controls.enabled = true; });

// ===== UI 绑定 =====
function bindUI() {
    console.log('[bindUI] called');
    console.log('[bindUI] btnPlay element:', ui.btnPlay);
    console.log('[bindUI] btnInit element:', ui.btnInit);

    if (!ui.btnPlay) {
        console.error('[bindUI] btnPlay not found! Check HTML id="btn-play"');
        return;
    }

    ui.btnInit.onclick = () => {
        console.log('[UI] Init clicked');
        trajectory?.init();
        ikActive = false;
        // 强制回到默认关节位置(trajectory.init 会回到轨迹首帧，这里覆盖为默认)
        if (robot) robot.resetToInit();
        // 小球归位到末端执行器位置
        if (robot && ikSphere) {
            const ee = robot.getEndEffectorPosition();
            ikSphere.position.copy(ee);
            lastIkSpherePos.copy(ee);
        }
        syncSlidersToRobot();
        updateIkStatus();
    };
    ui.btnPlay.onclick = () => {
        console.log('[UI] Play clicked! trajectory=', !!trajectory);
        if (trajectory) {
            trajectory.play();
            console.log('[UI] isPlaying=', trajectory.isPlaying);
        }
    };
    ui.btnStop.onclick = () => { console.log('[UI] Stop clicked'); trajectory?.stop(); };
    ui.btnRecord.onclick = () => {
        if (trajectory.isRecording) {
            trajectory.stopRecording();
            ui.btnRecord.textContent = '录制';
            ui.btnExport.disabled = trajectory.getSampleCount() < 2;
            trajectory.updatePreviewLine();
        } else {
            trajectory.startRecording();
            ui.btnRecord.textContent = '停止';
            ui.btnExport.disabled = true;
        }
        updateIkStatus();
    };
    ui.btnExport.onclick = () => {
        const json = JSON.stringify(trajectory.exportTrajectory(), null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'trajectory.json' });
        a.click(); URL.revokeObjectURL(a.href);
    };
    ui.btnUpload.onclick = () => ui.fileUpload.click();
    ui.fileUpload.onchange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            try {
                const data = JSON.parse(evt.target.result);
                trajectory.importTrajectory(data);
                console.log(`[Upload] Loaded: ${file.name}, duration=${data.duration}, samples=${data.angles?.length}`);
            } catch (err) {
                console.error('[Upload] Parse error:', err);
            }
        };
        reader.readAsText(file);
        e.target.value = ''; // 重置，允许再次上传同一文件
    };
    ui.btnClear.onclick = () => trajectory.clearTrails();
    ui.showTrail.onchange = () => trajectory.setShowTrail(ui.showTrail.checked);
    trajectory?.setShowTrail(ui.showTrail.checked);
    ui.showAxes.onchange = () => robot.showJointAxes(ui.showAxes.checked);
    robot.showJointAxes(ui.showAxes.checked);
    ui.delaySlider.oninput = () => { const v = parseFloat(ui.delaySlider.value); ui.delayVal.textContent = v.toFixed(1); };
    ui.speedSlider.oninput = () => { const v = parseFloat(ui.speedSlider.value); ui.speedVal.textContent = v.toFixed(1); trajectory.playbackSpeed = v; };

    if (ui.btnModelGlb) ui.btnModelGlb.onclick = () => switchModel('gltf');
    if (ui.btnModelFbx) ui.btnModelFbx.onclick = () => switchModel('fbx');
}

// ===== 主循环 =====
const clock = new THREE.Clock();
let frameCount = 0, fpsTime = 0, lastFps = 0;

function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);

    frameCount++; fpsTime += dt;
    if (fpsTime >= 0.5) { lastFps = Math.round(frameCount / fpsTime); frameCount = 0; fpsTime = 0; }

    if (ikSphere && robot && !isDragging) {
        if (ikSphere.position.distanceTo(lastIkSpherePos) > 0.0001) {
            if (!ikActive) { ikActive = true; trajectory.isPlaying = false; }
            robot.solveIK(ikSphere.position);
            // 只在非拖拽时同步球到末端
            ikSphere.position.copy(robot.getEndEffectorPosition());
            lastIkSpherePos.copy(ikSphere.position);
            updateIkStatus();
        }
    }

    if (trajectory) {
        trajectory.updateRecording(dt);
        trajectory.update(dt);

        // 播放时隐藏 IK 球
        if (ikSphere) ikSphere.visible = !trajectory.isPlaying;
    }

    if (trajectory) {
        ui.fps.textContent = lastFps;
        ui.progress.textContent = `${Math.round(trajectory.getProgress() * 100)}%`;
    }

    // 同步关节滑动条
    if (robot && (ikActive || trajectory?.isPlaying)) {
        syncSlidersToRobot();
    }

    controls.update();
    renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (trajectory) trajectory.onResize(window.innerWidth, window.innerHeight);
});

function addHint() {
    const hint = document.createElement('div');
    hint.id = 'hint';
    hint.innerHTML = '拖拽青色圆球 → IK | 右键旋转 | 滚轮缩放';
    document.getElementById('app').appendChild(hint);
}

// ===== 启动 =====
createJointSliders();
tryLoadModel();
animate();
