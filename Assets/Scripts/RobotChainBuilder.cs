using UnityEngine;

/// <summary>
/// 运行时将 FBX 中平级的 Link 重组为父子运动学链。
/// 保存每个 Link 的初始 localRotation，供 IK 和轨迹驱动时使用。
/// </summary>
public class RobotChainBuilder : MonoBehaviour
{
    [Header("Link 名称模板")]
    public string linkNameFormat = "Link{0}_simple_{1}";

    [HideInInspector] public Transform[] links = new Transform[8];   // Link0~Link7
    [HideInInspector] public Quaternion[] initialLocalRots = new Quaternion[8]; // 初始旋转

    private bool isBuilt = false;

    void Awake()
    {
        if (!isBuilt)
            BuildChain();
    }

    [ContextMenu("Build Chain")]
    public void BuildChain()
    {
        FindAllLinks();

        // 先重建父子链
        RebuildHierarchy();

        // ★ 重定父级之后再保存初始 localRotation
        // 此时 localRotation 是相对于新父级的值
        for (int i = 0; i < 8; i++)
        {
            if (links[i] != null)
                initialLocalRots[i] = links[i].localRotation;
        }

        isBuilt = true;
        Debug.Log("[RobotChainBuilder] Chain built. Initial rotations saved AFTER reparenting.");
        for (int i = 0; i < 8; i++)
        {
            if (links[i] != null)
            {
                Vector3 euler = initialLocalRots[i].eulerAngles;
                Debug.Log($"  Link{i} initialLocalRot = ({euler.x:F1}, {euler.y:F1}, {euler.z:F1})");
            }
        }
    }

    void FindAllLinks()
    {
        for (int i = 0; i < 8; i++)
        {
            string linkName = string.Format(linkNameFormat, i, i + 1);
            Transform found = FindDeepChild(transform, linkName);

            if (found == null)
            {
                Debug.LogError($"[RobotChainBuilder] Cannot find: {linkName}");
                continue;
            }

            links[i] = found;
            Debug.Log($"[RobotChainBuilder] Found Link{i}: {found.name}");
        }
    }

    void RebuildHierarchy()
    {
        for (int i = 1; i < 8; i++)
        {
            if (links[i] == null || links[i - 1] == null) continue;

            Vector3 worldPos = links[i].position;
            Quaternion worldRot = links[i].rotation;

            links[i].SetParent(links[i - 1]);

            // 恢复世界变换
            links[i].position = worldPos;
            links[i].rotation = worldRot;

            Debug.Log($"[RobotChainBuilder] Linked Link{i} -> Link{i - 1}");
        }
    }

    Transform FindDeepChild(Transform parent, string name)
    {
        foreach (Transform child in parent)
        {
            if (child.name == name)
                return child;

            Transform result = FindDeepChild(child, name);
            if (result != null)
                return result;
        }
        return null;
    }

    public Transform GetEndEffector() => links[7];

    public int GetLinkCount()
    {
        int count = 0;
        foreach (var link in links)
            if (link != null) count++;
        return count;
    }
}
