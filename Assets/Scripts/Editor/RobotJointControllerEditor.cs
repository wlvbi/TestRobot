#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

[CustomEditor(typeof(RobotJointController))]
public class RobotJointControllerEditor : Editor
{
    public override void OnInspectorGUI()
    {
        var ctrl = (RobotJointController)target;
        serializedObject.Update();

        EditorGUILayout.LabelField("Robot Joint Controller", EditorStyles.boldLabel);

        // 状态
        EditorGUILayout.BeginVertical("box");
        string state = ctrl.isPlaying ? "▶ Playing" : "■ Stopped";
        EditorGUILayout.LabelField("状态", state);
        if (ctrl.trajectory != null)
            EditorGUILayout.LabelField("进度", $"{ctrl.GetNormalizedTime():P0}");
        EditorGUILayout.EndVertical();

        EditorGUILayout.Space();

        // ★ Init 和 Play 按钮
        EditorGUILayout.BeginHorizontal();

        GUI.backgroundColor = new Color(0.4f, 0.8f, 0.4f);
        if (GUILayout.Button("Init", GUILayout.Height(40)))
        {
            Undo.RecordObject(ctrl, "Init Robot");
            ctrl.ResetToInit();
        }

        GUI.backgroundColor = ctrl.isPlaying
            ? new Color(1f, 0.5f, 0.3f)
            : new Color(0.3f, 0.7f, 1f);
        if (GUILayout.Button(ctrl.isPlaying ? "■ Stop" : "▶ Play", GUILayout.Height(40)))
        {
            Undo.RecordObject(ctrl, "Toggle Play");
            if (ctrl.isPlaying)
                ctrl.Stop();
            else
                ctrl.Play();
        }

        GUI.backgroundColor = Color.white;
        EditorGUILayout.EndHorizontal();

        EditorGUILayout.Space();

        // 轨迹和速度
        EditorGUILayout.PropertyField(serializedObject.FindProperty("trajectory"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("playbackSpeed"));

        EditorGUILayout.Space();
        EditorGUILayout.LabelField("轨迹显示", EditorStyles.boldLabel);
        EditorGUILayout.PropertyField(serializedObject.FindProperty("showTrajectoryTrail"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("previewColor"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("playbackTrailColor"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("trailWidth"));
        EditorGUILayout.PropertyField(serializedObject.FindProperty("playbackTrailWidth"));

        EditorGUILayout.PropertyField(serializedObject.FindProperty("drawGizmos"));

        serializedObject.ApplyModifiedProperties();
    }
}
#endif
