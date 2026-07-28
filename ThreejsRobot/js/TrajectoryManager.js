import * as THREE from 'three';
import { Line2 } from 'three/addons/lines/Line2.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineGeometry } from 'three/addons/lines/LineGeometry.js';

/**
 * 轨迹管理：录制、回放、轨迹线显示
 */
export class TrajectoryManager {
    /**
     * @param {THREE.Scene} scene
     * @param {RobotArm} robot - Leader 机器人
     */
    constructor(scene, robot) {
        this.scene = scene;
        this.robot = robot;

        // 录制数据
        this.isRecording = false;
        this.recordedTimes = [];
        this.recordedAngles = []; // [sample][7]
        this.recordInterval = 0.02;
        this.recordTimer = 0;
        this.recordStartTime = 0;

        // 回放
        this.isPlaying = false;
        this.elapsedTime = 0;
        this.duration = 0;
        this.playbackSpeed = 1.0;
        this.loop = false;

        // 轨迹线
        this.previewLine = null;   // 黄色预览
        this.playbackLine = null;  // 绿色播放
        this.ikTrailLine = null;   // 橙色 IK 拖拽轨迹
        this.ikTrailPoints = [];
        this.playbackTrailPoints = [];
        this.showTrail = true;

        this._createTrailLines();
    }

    _createTrailLines() {
        // 黄色预览线 - 始终显示
        this.previewLine = this._makeLine(0xffeb3b, 0.004);
        // 绿色播放线 - 粗线
        this.playbackLine = this._makeThickLine(0x4caf50, 5);
        this.playbackLine.visible = false;
        // 橙色 IK 轨迹线
        this.ikTrailLine = this._makeLine(0xff9800, 0.008);
        this.ikTrailLine.visible = false;
    }

    _makeLine(color, width) {
        const geo = new THREE.BufferGeometry();
        const positions = new Float32Array(3000 * 3);
        geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geo.setDrawRange(0, 0);

        const mat = new THREE.LineBasicMaterial({
            color: color,
            linewidth: 1,
        });

        const line = new THREE.Line(geo, mat);
        this.scene.add(line);
        return line;
    }

    _makeThickLine(color, width) {
        const geo = new LineGeometry();
        geo.setPositions(new Float32Array(3000 * 3));

        const mat = new LineMaterial({
            color: color,
            linewidth: width,
            resolution: new THREE.Vector2(window.innerWidth, window.innerHeight),
        });

        const line = new Line2(geo, mat);
        this.scene.add(line);
        return line;
    }

    // ---- 录制 ----

    startRecording() {
        this.isRecording = true;
        this.recordedTimes = [];
        this.recordedAngles = [];
        this.recordTimer = 0;
        this.recordStartTime = performance.now() / 1000;
        this.ikTrailPoints = [];
        this.ikTrailLine.visible = true;
        this._updateIkTrailLine();
    }

    stopRecording() {
        this.isRecording = false;
        this.duration = this.recordedTimes[this.recordedTimes.length - 1] || 0;
        this.ikTrailLine.visible = false;
    }

    updateRecording(dt) {
        if (!this.isRecording) return;

        this.recordTimer += dt;
        if (this.recordTimer >= this.recordInterval) {
            this.recordTimer = 0;
            const t = performance.now() / 1000 - this.recordStartTime;
            this.recordedTimes.push(t);
            this.recordedAngles.push([...this.robot.currentAngles]);

            // 记录末端位置到 IK 轨迹
            this.ikTrailPoints.push(this.robot.getEndEffectorPosition().toArray());
            this._updateIkTrailLine();
        }
    }

    _updateIkTrailLine() {
        if (!this.ikTrailLine) return;
        const pts = this.ikTrailPoints;
        const positions = this.ikTrailLine.geometry.attributes.position.array;
        for (let i = 0; i < pts.length && i < 1000; i++) {
            positions[i * 3] = pts[i][0];
            positions[i * 3 + 1] = pts[i][1];
            positions[i * 3 + 2] = pts[i][2];
        }
        this.ikTrailLine.geometry.setDrawRange(0, Math.min(pts.length, 1000));
        this.ikTrailLine.geometry.attributes.position.needsUpdate = true;
    }

