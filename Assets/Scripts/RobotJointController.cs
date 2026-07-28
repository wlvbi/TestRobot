using UnityEngine;

/// <summary>
/// Leader 机器人关节驱动器。
/// 用 AnimationCurve 驱动 7 根关节旋转，正确保持 FBX 初始旋转。
/// </summary>
[RequireComponent(typeof(RobotChainBuilder))]
public class RobotJointController : MonoBehaviour
{
    [Header("关节配置")]
    public JointConfig[] jointConfigs = new JointConfig[7];

    [Header("运动轨迹")]
    public JointTrajectory trajectory;

    [Header("播放控制")]
    public bool isPlaying = false;
    [Range(0.1f, 5f)]
    public float playbackSpeed = 1f;

    [Header("轨迹显示")]
    public bool showTrajectoryTrail = true;
    public Color previewColor = Color.yellow;
    public Color playbackTrailColor = Color.green;
    public float trailWidth = 0.004f;
    public float playbackTrailWidth = 0.1f;

    [Header("调试")]
    public bool drawGizmos = true;
    public float gizmoLength = 0.15f;

    private RobotChainBuilder chainBuilder;
    private Transform[] jointLinks = new Transform[7];
    private Quaternion[] initialRots = new Quaternion[7];
    private float[] currentAngles = new float[7];
    private float elapsedTime = 0f;
    private LineRenderer previewLine;    // 黄色预览
    private LineRenderer playbackLine;   // 绿色播放轨迹
    private int playbackTrailCount = 0;

    // IK 激活时暂停轨迹播放
    [HideInInspector] public bool ikOverride = false;

    void Awake()
    {
        chainBuilder = GetComponent<RobotChainBuilder>();
        // 延迟一帧等 RobotChainBuilder 完成
        Invoke(nameof(InitializeJoints), 0.15f);
    }

    /// <summary>
    /// 确保已初始化（Inspector 按钮调用前检查）
    /// </summary>
    void EnsureInitialized()
    {
        if (chainBuilder == null)
            chainBuilder = GetComponent<RobotChainBuilder>();

        // 如果链还没建，先建链
        if (chainBuilder.links[1] == null)
            chainBuilder.BuildChain();

        if (jointLinks[0] == null && chainBuilder.links[1] != null)
            InitializeJoints();
    }

    void InitializeJoints()
    {
        for (int i = 0; i < 7; i++)
        {
            jointLinks[i] = chainBuilder.links[i + 1];
            initialRots[i] = chainBuilder.initialLocalRots[i + 1];
        }

        if (jointConfigs == null || jointConfigs.Length != 7)
            jointConfigs = new JointConfig[7];

        for (int i = 0; i < 7; i++)
        {
            if (jointConfigs[i] == null)
                jointConfigs[i] = new JointConfig();

            if (jointConfigs[i].rotationAxis == Vector3.zero)
                jointConfigs[i].rotationAxis = Vector3.forward;

            jointConfigs[i].jointIndex = i;
        }

        // 初始化时就显示轨迹预览
        UpdatePreviewLine();

        Debug.Log("[RobotJointController] Initialized 7 joints with initial rotations.");
    }

    void Update()
    {
        // 黄色预览线：始终显示
        if (trajectory != null && showTrajectoryTrail)
            UpdatePreviewLine();
        else if (previewLine != null)
            previewLine.enabled = false;

        if (ikOverride || !isPlaying || trajectory == null) return;

        elapsedTime += Time.deltaTime * playbackSpeed;

        float t;
        if (trajectory.loop)
            t = elapsedTime % trajectory.duration;
        else
        {
            t = Mathf.Min(elapsedTime, trajectory.duration);
            if (t >= trajectory.duration)
            {
                isPlaying = false;
                return; // 停止后保留绿线
            }
        }

        float[] angles = trajectory.Sample(t);
        ApplyJointAngles(angles);

        // 绿色播放轨迹：记录末端位置
        RecordPlaybackTrail();
    }

    void ApplyJointAngles(float[] angles)
    {
        for (int i = 0; i < 7; i++)
        {
            if (jointLinks[i] == null || jointConfigs[i] == null) continue;

            float clamped = jointConfigs[i].ClampAngle(angles[i]);
            currentAngles[i] = clamped;

            // ★ 关键：保持初始旋转，叠加关节旋转
            jointLinks[i].localRotation = initialRots[i] * Quaternion.AngleAxis(clamped, jointConfigs[i].rotationAxis);
        }
    }

