# ThreejsRobot - 7轴机械臂仿真

基于 Three.js 实现的 7 轴机械臂仿真，对应 Unity 项目 `TestRobot` 的功能。

## 功能

- 🦾 **7轴机械臂** - CCD 逆运动学求解
- 🔵 **IK 拖拽** - 拖拽青色圆球，机械臂跟随
- 🎬 **轨迹录制** - 拖拽时录制关节运动
- ▶️ **轨迹回放** - Init / Play / Stop 控制
- 🤖 **跟随机器人** - 延迟跟随 Leader 运动
- 🟡 **黄色预览线** - 完整轨迹路径
- 🟢 **绿色播放线** - 播放时实时生长
- 🟠 **橙色轨迹线** - IK 拖拽轨迹

## 运行

Three.js 使用 ES 模块，需要通过 HTTP 服务器运行（不能直接打开 index.html）：

### 方式1: Python
```bash
cd ThreejsRobot
python -m http.server 8000
```
浏览器访问 http://localhost:8000

### 方式2: Node.js (http-server)
```bash
cd ThreejsRobot
npx http-server -p 8000
```

### 方式3: VSCode Live Server
安装 Live Server 插件，右键 `index.html` -> Open with Live Server

## 操作

1. **拖拽青色圆球** - 机械臂通过 IK 跟随
2. **点击「开始录制」** - 记录运动
3. **点击「停止录制」** -> **「导出轨迹」** - 保存为 JSON
4. **点击「Init」** - 回到初始姿态
5. **点击「Play」** - 播放轨迹
6. **鼠标右键拖拽** - 旋转视角
7. **滚轮** - 缩放
8. **跟随延迟滑块** - 调节 Follower 延迟

## 文件结构

```
ThreejsRobot/
├── index.html              # 主页面
├── css/
│   └── style.css           # 样式
└── js/
    ├── main.js             # 主程序入口
    ├── RobotArm.js         # 7轴机械臂
    ├── CCDIKSolver.js      # CCD IK 求解器
    ├── TrajectoryManager.js # 轨迹录制/回放
    └── FollowerRobot.js    # 跟随机器人
```

## 技术要点

- **关节坐标系** - 所有关节绕自身 Z 轴旋转，`quaternion = initialQuat * AngleAxis(angle, Z)`
- **角度提取** - `atan2(dot(q.xyz, axis), q.w)` 提取绕轴角度
- **CCD 算法** - 从末端向基座迭代，每关节求解最小旋转
- **延迟跟随** - 历史队列 + 时间插值
