#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;

[InitializeOnLoad]
public class MCPFix
{
    static MCPFix()
    {
        if (SessionState.GetBool("MCPFix_Applied_v2", false)) return;
        SessionState.SetBool("MCPFix_Applied_v2", true);

        Debug.Log("[MCPFix] Disabling MCP process validation & direct approval requirement...");

        EditorPrefs.DeleteKey("Unity.AI.MCP.ProjectSettings.v2");

        string settings = "{"
            + "\"bridgeEnabled\":true,"
            + "\"batchModeEnabled\":true,"
            + "\"autoApproveInBatchMode\":true,"
            + "\"validationLevel\":\"standard\","
            + "\"processValidationEnabled\":false,"
            + "\"connectionPolicies\":{"
                + "\"gateway\":{\"allowed\":true,\"requiresApproval\":false},"
                + "\"direct\":{\"allowed\":true,\"requiresApproval\":false}"
            + "},"
            + "\"clientStates\":[],"
            + "\"enabledToolOverrides\":[],"
            + "\"disabledToolOverrides\":[]"
            + "}";

        EditorPrefs.SetString("Unity.AI.MCP.ProjectSettings.v2", settings);
        Debug.Log("[MCPFix] Done! Please Stop and re-Start the Unity MCP Bridge.");
    }
}
#endif