    /// <summary>
    /// 读取当前关节角度（从实际 Transform 中提取）
    /// </summary>
    public float[] ReadCurrentAngles()
    {
        float[] angles = new float[7];
        for (int i = 0; i < 7; i++)
        {
            if (jointLinks[i] != null && jointConfigs[i] != null)
            {
                angles[i] = CCDIKSolver.ExtractAngle(
                    jointLinks[i].localRotation,
                    initialRots[i],
                    jointConfigs[i].rotationAxis);
            }
        }
        return angles;
    }

    public float[] GetCurrentJointAngles()
    {
        float[] copy = new float[7];
        System.Array.Copy(currentAngles, copy, 7);
        return copy;
    }

    public Quaternion[] GetInitialRots() => initialRots;

    public float GetNormalizedTime()
    {
        if (trajectory == null || trajectory.duration <= 0) return 0f;
        float t = trajectory.loop
            ? elapsedTime % trajectory.duration
            : Mathf.Min(elapsedTime, trajectory.duration);
        return t / trajectory.duration;
    }

    public void ResetPlayback()
    {
        elapsedTime = 0f;
        isPlaying = true;
    }

    /// <summary>
    /// Init：回到轨迹起点（进度 0%）
    /// </summary>
    public void ResetToInit()
    {
        EnsureInitialized();
        ikOverride = false;
        isPlaying = false;
        elapsedTime = 0f;
        ClearPlaybackTrail();

        // 同时清除 IKDragController 的轨迹
        var ikDrag = GetComponent<IKDragController>();
        if (ikDrag != null) ikDrag.ClearTrail();

        if (trajectory != null)
        {
            float[] angles = trajectory.Sample(0f);
            ApplyJointAngles(angles);
        }
        else
        {
            currentAngles = new float[7];
            for (int i = 0; i < 7; i++)
            {
                if (jointLinks[i] != null)
                    jointLinks[i].localRotation = initialRots[i];
            }
        }

        Debug.Log("[RobotJointController] Init → progress 0%.");
    }

    public void Play()
    {
        EnsureInitialized();
        ikOverride = false;
        elapsedTime = 0f;
        isPlaying = true;
        ClearPlaybackTrail();
        Debug.Log("[RobotJointController] Play.");
    }

    public void Stop()
    {
        isPlaying = false;
        Debug.Log("[RobotJointController] Stop.");
    }

    public JointConfig[] GetJointConfigs() => jointConfigs;

    // ---- 黄色预览线 ----

    void UpdatePreviewLine()
    {
        if (trajectory == null) { if (previewLine != null) previewLine.enabled = false; return; }

        Vector3[] pts = trajectory.trailPoints;
        if (pts == null || pts.Length < 2)
            pts = ComputeTrailFromTrajectory();

        if (pts == null || pts.Length < 2)
        {
            if (previewLine != null) previewLine.enabled = false;
            return;
        }

        EnsureLineRenderer(ref previewLine, "PreviewLine", previewColor, trailWidth);
        previewLine.positionCount = pts.Length;
        previewLine.SetPositions(pts);
        previewLine.enabled = true;
    }

    // ---- 绿色播放轨迹 ----

    void RecordPlaybackTrail()
    {
        if (!showTrajectoryTrail)
        {
            if (playbackLine != null) playbackLine.enabled = false;
            return;
        }

        Transform ee = chainBuilder?.GetEndEffector();
        if (ee == null) return;

        EnsureLineRenderer(ref playbackLine, "PlaybackLine", playbackTrailColor, playbackTrailWidth);
        playbackLine.enabled = true;

        // 追加新点
        Vector3 pos = ee.position;
        if (playbackTrailCount > 0 &&
            Vector3.Distance(playbackLine.GetPosition(playbackTrailCount - 1), pos) < 0.001f)
            return;

        playbackTrailCount++;
        playbackLine.positionCount = playbackTrailCount;
        playbackLine.SetPosition(playbackTrailCount - 1, pos);
    }

