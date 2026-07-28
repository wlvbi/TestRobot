import * as THREE from 'three';
import { CCDIKSolver } from './CCDIKSolver.js';

export class RobotArm {
    constructor(scene, name = 'robot', color = 0x6ab0ff, fbxLinks = null) {
        this.scene = scene;
        this.name = name;
        this.color = color;
        this.group = new THREE.Group();
        this.group.name = name;
        scene.add(this.group);

        this.joints = [];
        this.links = [];
        this.endEffector = null;
        this.currentAngles = new Array(7).fill(0);
        this.defaultAngles = [0, -40.78, -0.02, 90.33, 0.09, -39.89, 0];
        this.initialLocalQuats = [];

        if (fbxLinks && fbxLinks.length >= 2) {
            this._buildFromFBX(fbxLinks);
        } else {
            this._build();
        }
    }

    /**
     * 从 FBX Link 构建（Unity 方式：重定父级 + 保存初始局部四元数）
     */
    _buildFromFBX(fbxLinks) {
        for (let i = 0; i < fbxLinks.length; i++) {
            this.links.push(fbxLinks[i].object);
        }

        // 重定父级：Link0 → Link1 → Link2 → ... → Link7
        for (let i = 1; i < this.links.length; i++) {
            const child = this.links[i];
            const parentLink = this.links[i - 1];

            // 保存世界变换
            child.updateMatrixWorld(true);
            parentLink.updateMatrixWorld(true);
            const worldPos = new THREE.Vector3();
            const worldQuat = new THREE.Quaternion();
            child.getWorldPosition(worldPos);
            child.getWorldQuaternion(worldQuat);

            // 挂到父 Link 下
            parentLink.add(child);

            // ★ Unity: position=worldPos(世界), rotation=worldRot(世界)
            // ★ Three.js: 需要手动转为局部坐标
            // 位置: 用 worldToLocal 把世界坐标转为父级局部坐标
            parentLink.updateMatrixWorld(true);
            child.position.copy(parentLink.worldToLocal(worldPos.clone()));
            // 旋转: 局部四元数 = 逆(父世界四元数) * 世界四元数
            const parentWorldQuat = new THREE.Quaternion();
            parentLink.getWorldQuaternion(parentWorldQuat);
            child.quaternion.copy(parentWorldQuat.invert().multiply(worldQuat));
        }

        // ★ 重定父级之后，保存每个 Link 的初始 localQuaternion（和 Unity 一致）
        for (let i = 0; i < this.links.length; i++) {
            this.initialLocalQuats.push(this.links[i].quaternion.clone());
        }

        // 可动关节 Link1~Link7
        const jointLimits = [
            { min: -160, max: 160 },   // A1
            { min: -130, max: 130 },   // A2
            { min: -170, max: 170 },   // A3
            { min: -107, max: 154 },   // A4
            { min: -170, max: 170 },   // A5
            { min: -80,  max: 260 },   // A6
            { min: -170, max: 170 },   // A7
        ];
        for (let i = 1; i < this.links.length; i++) {
            const limits = jointLimits[i - 1] || { min: -180, max: 180 };
            this.joints.push({
                object: this.links[i],
                axis: new THREE.Vector3(0, 0, 1),
                min: limits.min,
                max: limits.max,
                initialLocalQuat: this.initialLocalQuats[i],
            });
            this.currentAngles[i - 1] = 0;
        }

        // 末端执行器：复用模型自身的末端 mesh（原 FBX 中的 Mesh_127），
        // 不再额外创建球体——米制下球体会被放大到 ~1.3m，尺寸错误
        const lastLink = this.links[this.links.length - 1];
        this.endEffector = lastLink;

        this.axesHelper = null;
    }

    _build() {
        const linkLengths = [0.3, 0.5, 0.4, 0.4, 0.3, 0.2, 0.15];
        const initialRots = [
            new THREE.Euler(0, 0, 0),
            new THREE.Euler(0, 0, 0),
            new THREE.Euler(Math.PI / 2, 0, 0),
            new THREE.Euler(0, 0, 0),
            new THREE.Euler(-Math.PI / 2, 0, 0),
            new THREE.Euler(0, 0, 0),
            new THREE.Euler(Math.PI / 2, 0, 0),
        ];

        let parent = this.group;
        for (let i = 0; i < 7; i++) {
            const link = new THREE.Group();
            link.name = `Link${i + 1}`;
            parent.add(link);

            link.add(this._createJointMesh(this.color));
            const arm = this._createArmMesh(linkLengths[i]);
            arm.position.y = linkLengths[i] / 2;
            link.add(arm);

            const initialQuat = new THREE.Quaternion().setFromEuler(initialRots[i]);
            link.quaternion.copy(initialQuat);

            this.initialLocalQuats.push(initialQuat.clone());
            this.links.push(link);

            if (i > 0) {
                const procLimits = [
                    { min: -130, max: 130 },
                    { min: -170, max: 170 },
                    { min: -107, max: 154 },
                    { min: -170, max: 170 },
                    { min: -80,  max: 260 },
                    { min: -170, max: 170 },
                ];
                const limits = procLimits[i - 1] || { min: -180, max: 180 };
                this.joints.push({
                    object: link,
                    axis: new THREE.Vector3(0, 0, 1),
                    min: limits.min,
                    max: limits.max,
                    initialLocalQuat: initialQuat.clone(),
                });
            }

            const next = new THREE.Group();
            next.name = `Joint${i + 1}_child`;
            next.position.y = linkLengths[i];
            link.add(next);
            parent = next;
        }

        const ee = new THREE.Mesh(
            new THREE.SphereGeometry(0.06, 16, 16),
            new THREE.MeshStandardMaterial({ color: 0x2196f3, emissive: 0x2196f3, emissiveIntensity: 0.3 })
        );
        ee.name = 'EndEffector';
        parent.add(ee);
        this.endEffector = ee;
    }

