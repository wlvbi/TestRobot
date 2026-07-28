using UnityEngine;
#if UNITY_EDITOR
using UnityEditor;
#endif

/// <summary>
/// IK 拖拽控制器（坐标系修正版）。
/// 引用场景中的 Sphere，拖拽时通过 CCD IK 求解，正确处理 FBX 初始旋转。
/// </summary>
[RequireComponent(typeof(RobotChainBuilder))]
[RequireComponent(typeof(RobotJointController))]
public class IKDragController : MonoBehaviour
{
    [Header("IK Handle")]
    [Tooltip("拖入场景中的 Sphere 对象")]
    public Transform ikHandle;

    [Header("IK 求解参数")]
    public int maxIterations = 50;
    public float tolerance = 0.0005f;
    public float maxAngleDelta = 90f;

    [Header("轨迹录制")]
    public float recordInterval = 0.02f;
    public float maxRecordDuration = 30f;

    [Header("调试")]
    public bool showTrail = false;
    public Color trailColor = new Color(1f, 0.5f, 0f, 1f);
    public float trailWidth = 0.005f;

    // 内部状态
    private RobotChainBuilder chainBuilder;
    private RobotJointController robotController;
    private Transform[] jointLinks = new Transform[7];
    private Quaternion[] initialRots = new Quaternion[7];
    private Transform endEffector;
    private float[] currentAngles = new float[7];
    private Vector3 lastHandlePos;
    private bool initialized = false;
    private bool ikActive = false;

    // 录制
    public bool isRecording { get; private set; }
    private float recordTimer, recordStartTime;
    private float[][] recordedAngles;
    private float[] recordedTimes;
    private int sampleCount, maxSamples;

    // 轨迹可视化
    private Vector3[] trailPoints;
    private int trailIndex, maxTrailPoints = 1000;
    private LineRenderer lineRenderer;

    void Awake()
    {
        chainBuilder = GetComponent<RobotChainBuilder>();
        robotController = GetComponent<RobotJointController>();
        Invoke(nameof(Init), 0.25f);
    }

    void Init()
    {
        for (int i = 0; i < 7; i++)
        {
            jointLinks[i] = chainBuilder.links[i + 1];
            initialRots[i] = chainBuilder.initialLocalRots[i + 1];
        }
        endEffector = chainBuilder.GetEndEffector();

        if (endEffector == null)
        {
            Debug.LogError("[IKDrag] End effector not found!");
            return;
        }

        currentAngles = robotController.ReadCurrentAngles();

        maxSamples = Mathf.CeilToInt(maxRecordDuration / recordInterval) + 1;
        recordedAngles = new float[maxSamples][];
        recordedTimes = new float[maxSamples];
        for (int i = 0; i < maxSamples; i++)
            recordedAngles[i] = new float[7];
        trailPoints = new Vector3[maxTrailPoints];

        SetupLineRenderer();

        if (ikHandle != null)
        {
            ikHandle.position = endEffector.position;
            lastHandlePos = ikHandle.position;
        }

        initialized = true;
        Debug.Log($"[IKDrag] Ready. showTrail={showTrail}, LineRenderer={lineRenderer != null}, endEffector={endEffector.name}");
    }

    void Update()
    {
        if (!initialized || endEffector == null) return;

        // 轨迹：始终追踪末端位置（无论 IK 是否激活）
        if (showTrail && endEffector != null)
        {
            Vector3 effPos = endEffector.position;
            if (trailIndex == 0 || Vector3.Distance(trailPoints[(trailIndex - 1) % maxTrailPoints], effPos) > 0.001f)
            {
                trailPoints[trailIndex % maxTrailPoints] = effPos;
                trailIndex++;
                UpdateLineRenderer();
                if (trailIndex <= 3)
                    Debug.Log($"[IKDrag] Trail point {trailIndex}: {effPos}");
            }
        }

        if (ikHandle == null) return;

        // IK 拖拽检测
        Vector3 curPos = ikHandle.position;
        if (curPos != lastHandlePos)
        {
            if (!ikActive)
            {
                ikActive = true;
                robotController.ikOverride = true;
            }
            SolveAndApply(curPos);
            lastHandlePos = curPos;
        }

        // 录制
        if (isRecording)
        {
            recordTimer += Time.deltaTime;
            if (recordTimer >= recordInterval && sampleCount < maxSamples)
            {
                recordTimer = 0f;
                RecordSample();
            }
            if (sampleCount >= maxSamples)
                StopRecording();
        }
    }

    void SolveAndApply(Vector3 target)
    {
        JointConfig[] configs = robotController.GetJointConfigs();

        float[] solved = CCDIKSolver.Solve(
            jointLinks, configs, initialRots, target, endEffector,
            maxIterations, tolerance
        );

        for (int i = 0; i < 7; i++)
        {
            float delta = solved[i] - currentAngles[i];
            delta = Mathf.Clamp(delta, -maxAngleDelta, maxAngleDelta);
            currentAngles[i] += delta;
        }

        for (int i = 0; i < 7; i++)
        {
            if (jointLinks[i] != null && configs[i] != null)
                jointLinks[i].localRotation = initialRots[i] * Quaternion.AngleAxis(currentAngles[i], configs[i].rotationAxis);
        }
    }