    void ClearPlaybackTrail()
    {
        playbackTrailCount = 0;
        if (playbackLine != null)
        {
            playbackLine.positionCount = 0;
            playbackLine.enabled = false;
        }
    }

    // ---- 共用 ----

    void EnsureLineRenderer(ref LineRenderer lr, string goName, Color color, float width)
    {
        if (lr != null) return;

        var child = transform.Find(goName);
        if (child == null)
        {
            var go = new GameObject(goName);
            go.transform.SetParent(transform);
            lr = go.AddComponent<LineRenderer>();
        }
        else
        {
            lr = child.GetComponent<LineRenderer>();
            if (lr == null) lr = child.gameObject.AddComponent<LineRenderer>();
        }

        lr.useWorldSpace = true;
        lr.startWidth = width;
        lr.endWidth = width;
        lr.numCornerVertices = 4;
        lr.numCapVertices = 4;
        lr.startColor = color;
        lr.endColor = color;
        lr.material = new Material(Shader.Find("Sprites/Default"));
    }

    /// <summary>
    /// 从轨迹曲线 + 运动学链自动计算末端路径
    /// </summary>
    Vector3[] ComputeTrailFromTrajectory()
    {
        if (trajectory == null || chainBuilder == null || chainBuilder.links[1] == null)
            return null;

        // 保存当前状态
        float[] savedAngles = new float[7];
        for (int i = 0; i < 7; i++)
        {
            if (jointLinks[i] != null && jointConfigs[i] != null)
                savedAngles[i] = CCDIKSolver.ExtractAngle(
                    jointLinks[i].localRotation, initialRots[i], jointConfigs[i].rotationAxis);
        }

        int sampleCount = Mathf.Max(50, Mathf.CeilToInt(trajectory.duration * 20));
        Vector3[] pts = new Vector3[sampleCount + 1];

        for (int s = 0; s <= sampleCount; s++)
        {
            float t = (float)s / sampleCount * trajectory.duration;
            float[] angles = trajectory.Sample(t);

            // 应用角度
            for (int i = 0; i < 7; i++)
            {
                if (jointLinks[i] != null && jointConfigs[i] != null)
                    jointLinks[i].localRotation = initialRots[i] * Quaternion.AngleAxis(angles[i], jointConfigs[i].rotationAxis);
            }

            Transform ee = chainBuilder.GetEndEffector();
            if (ee != null)
                pts[s] = ee.position;
        }

        // 恢复原始状态
        for (int i = 0; i < 7; i++)
        {
            if (jointLinks[i] != null && jointConfigs[i] != null)
                jointLinks[i].localRotation = initialRots[i] * Quaternion.AngleAxis(savedAngles[i], jointConfigs[i].rotationAxis);
        }

        return pts;
    }

    void OnValidate()
    {
        if (previewLine != null)
            UpdatePreviewLine();
    }

    void OnDrawGizmos()
    {
        if (!drawGizmos || jointLinks[0] == null) return;

        for (int i = 0; i < 7; i++)
        {
            if (jointLinks[i] == null || jointConfigs[i] == null) continue;

            Vector3 pos = jointLinks[i].position;

            // 自身坐标系 RGB
            Gizmos.color = Color.red;
            Gizmos.DrawRay(pos, jointLinks[i].right * gizmoLength * 0.6f);
            Gizmos.color = Color.green;
            Gizmos.DrawRay(pos, jointLinks[i].up * gizmoLength * 0.6f);
            Gizmos.color = Color.blue;
            Gizmos.DrawRay(pos, jointLinks[i].forward * gizmoLength * 0.6f);

            // 旋转轴（黄色，应该和蓝轴重合）
            Vector3 rotAxisWorld = jointLinks[i].TransformDirection(jointConfigs[i].rotationAxis);
            Gizmos.color = Color.yellow;
            Gizmos.DrawRay(pos, rotAxisWorld * gizmoLength);

            // 关节标号
            #if UNITY_EDITOR
            UnityEditor.Handles.Label(pos + Vector3.up * 0.04f, $"J{i}");
            #endif
        }

        if (chainBuilder.GetEndEffector() != null)
        {
            Gizmos.color = Color.red;
            Gizmos.DrawWireSphere(chainBuilder.GetEndEffector().position, 0.03f);
        }
    }
}
