#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

[CustomEditor(typeof(IKDragController))]
public class IKDragControllerEditor : Editor
{
    public override void OnInspectorGUI()
    {
        var ctrl = (IKDragController)target;
        serializedObject.Update();

        EditorGUILayout.LabelField("IK 拖拽控制器", EditorStyles.boldLabel);

        // Sphere 引用
        EditorGUILayout.PropertyField(
            serializedObject.FindProperty("ikHandle"),
            new GUIContent("IK Sphere", "拖入场景中的 Sphere"));

        EditorGUILayout.Space();

        // 状态
        EditorGUILayout.BeginVertical("box");
        string ikStatus = ctrl.isRecording ? "● 录制中" : (EditorApplication.isPlaying ? "● IK 就绪" : "○ 编辑模式");
        EditorGUILayout.LabelField("状态", ikStatus);
        EditorGUILayout.LabelField("录制", ctrl.isRecording ? $"● {ctrl.GetSampleCount()} 帧" : "○ 未录制");
        EditorGUILayout.EndVertical();

        EditorGUILayout.Space();

        // 参数
        EditorGUILayout.PropertyField(serializedObject.FindProperty("maxIterations"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("tolerance"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("maxAngleDelta"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("recordInterval"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("showTrail"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("trailWidth"));

        if (GUILayout.Button("清除轨迹", GUILayout.Height(22)))
        {
            ctrl.ClearTrail();
        }

        EditorGUILayout.Space();

        // 按钮
        EditorGUILayout.BeginHorizontal();

        if (GUILayout.Button(ctrl.isRecording ? "■ 停止录制" : "● 开始录制", GUILayout.Height(30)))
        {
            if (ctrl.isRecording) ctrl.StopRecording();
            else ctrl.StartRecording();
        }

        if (GUILayout.Button("重置 IK", GUILayout.Height(30)))
        {
            ctrl.DeactivateIK();
        }

        GUI.enabled = !ctrl.isRecording && ctrl.GetSampleCount() > 2;
        if (GUILayout.Button("导出轨迹", GUILayout.Height(30)))
        {
            var traj = ctrl.ExportTrajectory();
            if (traj != null)
            {
                string path = EditorUtility.SaveFilePanelInProject(
                    "保存轨迹", "IK_Trajectory", "asset", "", "Assets/ScriptableObjects");
                if (!string.IsNullOrEmpty(path))
                {
                    System.IO.Directory.CreateDirectory("Assets/ScriptableObjects");
                    AssetDatabase.CreateAsset(traj, path);
                    AssetDatabase.SaveAssets();

                    // 自动赋值给 RobotJointController
                    var leader = ctrl.GetComponent<RobotJointController>();
                    if (leader != null)
                    {
                        var so = new SerializedObject(leader);
                        so.FindProperty("trajectory").objectReferenceValue = traj;
                        so.ApplyModifiedProperties();
                        Debug.Log($"[IKDrag] Trajectory assigned to RobotJointController: {path}");
                    }

                    Selection.activeObject = traj;
                    EditorUtility.DisplayDialog("导出成功",
                        $"轨迹已保存并赋值给 RobotJointController\n\n路径: {path}\n轨迹点: {traj.trailPoints?.Length ?? 0}", "OK");
                }
            }
        }
        GUI.enabled = true;

        EditorGUILayout.EndHorizontal();

        EditorGUILayout.Space();
        EditorGUILayout.HelpBox(
            "1. 将场景中的 Sphere 拖入 IK Sphere 字段\n" +
            "2. 按 Play → Sphere 自动移到末端\n" +
            "3. 点击「开始录制」\n" +
            "4. 在 Scene 中用 Move 工具拖拽 Sphere\n" +
            "5. 机械臂跟随 →「停止录制」→「导出轨迹」",
            MessageType.Info);

        serializedObject.ApplyModifiedProperties();
    }
}
#endif
