import * as THREE from 'three';

/**
 * 跟随机器人：延迟跟随 Leader 的关节角度
 */
export class FollowerRobot {
    /**
     * @param {THREE.Scene} scene
     * @param {RobotArm} leader - Leader 机器人
     * @param {number} color - 颜色
     */
    constructor(scene, leader, color = 0xff6688) {
        this.scene = scene;
        this.leader = leader;

        // 创建跟随机器人
        this.robot = new (leader.constructor)(scene, 'follower', color);
        this.robot.group.position.x = 2.0;

        this.followDelay = 1.0;
        this.smoothSpeed = 15;
        this.history = []; // [{time, angles}]

        this.targetAngles = new Array(7).fill(0);
    }

    update(dt) {
        if (!this.robot || !this.robot.joints || this.robot.joints.length === 0) return;
        if (!this.leader || !this.leader.joints || this.leader.joints.length === 0) return;

        const now = performance.now() / 1000;

        // 记录 Leader 的角度
        this.history.push({
            time: now,
            angles: this.leader.currentAngles.slice(),
        });

        // 保留延迟时间内的历史
        while (this.history.length > 1 &&
               this.history[0].time < now - this.followDelay - 0.1) {
            this.history.shift();
        }

        // 查找延迟时间前的角度
        if (this.history.length === 0) return;

        const targetTime = now - this.followDelay;
        let targetAngles = this.history[0].angles;

        if (this.followDelay <= 0) {
            targetAngles = this.leader.currentAngles.slice();
        } else {
            // 插值
            for (let i = 0; i < this.history.length - 1; i++) {
                if (this.history[i].time <= targetTime && this.history[i + 1].time >= targetTime) {
                    const t0 = this.history[i].time;
                    const t1 = this.history[i + 1].time;
                    const k = (targetTime - t0) / (t1 - t0);
                    targetAngles = [];
                    for (let j = 0; j < 7; j++) {
                        targetAngles.push(
                            this.history[i].angles[j] +
                            (this.history[i + 1].angles[j] - this.history[i].angles[j]) * k
                        );
                    }
                    break;
                }
            }
        }

        this.targetAngles = targetAngles;

        // 平滑插值应用到 Follower
        for (let i = 0; i < 7; i++) {
            const current = this.robot.currentAngles[i];
            const target = targetAngles[i];
            const newAngle = current + (target - current) * Math.min(1, dt * this.smoothSpeed);

            // 直接设置四元数
            const joint = this.robot.joints[i];
            const clamped = THREE.MathUtils.clamp(newAngle, joint.min, joint.max);
            this.robot.currentAngles[i] = clamped;

            const axis = joint.axis;
            const angleRad = THREE.MathUtils.degToRad(clamped);
            const delta = new THREE.Quaternion().setFromAxisAngle(axis, angleRad);
            joint.object.quaternion.copy(joint.initialQuat).multiply(delta);
        }
    }

    setDelay(delay) {
        this.followDelay = delay;
    }

    setVisible(visible) {
        this.robot.setVisible(visible);
    }

    dispose() {
        this.robot.dispose();
    }
}
