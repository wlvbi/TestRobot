#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

/// <summary>
/// 编辑器工具：一键配置场景中的 Leader 和 Follower 机器人。
/// 菜单: Tools > Setup Robot Scene
/// </summary>
public class RobotSceneSetup : Editor
{
    [MenuItem("Tools/Setup Robot Scene")]
    static void SetupScene()
    {
        // 查找两个 robot 实例
        GameObject leader = GameObject.Find("robot");
        GameObject follower = GameObject.Find("robot (1)");

        if (leader == null || follower == null)
        {
            EditorUtility.DisplayDialog("Setup Error",
                "Cannot find 'robot' and/or 'robot (1)' in scene.\n" +
                "Make sure both prefab instances exist.", "OK");
            return;
        }

        // 为 Leader 添加组件
        if (leader.GetComponent<RobotChainBuilder>() == null)
            leader.AddComponent<RobotChainBuilder>();

        if (leader.GetComponent<RobotJointController>() == null)
        {
            var controller = leader.AddComponent<RobotJointController>();
            // 创建默认轨迹资源
            string assetPath = "Assets/ScriptableObjects/DefaultTrajectory.asset";
            JointTrajectory trajectory = AssetDatabase.LoadAssetAtPath<JointTrajectory>(assetPath);
            if (trajectory == null)
            {
                trajectory = ScriptableObject.CreateInstance<JointTrajectory>();
                trajectory.ResetToDefaults();
                System.IO.Directory.CreateDirectory("Assets/ScriptableObjects");
                AssetDatabase.CreateAsset(trajectory, assetPath);
                AssetDatabase.SaveAssets();
            }
            controller.trajectory = trajectory;
        }

        // 为 Leader 添加 IK 拖拽控制器
        if (leader.GetComponent<IKDragController>() == null)
            leader.AddComponent<IKDragController>();

        // 为 Follower 添加组件
        if (follower.GetComponent<RobotChainBuilder>() == null)
            follower.AddComponent<RobotChainBuilder>();

        if (follower.GetComponent<RobotFollower>() == null)
        {
            var followComp = follower.AddComponent<RobotFollower>();
            followComp.leader = leader.GetComponent<RobotJointController>();
        }

        EditorUtility.DisplayDialog("Setup Complete",
            "Robot scene configured!\n\n" +
            "Leader: robot\n" +
            "  ├─ RobotChainBuilder (运动学链)\n" +
            "  ├─ RobotJointController (关节驱动)\n" +
            "  └─ IKDragController (拖拽球体生成轨迹)\n\n" +
            "Follower: robot (1)\n" +
            "  ├─ RobotChainBuilder\n" +
            "  └─ RobotFollower (跟随 Leader)\n\n" +
            "IK 使用:\n" +
            "1. Play → Scene 视图出现青色圆球\n" +
            "2. Inspector 中点击「开始录制」\n" +
            "3. 拖拽圆球 → 机械臂跟随\n" +
            "4. 停止录制 → 导出轨迹", "OK");

        Debug.Log("[RobotSceneSetup] Scene setup complete.");
    }
}
#endif
