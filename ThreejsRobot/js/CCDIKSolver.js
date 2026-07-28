import * as THREE from 'three';

/**
 * CCD IK 求解器（Unity 方式）
 * 局部坐标系：localQuat = initialLocalQuat * AngleAxis(angle, Z)
 */
export class CCDIKSolver {
    static solve(joints, endEffector, target, maxIterations = 50, tolerance = 0.001) {
        const angles = joints.map(j => this.extractAngle(j));

        for (let iter = 0; iter < maxIterations; iter++) {
            const endPos = new THREE.Vector3();
            endEffector.getWorldPosition(endPos);

            if (endPos.distanceTo(target) < tolerance) break;

            for (let i = joints.length - 1; i >= 0; i--) {
                const joint = joints[i];
                const axis = joint.axis || new THREE.Vector3(0, 0, 1);

                joint.object.updateMatrixWorld(true);

                // 关节自身 Z 轴在世界空间的方向
                const worldAxis = axis.clone().transformDirection(joint.object.matrixWorld).normalize();

                const jointPos = new THREE.Vector3();
                joint.object.getWorldPosition(jointPos);

                const toEnd = endPos.clone().sub(jointPos);
                const toTarget = target.clone().sub(jointPos);

                const projEnd = toEnd.clone().projectOnPlane(worldAxis);
                const projTarget = toTarget.clone().projectOnPlane(worldAxis);

                if (projEnd.lengthSq() < 1e-8 || projTarget.lengthSq() < 1e-8) continue;

                const cross = new THREE.Vector3().crossVectors(projEnd, projTarget);
                const sign = Math.sign(cross.dot(worldAxis));
                const delta = projEnd.angleTo(projTarget) * sign;

                angles[i] += THREE.MathUtils.radToDeg(delta);
                angles[i] = THREE.MathUtils.clamp(angles[i], joint.min, joint.max);

                // 应用：initialLocalQuat * AngleAxis(angle, Z)
                this.applyAngle(joint, angles[i]);

                endEffector.getWorldPosition(endPos);
            }
        }

        return angles;
    }

    /**
     * 应用角度（Unity 方式）
     * localQuat = initialLocalQuat * AngleAxis(angle, localZ)
     */
    static applyAngle(joint, angleDeg) {
        const axis = joint.axis || new THREE.Vector3(0, 0, 1);
        const angleRad = THREE.MathUtils.degToRad(angleDeg);
        const jointRot = new THREE.Quaternion().setFromAxisAngle(axis, angleRad);
        joint.object.quaternion.copy(joint.initialLocalQuat).multiply(jointRot);
    }

    /**
     * 提取当前关节角度（Unity 方式）
     * delta = inverse(initialLocalQuat) * currentLocalQuat
     * angle = atan2(dot(delta.xyz, axis), delta.w)
     */
    static extractAngle(joint) {
        const currentQuat = joint.object.quaternion;
        const initialQuat = joint.initialLocalQuat;
        const axis = joint.axis || new THREE.Vector3(0, 0, 1);

        const delta = initialQuat.clone().invert().multiply(currentQuat);
        const qxyz = new THREE.Vector3(delta.x, delta.y, delta.z);
        const sinHalf = qxyz.dot(axis);
        const cosHalf = delta.w;
        let angle = 2 * Math.atan2(sinHalf, cosHalf);
        angle = THREE.MathUtils.radToDeg(angle);

        while (angle > 180) angle -= 360;
        while (angle < -180) angle += 360;

        return angle;
    }
}