    // ---- 录制 ----

    public void StartRecording()
    {
        isRecording = true;
        sampleCount = 0;
        recordTimer = 0f;
        recordStartTime = Time.time;
        Debug.Log("[IKDrag] Recording started.");
    }

    public void StopRecording()
    {
        isRecording = false;
        Debug.Log($"[IKDrag] Recording stopped. {sampleCount} samples.");
    }

    public void DeactivateIK()
    {
        ikActive = false;
        robotController.ikOverride = false;
        Debug.Log("[IKDrag] IK deactivated.");
    }

    void RecordSample()
    {
        recordedTimes[sampleCount] = Time.time - recordStartTime;
        System.Array.Copy(currentAngles, recordedAngles[sampleCount], 7);
        sampleCount++;
    }

    public JointTrajectory ExportTrajectory()
    {
        if (sampleCount < 2)
        {
            Debug.LogWarning("[IKDrag] Not enough samples.");
            return null;
        }

        JointTrajectory traj = ScriptableObject.CreateInstance<JointTrajectory>();
        traj.duration = recordedTimes[sampleCount - 1];
        traj.loop = false;

        for (int j = 0; j < 7; j++)
        {
            Keyframe[] keys = new Keyframe[sampleCount];
            for (int s = 0; s < sampleCount; s++)
                keys[s] = new Keyframe(recordedTimes[s], recordedAngles[s][j]);
            traj.jointCurves[j] = new AnimationCurve(keys);
            for (int k = 0; k < sampleCount; k++)
                traj.jointCurves[j].SmoothTangents(k, 0.3f);
        }

        Debug.Log($"[IKDrag] Exported: {traj.duration:F2}s, {sampleCount} samples");

        // 保存 LineRenderer 轨迹点
        if (trailIndex > 0)
        {
            int count = Mathf.Min(trailIndex, maxTrailPoints);
            int start = trailIndex > maxTrailPoints ? trailIndex % maxTrailPoints : 0;
            traj.trailPoints = new Vector3[count];
            for (int i = 0; i < count; i++)
                traj.trailPoints[i] = trailPoints[(start + i) % maxTrailPoints];
            Debug.Log($"[IKDrag] Trail points saved: {count}");
        }

        return traj;
    }

    public int GetSampleCount() => sampleCount;

    // ---- LineRenderer ----

    void SetupLineRenderer()
    {
        lineRenderer = gameObject.GetComponent<LineRenderer>();
        if (lineRenderer == null)
            lineRenderer = gameObject.AddComponent<LineRenderer>();

        lineRenderer.useWorldSpace = true;
        lineRenderer.startWidth = trailWidth;
        lineRenderer.endWidth = trailWidth;
        lineRenderer.positionCount = 0;
        lineRenderer.numCornerVertices = 4;
        lineRenderer.numCapVertices = 4;

        // 渐变颜色：橙→红
        lineRenderer.startColor = trailColor;
        lineRenderer.endColor = new Color(1f, 0.2f, 0.2f, 1f);

        // 材质
        var mat = new Material(Shader.Find("Sprites/Default"));
        lineRenderer.material = mat;

        lineRenderer.enabled = showTrail;
    }

    void UpdateLineRenderer()
    {
        if (lineRenderer == null) return;
        lineRenderer.enabled = showTrail;
        if (!showTrail) return;

        int count = Mathf.Min(trailIndex, maxTrailPoints);
        int start = trailIndex > maxTrailPoints ? trailIndex % maxTrailPoints : 0;

        lineRenderer.positionCount = count;
        for (int i = 0; i < count; i++)
        {
            int idx = (start + i) % maxTrailPoints;
            lineRenderer.SetPosition(i, trailPoints[idx]);
        }
    }

    /// <summary>
    /// 清除轨迹线
    /// </summary>
    public void ClearTrail()
    {
        trailIndex = 0;
        trailPoints = new Vector3[maxTrailPoints];
        if (lineRenderer != null)
        {
            lineRenderer.positionCount = 0;
            lineRenderer.enabled = false;
        }
    }

    // ShowTrail 属性变更时同步 LineRenderer
    void OnValidate()
    {
        if (lineRenderer != null)
            lineRenderer.enabled = showTrail;
    }

    // ---- Gizmos ----

    void OnDrawGizmos()
    {
        if (!showTrail || trailPoints == null || trailIndex == 0) return;

        Gizmos.color = trailColor;
        int count = Mathf.Min(trailIndex, maxTrailPoints);
        int start = trailIndex > maxTrailPoints ? trailIndex % maxTrailPoints : 0;

        for (int i = 1; i < count; i++)
        {
            int i0 = (start + i - 1) % maxTrailPoints;
            int i1 = (start + i) % maxTrailPoints;
            if (trailPoints[i0] != Vector3.zero && trailPoints[i1] != Vector3.zero)
                Gizmos.DrawLine(trailPoints[i0], trailPoints[i1]);
        }
    }
}