    // ---- 回放 ----

    play() {
        this.isPlaying = true;
        this.elapsedTime = 0;
        this.playbackTrailPoints = [];
        // 先隐藏，等有足够点数再显示
        this.playbackLine.visible = false;
        this._updatePlaybackLine();
        console.log(`[Trajectory] Play: duration=${this.duration}, samples=${this.recordedAngles.length}`);
    }

    stop() {
        this.isPlaying = false;
        this.playbackLine.visible = false;
    }

    init() {
        this.isPlaying = false;
        this.elapsedTime = 0;
        this.playbackTrailPoints = [];
        this.playbackLine.visible = false;
        this._updatePlaybackLine();
        this.ikTrailPoints = [];
        this.ikTrailLine.visible = false;
        this._updateIkTrailLine();

        // 回到轨迹起点
        if (this.recordedAngles.length > 0) {
            this.robot.applyJointAngles(this.recordedAngles[0]);
        } else {
            this.robot.resetToInit();
        }
    }

    update(dt) {
        if (!this.isPlaying || this.recordedAngles.length === 0) return;

        this.elapsedTime += dt * this.playbackSpeed;
        let t = this.elapsedTime;

        if (!this.loop && t >= this.duration) {
            t = this.duration;
            this.isPlaying = false;
        } else if (this.loop) {
            t = t % this.duration;
        }

        // 插值采样
        const angles = this._sample(t);
        this.robot.applyJointAngles(angles);

        if (this.elapsedTime < 0.1) {
            console.log(`[Traj] t=${t.toFixed(3)} angles=[${angles.map(a => a.toFixed(1)).join(',')}]`);
        }

        // 记录播放轨迹
        const ee = this.robot.getEndEffectorPosition();
        if (this.playbackTrailPoints.length === 0 ||
            this.playbackTrailPoints[this.playbackTrailPoints.length - 1].distanceTo(ee) > 0.005) {
            this.playbackTrailPoints.push(ee);
            this._updatePlaybackLine();
        }
    }

    _sample(t) {
        const times = this.recordedTimes;
        const angles = this.recordedAngles;
        if (times.length === 0) return new Array(7).fill(0);

        if (t <= times[0]) return [...angles[0]];
        if (t >= times[times.length - 1]) return [...angles[angles.length - 1]];

        // 二分查找
        let lo = 0, hi = times.length - 1;
        while (lo < hi - 1) {
            const mid = (lo + hi) >> 1;
            if (times[mid] <= t) lo = mid;
            else hi = mid;
        }

        const t0 = times[lo], t1 = times[hi];
        const k = (t - t0) / (t1 - t0);
        const result = [];
        for (let j = 0; j < 7; j++) {
            result.push(angles[lo][j] + (angles[hi][j] - angles[lo][j]) * k);
        }
        return result;
    }

    _updatePlaybackLine() {
        if (!this.playbackLine) return;
        const pts = this.playbackTrailPoints;
        const positions = [];
        for (let i = 0; i < pts.length && i < 1000; i++) {
            positions.push(pts[i].x, pts[i].y, pts[i].z);
        }
        if (positions.length >= 6) {
            const geo = new LineGeometry();
            geo.setPositions(positions);
            this.playbackLine.geometry.dispose();
            this.playbackLine.geometry = geo;
            this.playbackLine.computeLineDistances();
            this.playbackLine.visible = true;
        }
    }

