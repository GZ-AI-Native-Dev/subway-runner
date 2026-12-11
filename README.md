<p align="center">
  <img src="docs/icon.png" width="76" alt="Subway Runner 图标">
</p>

<h1 align="center">Subway Runner</h1>

<p align="center">
  中文 | <a href="README.en.md">English</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Three.js-r169-3E7CB1?style=flat-square" alt="Three.js r169">
  <img src="https://img.shields.io/badge/Vite-5-D99A34?style=flat-square" alt="Vite 5">
  <img src="https://img.shields.io/badge/纯前端-零运行时网络-3E9E84?style=flat-square" alt="纯前端，零运行时网络">
  <img src="https://img.shields.io/badge/界面状态-11-7C6BCB?style=flat-square" alt="11 个界面状态">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-DE6A5C?style=flat-square" alt="MIT License"></a>
</p>

<p align="center"><b>在浏览器里复刻《地铁跑酷》：三条车道、跳跃翻滚变道、躲火车吃金币——Three.js + Vite 手写实现，无游戏引擎、无 UI 框架、零运行时网络请求。</b></p>

<p align="center">
  <img src="docs/banner.jpg" width="1000" alt="Subway Runner：标题屏与跑局画面">
</p>

<p align="center">
  <a href="#架构">架构</a> ·
  <a href="#画面">画面</a> ·
  <a href="#运行">运行</a> ·
  <a href="#玩法">玩法</a> ·
  <a href="#项目结构">项目结构</a> ·
  <a href="#测试">测试</a> ·
  <a href="#agent-技能">Agent 技能</a>
</p>

---

## 架构

<p align="center">
  <a href="docs/architecture.png"><img src="docs/architecture.png" width="1080" alt="Subway Runner 架构图：运行时主链路、资产与工具链、底座能力"></a>
</p>

<sub>点击放大 · 可编辑源文件 [docs/architecture.svg](docs/architecture.svg)（本地需安装 Ma Shan Zheng / 霞鹜文楷字体；`node tools/svg2png.mjs docs/architecture.svg docs/architecture.png` 重新导出）</sub>

- **一帧的旅程**：输入 → 状态机 → 物理碰撞 → 程序化关卡 → 对象池 → 经济存档 → 渲染 → UI/音频 → 覆盖 3D，九个环节全部手写，不依赖任何游戏引擎。
- **离线管线**：原版 `.pk` 模型包、`ui.webp` 图集、ogg 音频全部随仓库本地加载；`pk.js` 逆向解码原版打包格式，运行时不发任何网络请求。
- **金像素守护**：无头 Chrome 遍历 11 个界面状态做 DOM 断言，5 块静态面板与基线逐像素比对，外加 21 秒真实跑局验证分数上涨。

## 画面

### 标题屏

<p align="center"><img src="docs/showcase-title.jpg" width="1080" alt="标题屏：Las Vegas 涂鸦墙、Jake 与 PRESS TO PLAY"></p>

<sub>Las Vegas 主题涂鸦墙与 PRESS TO PLAY；底部 TOP RUN / ME / SHOP 三个入口，左上角设置与滑板计数。</sub>

### 跑局中

<p align="center"><img src="docs/showcase-run.png" width="1080" alt="跑局中：三车道铁轨、路障、金币弧线与 Super Sneakers 道具"></p>

<sub>三车道铁轨、路障与火车、金币弧线；左侧是 Super Sneakers 道具，右上角实时分数与金币计数。</sub>

### Save me!

<p align="center"><img src="docs/showcase-saveme.png" width="1080" alt="Save me! 复活面板：免费复活或消耗 1 把钥匙"></p>

<sub>撞车后的 Save me! 面板：5 秒倒计时内免费复活，或花 1 把钥匙继续跑。</sub>

### 自动演示

https://github.com/user-attachments/assets/ed7e3de6-c889-404f-8518-fe52acbb630e

