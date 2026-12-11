# 工具配置、运行验收与任务协调

## 安装并调用 Skill

解压交付包，把整个 browser-runner-development 目录放到 Codex 用户技能目录下。Windows 默认位置是 `%USERPROFILE%\.codex\skills`，macOS/Linux 默认是 `~/.codex/skills`。如果设置了 CODEX_HOME，就使用该目录下的 skills。最终路径应为 `skills/browser-runner-development/SKILL.md`，并保留同目录的 references。

在打开目标项目的 Codex 聊天中输入示例请求：

> 使用 $browser-runner-development。先把这个项目跑起来，从正常开局复现滑铲穿不过障碍的问题。记录实际现象和预期结果，修复后验证正常滑铲、过早滑铲和重新开局。

## 本地运行与验收

需要 Node.js/npm 和 Chrome。使用项目声明的 Node 版本和锁文件。Three.js 和 Vite 随 npm 依赖安装。只有运行样例的像素对比脚本时才需要 Python 和 Pillow；脚本以浏览器抓到的 PNG 为输入。

以附件中的目录结构为例，从项目根目录进入 app 后执行：

```sh
cd app
npm ci
npm exec -- vite --host 127.0.0.1 --port 5199 --strictPort
```

打开 http://127.0.0.1:5199/，按标题界面进入游戏。方向键切换车道、向上跳、向下滑铲，Esc 暂停。在另一终端进入 app 执行 `npm run build`，产物在 app/dist。要验证生产构建，可执行 `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`，再打开 http://127.0.0.1:4173/。

样例有三个具体的移植点：

1. app/package.json 没有 dev 脚本，因此启动使用上面的 Vite 命令。测试脚本配置指向 app/tools，但压缩包实际把测试放在根目录的 tools。先核对当前检出的目录，然后从根目录运行 `node tools/flow-shots.mjs`。
2. 历史巡检脚本写死了 macOS 的 Chrome 路径、`/tmp/node_modules/` 中的 ws 和 `python3`。移到 Windows 或新机器时，把 Chrome 可执行文件、ws 的模块解析位置和 Python 命令改为当前环境有效值。用同一个 Python 安装 Pillow（`python -m pip install Pillow`），并先验证 `python -c "from PIL import Image"` 成功。可先手动完成首轮验收，再迁移自动脚本。
3. 脚本默认访问 5199。测生产预览时，把环境变量 FLOW_URL 设为相应地址（PowerShell 示例 `$env:FLOW_URL = 'http://127.0.0.1:4173/'`）。截图写入 shots/，静态基准在 tools/goldens/。先保留原基准，确认视觉变化正确后再使用 `--update-golden`。

## 组长带队

- **先实测并建任务单。** 每项给出目标、复现步骤、允许改的文件、接口约定、验收动作、预期产物。例子是“关卡代理只改关卡模块和对应测试页，输出可重复的障碍序列和两组试玩结果”。
- **按独立模块派工。** 在允许使用子代理的环境中，先拆成关卡、场景、界面等可独立验证的工作。组长持有共享入口的集成权。无并行能力时依次完成同一批任务。
- **收结果后再接入。** 收到模块的测试结果和改动清单后，组长接入 imports、生命周期、每帧更新和窗口 resize。必须共享文件时，先划定改动位置，并在编辑前重新读取文件。
- **分层验收。** 单模块看独立预览页。整合后跑构建、状态巡检、约 20 秒正常试玩以及缺陷的失败边界。记录输入、状态、截图、控制台结果和构建版本。自动构建反馈用真实复现证据，避免从截图猜交互问题。

历史记录中的组长是 DeepSeek Harness 主代理，使用 `workflow`、`subagent`、`send_message`、`list_agents`、`wait_agent`。后台工作流第一阶段启动 3 个分析任务，随后被取消，4 个实现任务通过独立派工继续。换到其他平台时，按上面的职责和交付物执行。

模型名是历史会话记录。开场配置是 `pai-eas-coder390-clone / qwen3.8-27b-coder390-dsh`，集中派工时是 `magpie / qoder/mmodel_latest`。其他请求先后出现 `dsh-provider-qoder / mmodel_latest`、`magpie / qoder/gmodel_latest`、`dsh-provider-qoder / gmodel_latest` 和 `xcodex-xcoder10 / Xcoder1.0`。子代理和 Craft Anything 构建器实际使用的模型，以及 latest 别名对应的底层模型，附件没有确认。执行任务时使用当前环境支持的编码模型。

## 可选的 Craft Anything

按官方发行页安装与平台匹配的版本。打开终端运行 `craft-anything-cli --help`，确认命令可用，然后用 `craft-anything-cli rebuild --help` 查看当前版本参数。在已授权的项目中，从小范围的原创任务开始，把目标、相关状态、验收动作和允许的文件范围写入任务描述。历史记录中的缺陷反馈命令是 `rebuild-note`，先通过本机帮助核对是否支持。游戏打开后，用 CDP 或手动输入验收，并确认评分比较的是同一个游戏的同一个状态。[官方发行页](https://github.com/storytold/craft-anything/releases) · [工作流文档](https://craft.wiki/apps/craft-anything/workflows/)
