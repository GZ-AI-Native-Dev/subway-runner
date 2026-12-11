# Game-clone skills

三个从本项目（Subway Surfers 1:1 浏览器克隆）实战中提炼的 Agent 技能，
适用于任何「把原版游戏复刻成浏览器游戏」的项目，不限于本项目。

| 技能 | 职责 |
|---|---|
| `clone-verify` | 证明克隆真的 1:1 匹配原版，而不是「build 绿了」。三层验证：全状态遍历截图 + 静态面板黄金像素差分（live 面板用 DOM landmark 断言）+ 真实计时游玩跑一圈。内置陷阱警告：headless WebGL 黑画布、dev server 端口/127.0.0.1 绑定契约、参照图尺寸不匹配、game-vs-landing-page 死指标。 |
| `clone-workflow` | 无人值守构建循环怎么跑：交接读 `state.json` + `handoff.md`（不要读巨大的 session jsonl）；bug 反馈先 `rebuild-status` 再选 `rebuild-note` / `rebuild-start`；「完成」的定义是 clone-verify 三层通过，不是 builder 自报。 |
| `clone-assets` | 真 Unity 导出素材（`.pk` 模型/贴图/姿态片段/随机关卡数据）接线：先解码再写、孤立 viewer 页批量截图优于逐张翻、数据驱动关卡布局、接不上的老实记 "intentionally not wired, reason: X"，不硬凑。 |

三者配套：`clone-workflow` 驱动循环，`clone-assets` 换真素材，`clone-verify` 出证明。

## 安装

每个技能就是一个目录 + 一份 `SKILL.md`，复制到你的 Agent 的技能目录即可：

```bash
# DSH（DeepSeek Harness）/ 通用 agents 目录
cp -r skills/clone-verify skills/clone-workflow skills/clone-assets ~/.agents/skills/

# Claude Code（项目级）
cp -r skills/clone-verify skills/clone-workflow skills/clone-assets .claude/skills/
```

装完重开会话（或等技能目录刷新），对 Agent 说「验证这个克隆是不是真 1:1」、
「给 build 循环反馈这个 bug」、「把真素材接进来」就会触发对应技能。

## 编辑注意（真实踩坑）

`SKILL.md` 的 YAML frontmatter 里，`description` 若是未加引号的纯量，
**不能出现「冒号+空格」**（如 `fixing: "..."`），否则 YAML 解析失败，
DSH 会静默拒绝注册该技能并报 `skill "X" is unknown or no longer available`。
改完务必用真 YAML 解析器验证 frontmatter，不要只目测。

## 历史

旧版项目内技能（`game-clone-verify`、`game-clone-workflow`、`game-asset-pipeline`、
`game-architecture-diagram`、`readme-refresh`）原在 `.claude/skills/`，
已删除并被本目录的三个通用技能取代；旧内容仍可在 git 历史中找到。
