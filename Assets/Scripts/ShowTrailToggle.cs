using UnityEngine;
using UnityEngine.UI;

/// <summary>
/// 将 UGUI Toggle 绑定到 RobotJointController 的 showTrajectoryTrail。
/// 挂到 Canvas/ShowTrail 的 Toggle 上。
/// </summary>
public class ShowTrailToggle : MonoBehaviour
{
    [Tooltip("拖入 robot 对象（有 RobotJointController 组件的）")]
    public RobotJointController controller;

    private Toggle toggle;

    void Start()
    {
        toggle = GetComponent<Toggle>();
        if (toggle == null || controller == null) return;

        toggle.isOn = controller.showTrajectoryTrail;
        toggle.onValueChanged.AddListener(OnToggleChanged);
    }

    void OnToggleChanged(bool isOn)
    {
        if (controller != null)
            controller.showTrajectoryTrail = isOn;
    }

    void OnDestroy()
    {
        if (toggle != null)
            toggle.onValueChanged.RemoveListener(OnToggleChanged);
    }
}
