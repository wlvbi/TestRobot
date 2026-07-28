using UnityEngine;

/// <summary>
/// 7 轴关节运动轨迹定义（ScriptableObject）。
/// 每根关节用一条 AnimationCurve 定义 角度-时间 映射。
/// 在 Inspector 中编辑曲线即可设计运动。
/// </summary>
[CreateAssetMenu(fileName = "NewJointTrajectory", menuName = "Robot/Joint Trajectory")]
public class JointTrajectory : ScriptableObject
{
    [Header("轨迹参数")]
    [Tooltip("轨迹总时长（秒）")]
    public float duration = 5f;

    [Tooltip("是否循环播放")]
    public bool loop = true;

    [Header("关节曲线（7条，每条对应一根关节）")]
    [Tooltip("每条曲线: X轴=时间(0~duration), Y轴=关节角度(度)")]
    public AnimationCurve[] jointCurves = new AnimationCurve[7];

    [Header("末端轨迹（LineRenderer 用）")]
    [Tooltip("末端执行器的世界坐标点位序列")]
    public Vector3[] trailPoints;

    void OnEnable()
    {
        // 确保曲线数组始终有 7 个元素
        if (jointCurves == null || jointCurves.Length != 7)
        {
            jointCurves = new AnimationCurve[7];
            for (int i = 0; i < 7; i++)
            {
                jointCurves[i] = CreateDefaultCurve(i);
            }
        }
    }

    /// <summary>
    /// 创建默认曲线：不同关节使用不同频率的正弦波，形成差异化运动
    /// </summary>
    static AnimationCurve CreateDefaultCurve(int jointIndex)
    {
        float freq = 0.5f + jointIndex * 0.15f; // 每根关节频率递增
        float amp = 30f - jointIndex * 3f;       // 每根关节幅度递减
        int keyCount = 20;
        Keyframe[] keys = new Keyframe[keyCount];

        for (int k = 0; k < keyCount; k++)
        {
            float t = (float)k / (keyCount - 1) * 5f; // 0~5 秒
            float angle = amp * Mathf.Sin(2f * Mathf.PI * freq * t);
            keys[k] = new Keyframe(t, angle);
        }

        AnimationCurve curve = new AnimationCurve(keys);

        // 平滑切线
        for (int k = 0; k < keyCount; k++)
        {
            curve.SmoothTangents(k, 0f);
        }

        return curve;
    }

    /// <summary>
    /// 在指定时间采样所有关节角度
    /// </summary>
    /// <param name="time">采样时间</param>
    /// <returns>7 个关节角度数组</returns>
    public float[] Sample(float time)
    {
        float[] angles = new float[7];
        for (int i = 0; i < 7; i++)
        {
            angles[i] = (jointCurves[i] != null) ? jointCurves[i].Evaluate(time) : 0f;
        }
        return angles;
    }

    /// <summary>
    /// 重置为默认曲线
    /// </summary>
    [ContextMenu("Reset to Default Curves")]
    public void ResetToDefaults()
    {
        for (int i = 0; i < 7; i++)
        {
            jointCurves[i] = CreateDefaultCurve(i);
        }
    }
}
