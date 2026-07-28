using UnityEngine;

/// <summary>
/// CCD IK 求解器（v4 — 简化版）。
/// 所有关节绕自身 Z 轴旋转。
/// 直接用 joint.TransformDirection(Z) 获取世界旋转轴。
/// </summary>
public static class CCDIKSolver
{
    public static float[] Solve(
        Transform[] joints,
        JointConfig[] jointConfigs,
        Quaternion[] initialRots,
        Vector3 target,
        Transform endEffector,
        int maxIterations = 50,
        float tolerance = 0.001f)
    {
        int n = joints.Length;
        float[] angles = new float[n];

        // 读取当前角度
        for (int i = 0; i < n; i++)
            angles[i] = ExtractAngle(joints[i].localRotation, initialRots[i], jointConfigs[i].rotationAxis);

        for (int iter = 0; iter < maxIterations; iter++)
        {
            if (Vector3.Distance(endEffector.position, target) < tolerance)
                break;

            for (int i = n - 1; i >= 0; i--)
            {
                if (joints[i] == null) continue;

                JointConfig config = jointConfigs[i];

                // 关节自身 Z 轴在世界空间的方向
                Vector3 axisWorld = joints[i].TransformDirection(config.rotationAxis);

                Vector3 toEnd = endEffector.position - joints[i].position;
                Vector3 toTarget = target - joints[i].position;

                // 投影到垂直于旋转轴的平面
                Vector3 projEnd = Vector3.ProjectOnPlane(toEnd, axisWorld);
                Vector3 projTarget = Vector3.ProjectOnPlane(toTarget, axisWorld);

                if (projEnd.sqrMagnitude < 1e-8f || projTarget.sqrMagnitude < 1e-8f)
                    continue;

                // 需要旋转的角度
                float delta = Vector3.SignedAngle(projEnd, projTarget, axisWorld);

                angles[i] += delta;
                angles[i] = config.ClampAngle(angles[i]);

                // 应用：initialRot * AngleAxis(angle, localZ)
                joints[i].localRotation = initialRots[i] * Quaternion.AngleAxis(angles[i], config.rotationAxis);
            }
        }

        return angles;
    }

    /// <summary>
    /// 从 localRotation 提取关节角度。
    /// 关节旋转 = Inverse(initialRot) * currentRot
    /// 提取绕 localAxis 的分量。
    /// </summary>
    public static float ExtractAngle(Quaternion currentLocalRot, Quaternion initialLocalRot, Vector3 localAxis)
    {
        Quaternion delta = Quaternion.Inverse(initialLocalRot) * currentLocalRot;

        // atan2 提取绕指定轴的角度
        Vector3 qxyz = new Vector3(delta.x, delta.y, delta.z);
        float sinHalf = Vector3.Dot(qxyz, localAxis);
        float cosHalf = delta.w;
        float angle = 2f * Mathf.Atan2(sinHalf, cosHalf) * Mathf.Rad2Deg;

        while (angle > 180f) angle -= 360f;
        while (angle < -180f) angle += 360f;

        return angle;
    }
}