<sub>▶ 14 秒自动驾驶实录（脚本驱动键盘，非手工操作），由 `tools/record.mjs` 录制，上方即 GitHub 内嵌播放器。720p60 高清版：[在线播放](https://github.com/user-attachments/assets/ea50a80f-27c5-4581-a265-97d59d70f64b) / [仓库文件](video/gameplay-hq.mp4)。</sub>

## 运行

环境：Node 18+、任意现代浏览器（桌面 / 移动端均可）。素材已全部在仓库里，**无需额外下载**。

```bash
cd app
npm install
npm run dev        # http://localhost:5173
```

构建静态产物（可托管到任意静态服务器）：

```bash
npm run build      # → app/dist
npm run preview
```

### 操作

| 动作 | 键盘 | 触屏 |
| --- | --- | --- |
| 跳跃 | ↑ / W | 点按 / 上滑 |
| 翻滚 | ↓ / S | 下滑 |
| 变道 | ← → / A D | 左右滑 |
| 滑板 | 空格 | — |
| 暂停 | Esc / P | 暂停按钮 |

<sub>带输入缓冲与土狼时间：落地前一刻按跳、离开车顶边缘瞬间按跳都算数，操作更跟手。长按不会连发。</sub>

## 玩法

- **三车道铁轨**：路障要跳或滚，火车要躲，坡道可以冲上车顶；部分火车会移动，撞车即结束（除非有滑板护体）。
- **金币与钥匙**：金币用于商店消费；钥匙是稀有货币，用于 Save me! 复活。
- **道具**（跑局中拾取）：

  | 道具 | 效果 |
  | --- | --- |
  | 磁铁 | 10 秒自动吸金币 |
  | 2× 倍数 | 15 秒分数翻倍 |
  | Super Sneakers | 15 秒超级跳跃 |
  | Rocket Pogo | 8 秒弹跳高跷 |
  | Jetpack | 起飞掠过车顶 |
  | Mystery Box | 随机奖励 |
  | 钥匙 | 计入钱包 |

- **滑板**：空格激活，消耗 1 块滑板（初始 3 块，商店 150 金币/块），持续 10 秒且期间撞车免疫。
- **开局 Boosts**（商店购买，开局自动消耗）：Head Start 喷气起飞、2× Score 前 20 秒翻倍、Score Booster 整局翻倍。
- **Save me!**：撞车后 5 秒倒计时，免费复活或消耗 1 把钥匙。
- **商店与收藏**：5 名角色解锁、滑板购买、昵称修改；TOP RUN 榜单记录本地最佳。

## 项目结构

```
app/
  public/game/        # 原版素材：.pk 模型包、ui.webp 图集、ogg 音频（全本地）
  src/
    main.js           # 场景 / 相机 / 跑局循环 / 状态接线（~1600 行）
    flow.js           # 界面状态机：11 状态 + crash 过渡，防递归切换
    level.js          # 程序化关卡：37 段原版路线 + 种子分支 + 可解性校验
    level-data.js     # Unity 导出的路线数据（1 Unity = 0.215 世界单位）
    pk.js             # 原版 .pk 打包格式解码 + CPU 蒙皮烘焙
    assets.js         # 贴图 / 模型缓存与角色装配
    ui.js             # ui.webp 138 帧图集 → CSS 精灵
    audio.js          # WebAudio 音效与主题曲
    title3d.js        # 标题覆盖 3D 小场景（懒构建）
    highscore3d.js    # 新高分覆盖 3D 小场景（懒构建）
    saveme3d.js       # Save me! 覆盖 3D 小场景（懒构建）
    style.css         # 面板 / 便签样式（单一事实源）
  index.html
tools/
  flow-shots.mjs      # 无头回归：11 状态 + 金像素 + 真实跑局
  goldendiff.py       # 金像素比对（python3）
  record.mjs          # 自动驾驶录制 → mp4
  cdp.mjs             # 通用 CDP 步骤驱动
  svg2png.mjs         # 架构图 SVG → PNG 导出
  goldens/            # 5 块面板基线截图
docs/                 # 架构图 / 展示图 / banner / icon
video/                # gameplay.mp4（网页预览版）/ gameplay-hq.mp4（高清版）与截图
.claude/skills/       # Agent 技能（见下）
```

## 测试

```bash
cd app
npm test                  # 无头 Chrome 全量回归
npm run test:update-golden  # 有意的 UI 改动后刷新基线
```

- 11 个界面状态逐个 `goto` + DOM 地标断言（榜单 11 行、商店 5 行、角色 5 缩略图……）。
- 5 块静态面板与 `tools/goldens/` 基线比对，平均通道容差 2.5。
- 21 秒真实跑局：分数必须上涨、金币非负、场景里必须有火车。
- 任何 console error 直接判失败。

## Agent 技能

`.claude/skills/` 下是可复用的克隆工作流技能，Agent 可直接加载：

| 技能 | 用途 |
| --- | --- |
| [game-clone-workflow](.claude/skills/game-clone-workflow/SKILL.md) | 复刻工作流总纲：硬规则、模块边界、交付节奏 |
| [game-clone-verify](.claude/skills/game-clone-verify/SKILL.md) | 验证体系：无头回归、金像素、真实跑局 |
| [game-asset-pipeline](.claude/skills/game-asset-pipeline/SKILL.md) | 资产管线：.pk 解码、图集、音频的本地化 |
| [readme-refresh](.claude/skills/readme-refresh/SKILL.md) | 按本版式重写 / 刷新双语 README |
| [game-architecture-diagram](.claude/skills/game-architecture-diagram/SKILL.md) | 手绘风架构图：SVG 设计系统 + 字体 + 导出 |

## 其他

- 三个覆盖 3D 小场景（标题 / 新高分 / Save me!）首次进入时懒构建，不阻塞首帧。
- 存档走 localStorage，读档防 NaN、防坏 JSON（曾因此修出无限滑板 bug）。
- `window.__game` / `window.__flow` 是调试与自动化钩子，回归与录制都靠它们。
- 界面美术只允许来自真图集 `ui.webp`；逐状态规格与实测记录见 [FLOW_SPEC.md](FLOW_SPEC.md)。

## License

[MIT](LICENSE) © 2026 GZ-AI-Native-Dev

<sub>关键词：地铁跑酷复刻 · Subway Surfers clone · Three.js · Vite · 无尽跑酷 · 程序化关卡 · 金像素回归 · 纯前端 · 离线可玩</sub>