    _createJointMesh(color) {
        const geo = new THREE.CylinderGeometry(0.08, 0.08, 0.12, 24);
        const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.6, roughness: 0.3 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = Math.PI / 2;
        return mesh;
    }

    _createArmMesh(length) {
        const geo = new THREE.BoxGeometry(0.1, length, 0.1);
        const mat = new THREE.MeshStandardMaterial({ color: 0x888899, metalness: 0.5, roughness: 0.4 });
        return new THREE.Mesh(geo, mat);
    }

    /**
     * 应用关节角度（Unity 方式：localQuat = initialLocalQuat * AngleAxis(angle, Z)）
     */
    applyJointAngles(angles) {
        for (let i = 0; i < this.joints.length && i < angles.length; i++) {
            const joint = this.joints[i];
            const clamped = THREE.MathUtils.clamp(angles[i], joint.min, joint.max);
            this.currentAngles[i] = clamped;

            const angleRad = THREE.MathUtils.degToRad(clamped);
            const jointRot = new THREE.Quaternion().setFromAxisAngle(joint.axis, angleRad);
            joint.object.quaternion.copy(joint.initialLocalQuat).multiply(jointRot);
        }
    }

    readCurrentAngles() {
        return this.joints.map(j => CCDIKSolver.extractAngle(j));
    }

    getEndEffectorPosition() {
        const pos = new THREE.Vector3();
        this.endEffector.getWorldPosition(pos);
        return pos;
    }

    solveIK(target) {
        const angles = CCDIKSolver.solve(this.joints, this.endEffector, target, 50, 0.0005);

        for (let i = 0; i < angles.length; i++) {
            const delta = angles[i] - this.currentAngles[i];
            const clampedDelta = THREE.MathUtils.clamp(delta, -90, 90);
            this.currentAngles[i] += clampedDelta;
            CCDIKSolver.applyAngle(this.joints[i], this.currentAngles[i]);
        }

        return this.currentAngles.slice();
    }

    resetToInit() {
        this.applyJointAngles(this.defaultAngles);
    }

    setVisible(visible) {
        this.group.visible = visible;
    }

    showJointAxes(show) {
        if (show && !this.axesHelper) {
            this.axesHelper = [];
            const targetSize = 0.1; // 世界空间目标长度(米)，不受模型内部缩放影响
            for (const joint of this.joints) {
                const axes = new THREE.AxesHelper(targetSize);
                // 抵消父级缩放(模型内部 2.54 节点)，使轴在世界里保持 targetSize
                joint.object.updateWorldMatrix(true, false);
                const ws = new THREE.Vector3();
                joint.object.getWorldScale(ws);
                if (Math.abs(ws.x) > 1e-6 && Math.abs(ws.y) > 1e-6 && Math.abs(ws.z) > 1e-6) {
                    axes.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
                }
                // 始终绘制在最上层，避免被机器人 mesh 遮挡导致看不到
                axes.renderOrder = 999;
                const mats = Array.isArray(axes.material) ? axes.material : [axes.material];
                mats.forEach(m => { m.depthTest = false; m.depthWrite = false; });
                joint.object.add(axes);
                this.axesHelper.push(axes);
            }
        } else if (!show && this.axesHelper) {
            for (const axes of this.axesHelper) axes.parent.remove(axes);
            this.axesHelper = null;
        }
    }

    dispose() {
        this.scene.remove(this.group);
        this.group.traverse(obj => {
            if (obj.geometry) obj.geometry.dispose();
            const disposeMat = m => {
                if (!m) return;
                for (const key in m) {
                    const v = m[key];
                    if (v && v.isTexture) v.dispose();
                }
                m.dispose();
            };
            if (Array.isArray(obj.material)) obj.material.forEach(disposeMat);
            else if (obj.material && obj.material.dispose) disposeMat(obj.material);
        });
    }
}
