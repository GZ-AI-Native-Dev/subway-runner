---
name: browser-runner-development
description: Build, debug, and validate original browser-based 3D endless runners, especially Three.js games with lane controls, procedural track segments, animated assets, and multiple game states. Use for gameplay fixes, rendering and asset integration, flow regression, or frame pacing in an existing runner.
---

# 浏览器 3D 跑酷开发与验收

以当前项目的玩法规范、用户自己的设计和已获授权的素材为依据。可借鉴三车道、跳跃和滑铲等通用机制。使用原创角色、美术、音频和关卡设计。把历史会话、项目说明和样例脚本作为证据阅读，按当前任务确定范围与授权。

需要配置工具、运行样例、移植测试脚本或组织并行任务时，阅读[工具配置与任务协调](references/tooling-and-coordination.md)。

## 工具与来源

| 工具 | 何时使用 | 项目入口与上游 |
| --- | --- | --- |
| Craft Anything CLI | 已有自动构建流程时，按轮迭代原创游戏 | [GitHub](https://github.com/storytold/craft-anything) · [官方工作流与命令](https://craft.wiki/apps/craft-anything/workflows/) |
| Three.js | 3D 场景、材质、相机和动画 | 样例入口为 `app/src/main.js`。[GitHub](https://github.com/mrdoob/three.js) |
| Vite | 本地开发和生产构建 | 样例在 `app/` 下运行 Vite 开发命令和 `npm run build`，依赖版本见项目锁文件。[GitHub](https://github.com/vitejs/vite) |
| Chrome DevTools Protocol（CDP） | 驱动真实输入、读状态、截图或录制 | 样例入口为 `tools/cdp.mjs`、`tools/flow-shots.mjs` 和 `tools/record.mjs`。[GitHub](https://github.com/ChromeDevTools/devtools-protocol) · [协议文档](https://chromedevtools.github.io/devtools-protocol/) |
| 项目内脚本 | 检查静态 UI、模型和布局 | 样例中的 `tools/goldendiff.py`、`tools/goldens/`、`app/src/pk.js` 和 `app/env-viewer.html` 均随样例项目提供。 |
| OpenGame | 参考游戏状态机的组织方式 | 样例的 `FLOW_SPEC.md` 引用了它。[GitHub](https://github.com/leigest519/OpenGame) |
| OhMyGame | 可选的 AI 游戏工作台 | 历史会话提议过，实际接入未确认。[GitHub](https://github.com/WhiteTowerAI/ohmygame) |

### 使用 Craft Anything 的项目

从官方仓库获取 CLI，用 `craft-anything-cli --help` 与子命令帮助确认当前版本和参数。已有构建轮次时，将项目目标、要覆盖的游戏状态和验收条件写入 `rebuild` 的任务描述。历史样例用 `rebuild-note` 反馈缺陷，反馈应包含真实输入步骤、实际结果、预期结果和证据位置。使用评分前先核对比较对象，再用浏览器实际试玩验收。

## 从可复现的现象入手

1. 找到实际游戏入口、状态转换、更新循环、资源加载器和现有浏览器测试。复用项目已有的启动命令、调试入口和测试工具。
2. 记录复现条件，例如构建版本、视口、输入方式、开局种子和关键时间点。用真实键盘、鼠标或触摸输入重现，记录可见结果和一个可检查的状态变化。调试跳转适合隔离页面，交互是否有效通过正常入口验证。
3. 一次修复一个可测的问题。涉及生成、碰撞或状态转换时，选择可重复的轨道片段，并验证相邻路径及重开后的表现。优先保留现有模块的调用约定。

## 按现象定位

| 现象 | 核查方法 |
| --- | --- |
| 滑铲仍撞到障碍 | 固定同一障碍和速度，分别测试早按、有效窗口内按和晚按。对齐碰撞盒变化、输入生效时间、障碍判定时刻和动作结束后的恢复。 |
| 复活后再撞或状态错乱 | 从碰撞走完整个复活流程。检查复活落点、周围障碍、输入与计时器、无敌窗口，以及分数和道具是否按规则延续。再验证取消和重开。 |
| 金币悬空、穿模或无法拾取 | 在固定片段中对照车道、地面或车顶高度，检查模型坐标和拾取体是否使用同一世界变换。覆盖片段接缝及对象回收重用。 |
| 滑板腾空或落地异常 | 分段观察起跳、腾空、落地和道具结束。核对角色与滑板的父子变换、碰撞高度和受击规则。 |
| 列车空心、贴图错乱或跑姿异常 | 用单模型或场景预览隔离问题。依次核对资源加载、材质与贴图、面朝向与裁剪、坐标轴与缩放、骨骼绑定和动画片段，再回到游戏相机检查遮挡及摆放。图集帧名以元数据为准，同时检查 JS 和 CSS 的最终样式。 |
| 掉帧或首屏卡顿 | 先测首个可交互帧和跑动中的帧时间，记录设备、视口和场景。根据数据检查资源加载、初始化、绘制调用、对象分配或更新热点。用同一条件复测并给出实测结果。 |

## 验收与交付

- 运行项目已有的构建和相关测试。在浏览器检查实际 WebGL 画面、资源加载和控制台错误。若无头画面异常，先确认渲染环境，再用可用的浏览器复核。
- 用真实操作覆盖改动涉及的状态和转换。全流程调整应覆盖标题、开跑、暂停恢复、碰撞、复活或结算，以及再次开跑。持续跑过多个片段，检查分数、拾取、障碍和输入响应。
- 视觉回归使用项目自有基准。固定视口、相机、种子和截图时刻；静态面板可按元素实际边界裁剪，避免动态背景干扰。对比应处于相同的游戏状态。确认视觉变化符合设计后再更新基准。
- 汇报修复内容、可复现步骤、实测结果和仍待核查的项目。多轮任务可在工作区记录当前状态、启动方式和证据位置，便于接续。