    /**
     * 生成默认演示轨迹（正弦波）
     */
    generateDemoTrajectory(duration = 5) {
        this.duration = duration;
        this.recordedTimes = [];
        this.recordedAngles = [];

        const sampleCount = 200;
        for (let s = 0; s <= sampleCount; s++) {
            const t = (s / sampleCount) * duration;
            this.recordedTimes.push(t);
            const angles = [];
            // 7 根关节：不同频率、幅度、相位，模拟实际运动
            const configs = [
                { freq: 0.4, amp: 45, phase: 0 },      // J0: 底座旋转
                { freq: 0.6, amp: 30, phase: 0.5 },     // J1: 肩部
                { freq: 0.8, amp: 25, phase: 1.0 },     // J2: 肘部
                { freq: 1.0, amp: 20, phase: 1.5 },     // J3: 腕部1
                { freq: 1.2, amp: 15, phase: 2.0 },     // J4: 腕部2
                { freq: 1.5, amp: 10, phase: 2.5 },     // J5: 腕部3
                { freq: 2.0, amp: 8,  phase: 3.0 },     // J6: 末端
            ];
            for (let j = 0; j < 7; j++) {
                const c = configs[j];
                angles.push(c.amp * Math.sin(2 * Math.PI * c.freq * t / duration + c.phase));
            }
            this.recordedAngles.push(angles);
        }

        this.updatePreviewLine();
        console.log(`[Trajectory] Default trajectory: ${duration}s, ${sampleCount} samples`);
    }

    /**
     * 计算预览轨迹(从录制数据采样)
     */
    updatePreviewLine() {
        if (!this.previewLine) return;
        const pts = [];
        const samples = 100;
        for (let i = 0; i < samples; i++) {
            const t = (i / (samples - 1)) * this.duration;
            const angles = this._sample(t);
            // 临时应用角度计算末端位置
            const savedAngles = this.robot.currentAngles.slice();
            this.robot.applyJointAngles(angles);
            pts.push(this.robot.getEndEffectorPosition());
            this.robot.applyJointAngles(savedAngles);
        }

        const positions = this.previewLine.geometry.attributes.position.array;
        for (let i = 0; i < pts.length; i++) {
            positions[i * 3] = pts[i].x;
            positions[i * 3 + 1] = pts[i].y;
            positions[i * 3 + 2] = pts[i].z;
        }
        this.previewLine.geometry.setDrawRange(0, pts.length);
        this.previewLine.geometry.attributes.position.needsUpdate = true;
    }

    setShowTrail(show) {
        this.showTrail = show;
        if (!show) {
            if (this.previewLine) this.previewLine.visible = false;
            if (this.playbackLine) this.playbackLine.visible = false;
            if (this.ikTrailLine) this.ikTrailLine.visible = false;
        } else {
            // previewLine 始终显示
            if (this.previewLine) this.previewLine.visible = true;
            // playbackLine 和 ikTrailLine 由状态控制
        }
    }

    clearTrails() {
        this.isRecording = false;
        this.isPlaying = false;
        this.ikTrailPoints = [];
        this.playbackTrailPoints = [];
        this.playbackLine.visible = false;
        this.ikTrailLine.visible = false;
        this._updateIkTrailLine();
        this._updatePlaybackLine();
        console.log('[Trajectory] Trails cleared, recording/playback stopped');
    }

    getProgress() {
        if (this.duration <= 0) return 0;
        return Math.min(1, this.elapsedTime / this.duration);
    }

    getSampleCount() {
        return this.recordedAngles.length;
    }

    /**
     * 导出轨迹为 JSON
     */
    exportTrajectory() {
        return {
            duration: this.duration,
            times: this.recordedTimes,
            angles: this.recordedAngles,
            trailPoints: this.ikTrailPoints,
        };
    }

    /**
     * 导入轨迹
     */
    importTrajectory(data) {
        this.clearTrails();
        this.duration = data.duration;
        this.recordedTimes = data.times;
        this.recordedAngles = data.angles;
        this.ikTrailPoints = data.trailPoints || [];
        // 导入后预览线显示（用户需要看到轨迹路径）
        this.previewLine.visible = true;
        this.updatePreviewLine();
    }

    dispose() {
        if (this.previewLine) { this.previewLine.geometry.dispose(); this.previewLine.material.dispose(); this.scene.remove(this.previewLine); }
        if (this.playbackLine) { this.playbackLine.geometry.dispose(); this.playbackLine.material.dispose(); this.scene.remove(this.playbackLine); }
        if (this.ikTrailLine) { this.ikTrailLine.geometry.dispose(); this.ikTrailLine.material.dispose(); this.scene.remove(this.ikTrailLine); }
    }

    onResize(w, h) {
        if (this.playbackLine) this.playbackLine.material.resolution.set(w, h);
    }
}
