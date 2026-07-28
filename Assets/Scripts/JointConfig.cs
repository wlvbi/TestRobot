using System;
using UnityEngine;

/// <summary>
/// 单根关节的配置参数
/// </summary>
[Serializable]
public class JointConfig
{
    [Tooltip("关节索引 (0-6)，对应 Link1~Link7")]
    public int jointIndex;

    [Tooltip("关节在局部坐标系下的旋转轴")]
    public Vector3 rotationAxis = Vector3.forward; // 默认 Z 轴

    [Tooltip("关节角度下限 (度)")]
    public float minAngle = -180f;

    [Tooltip("关节角度上限 (度)")]
    public float maxAngle = 180f;

    [Tooltip("关节初始角度 (度)")]
    public float initialAngle = 0f;

    /// <summary>
    /// 限制角度在有效范围内
    /// </summary>
    public float ClampAngle(float angle)
    {
        return Mathf.Clamp(angle, minAngle, maxAngle);
    }

    /// <summary>
    /// 根据角度生成局部旋转四元数
    /// </summary>
    public Quaternion GetRotation(float angle)
    {
        return Quaternion.AngleAxis(angle, rotationAxis);
    }
}
