using UnityEngine;
using System.Collections.Generic;

/// <summary>
/// Follower 机器人运动模仿器（坐标系修正版）。
/// 读取 Leader 的关节角度并应用，正确保持 FBX 初始旋转。
/// </summary>
[RequireComponent(typeof(RobotChainBuilder))]
public class RobotFollower : MonoBehaviour
{
    [Header("跟随目标")]
    public RobotJointController leader;

    [Header("跟随模式")]
    public float followDelay = 1f;
    [Range(1f, 50f)]
    public float smoothSpeed = 15f;
    public FollowMode followMode = FollowMode.Smooth;

    private RobotChainBuilder chainBuilder;
    private Transform[] jointLinks = new Transform[7];
    private Quaternion[] initialRots = new Quaternion[7];
    private JointConfig[] leaderConfigs;
    private Queue<StampedAngles> history = new Queue<StampedAngles>();

    public enum FollowMode { Instant, Smooth }

    private struct StampedAngles
    {
        public float timestamp;
        public float[] angles;
    }

    void Awake()
    {
        chainBuilder = GetComponent<RobotChainBuilder>();
        Invoke(nameof(Initialize), 0.2f);
    }

    void Initialize()
    {
        for (int i = 0; i < 7; i++)
        {
            jointLinks[i] = chainBuilder.links[i + 1];
            initialRots[i] = chainBuilder.initialLocalRots[i + 1];
        }

        if (leader != null)
            leaderConfigs = leader.GetJointConfigs();
        else
            Debug.LogError("[RobotFollower] Leader not assigned!");

        Debug.Log("[RobotFollower] Initialized.");
    }

    void LateUpdate()
    {
        if (leader == null || leaderConfigs == null) return;

        float[] targetAngles;

        if (followDelay <= 0f)
        {
            targetAngles = leader.GetCurrentJointAngles();
        }
        else
        {
            float now = Time.time;
            history.Enqueue(new StampedAngles
            {
                timestamp = now,
                angles = leader.GetCurrentJointAngles()
            });

            while (history.Count > 1 && history.Peek().timestamp < now - followDelay)
                history.Dequeue();

            targetAngles = history.Peek().angles;
        }

        ApplyAngles(targetAngles);
    }

    void ApplyAngles(float[] targetAngles)
    {
        for (int i = 0; i < 7; i++)
        {
            if (jointLinks[i] == null || leaderConfigs[i] == null) continue;

            // ★ 关键：保持初始旋转，叠加关节旋转
            Quaternion targetRot = initialRots[i] * Quaternion.AngleAxis(targetAngles[i], leaderConfigs[i].rotationAxis);

            switch (followMode)
            {
                case FollowMode.Instant:
                    jointLinks[i].localRotation = targetRot;
                    break;
                case FollowMode.Smooth:
                    jointLinks[i].localRotation = Quaternion.Slerp(
                        jointLinks[i].localRotation, targetRot,
                        Time.deltaTime * smoothSpeed);
                    break;
            }
        }
    }
}
