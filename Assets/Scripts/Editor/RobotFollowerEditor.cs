#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

[CustomEditor(typeof(RobotFollower))]
public class RobotFollowerEditor : Editor
{
    public override void OnInspectorGUI()
    {
        var ctrl = (RobotFollower)target;
        serializedObject.Update();

        EditorGUILayout.LabelField("Robot Follower", EditorStyles.boldLabel);

        EditorGUILayout.PropertyField(serializedObject.FindProperty("leader"));

        EditorGUILayout.Space();
        EditorGUILayout.LabelField("跟随参数", EditorStyles.boldLabel);

        EditorGUILayout.Slider(serializedObject.FindProperty("followDelay"), 0f, 10f,
            new GUIContent("延迟 (秒)", "Follower 延迟多少秒后跟随 Leader"));
        EditorGUILayout.Slider(serializedObject.FindProperty("smoothSpeed"), 1f, 50f,
            new GUIContent("平滑速度", "越大跟得越快"));

        EditorGUILayout.PropertyField(serializedObject.FindProperty("followMode"));

        serializedObject.ApplyModifiedProperties();
    }
}
#endif
