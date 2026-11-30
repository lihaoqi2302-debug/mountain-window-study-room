# 山窗书屋「时间感」并行开发交接书

2026 年 11 月 30 日

## 可直接交给 Gemini

你负责山窗书屋「时间感」第一版约一半的开发和验收工作。交付六时段的采样算法、视觉配方、固定时光偏好模块，以及独立可运行的验证。Codex 同期在另一工作树接入正式场景、设置界面和运行时，最后接收你的提交、合并并做整体验收。

### 项目现状

- 山窗书屋是单机优先的 Three.js 书屋。主应用使用 Vite、React 和 TypeScript，正式场景由 `bookstore-source/` 构建，再由主应用嵌入。主要运行时代码在 `bookstore-source/src/main.js`，场景由 `bookstore-source/src/room.js` 构建。
- 本地候选版 `8c94f62a41dc9600` 已通过本轮验收。它包含沙发建模加速、织物与炉火数据等价优化，以及 44 px 手机翻页按钮、窄屏页眉修复。桌面 Chromium、Windows WebKit 模拟和 vivo X200s Android 真机均有通过记录。系统回收标签和 20 分钟热态按本轮决定跳过，iOS Safari 真机未覆盖。
- `8c94f62a41dc9600` 是**构建修订号**。核对时，实际 Git HEAD 是 `6659e85a6be8cf499a98434f5513d2bbd0221896`，已验收改动和时光原型仍在主工作树。公网已知版本为 `6b8d1a4c35d4d669`。产品范围继续以本地、离线和安静阅读为主。
- 主工作树 `D:/work/study-room-scene-input-fix`。路线参考 `D:/work/study-room-p2p/VISION.md` 的「阶段二 · 时间感」。原型位于主工作树 `experiments/time-of-day/`，其中 `index.mjs` 已有六段配方、线性颜色插值和 20 分钟过渡，`preview-lighting.mjs` 与预览页可参考，`*.test.mjs` 是既有用例。若你的环境无法读取该路径，请从交接方拿这整个目录的只读副本。

### 并行启动和文件归属

你现在即可从实际 Git HEAD `6659e85a6be8cf499a98434f5513d2bbd0221896` 建独立分支 `delegate/gemini-time-of-day`，建议工作树 `D:/work/study-room-time-gemini`。在主工作树读取原型作为参考。独立分支只新增下表的 Gemini 文件，交付时可直接将这些提交摘到 Codex 冻结的候选基线上。主工作树已有未提交成果，请保留原样。若 Git 对象不可见，向交接方索取仓库和原型副本。

| 负责人 | 独占写入范围 | 交付 |
| --- | --- | --- |
| Gemini | `bookstore-source/src/time-of-day/`、`tests/time-of-day/`、`docs/round3/gemini-time-of-day-results.md` | 时段配方、独立采样、本地设置读写、测试、六时段视觉取证和交接 |
| Codex | 工作树的既有改动、`bookstore-source/src/main.js`、`bookstore-source/src/room.js`、`bookstore-source/index.template.html`、需要的应用样式，以及 `tests/mobile/` 与集成记录 | 冻结基线、场景参数绑定、可操作设置、阅读和恢复行为、集成构建与验收 |

若现有路径或端口冲突，先通知我。Gemini 的独立预览使用独立工作树的产物和本地端口 `5327`，运行照片和日志写入该工作树的 `test-results/gemini-time-of-day/`。GitHub Pages、远端 `main`、EC2、TURN 及联机代码保持原范围。两边都可以用小型本地替身测试接口，无须等对方先写完。

### 两边共用的接口约定

模块入口 `bookstore-source/src/time-of-day/index.mjs` 使用命名导出。Codex 会依此开发正式场景接线。

| 导出 | 约定 |
| --- | --- |
| `TIME_SLOTS` | 按顺序包含 `dawn`、`morning`、`afternoon`、`dusk`、`night`、`late` 的只读数组。 |
| `sampleLighting(date, { mode, reducedMotion })` | `mode` 取 `legacy`、`auto` 或六个时段之一。返回 `{ slot, from, progress, params }`。`legacy`、非法模式或无效 `auto` 日期返回 `{ slot: 'legacy', from: 'legacy', progress: 1, params: null }`，由调用方沿用原场景。有效时段返回原型中同名字段和单位。 |
| `readTimeMode(storage)` | 使用传入的 Storage 兼容对象读 `sanctuary-time-mode-v1`，返回合法模式。缺失、损坏或读取异常回到 `legacy`。 |
| `writeTimeMode(storage, mode)` | 写入同一版本化键，成功返回 `true`，非法模式或存储异常返回 `false`。失败时调用方仍可在当前会话保留选择。 |

`params` 沿用原型中的 `windowColor`、`windowLight`、`sunColor`、`sun`、`hemiSky`、`hemiGround`、`hemi`、`ibl`、`night`、`fire`、`pend`、`lamp`、`lampGlow`、`table`、`shelf`、`exposure`。颜色为每通道 0–1 的线性 RGB 三元组。`night` 为 0–1，`fire` 与 `shelf` 沿用原型的比例，灯光强度及曝光保持原型的标定。调用方用固定 `night` 的配方作为映射参考值，`legacy` 直接走现有管线。灯光与曝光采用有限数值，明暗变化在配方中完成。采样接受注入的 Date，状态读写接受注入的 Storage。运行时调用频率和对象绑定由 Codex 处理。

### 你需要完成的工作

1. **实现采样与过渡。** 时段从设备本地时间的 05:00、08:00、12:00、17:00、19:00、23:00 开始。每段开始后用约 20 分钟从上一段平滑过渡，午夜保持深夜，直到清晨开始。固定时段直接取目标配方。启用减弱动态效果时直接取当前时段配方。纯采样不依赖 DOM、WebGL、网络或隐式时钟。
2. **调六组视觉配方。** 从已有配方出发。清晨偏雾蓝，上午清透，午后偏暖，黄昏保留橘紫过渡，夜晚沿用暮蓝窗光和炉火对照，深夜让室内安静变暗。保持烤燕麦沙发、深胡桃木和酒红地毯的层次。聚焦现有窗光、灯、炉火和曝光，使用现有素材。拍一组同机位样片和至少一组黄昏渐变起点、中点、终点对照。优先复用只读原型和暂存构建，本机若只拿到 Git 基点，照片须标明使用的构建身份。正式候选版上的对照由 Codex 独立复验。
3. **固定时光偏好。** 完成模式校验与持久化，覆盖空白配置、坏值、读写异常。旧原型的滑条值留在实验页。用户在正式界面显式选择跟随本地时间或固定时段。
4. **交可复跑验证。** 用 Node 测试覆盖六段边界、跨日、过渡起中终点、减弱动态、非法输入、存储失败、配方字段与范围。视觉证据写清构建修订、尺寸、画质、机位和时段。至少对桌面高画质和 390 px 低画质预览分别记录结果。无法出图的项目如实标未测，附可复跑命令。

### Codex 同期交付

1. 冻结验收基线，建立本地 Git 提交，记录提交与构建修订号的对应关系。保留回滚点。
2. 将接口接入正式运行时。低频采样，在现有渲染节奏内应用变化。保留入场曝光、WebGL 恢复、稳定阴影和四向预热，避免逐帧分配或重复修改灯光基值。阅读、查看藏书或打开面板时维护原有可读性和输入边界。
3. 在现有设置中接线「经典夜景」「跟随本地时间」「固定时光」及六个时段。新访客默认经典夜景。偏好本地化，刷新和断网后能恢复，旧值或读写失败仍能进屋和阅读。
4. 合并后在同一构建、机位和画质验证六时段、切换与回到经典夜景。覆盖 360/390 px 布局、按键及触控、离线恢复、WebGL 恢复、转向采样、加载及翻页。真机可用时复测 Android，单独记录 iOS 和设备测试缺口。跑 `npm run typecheck`、`npm run build:public`、`npm run test:release`。整体验收后再决定预览或发布。

### Gemini 交付给 Codex 的内容

请回传分支、基点和最终 commit，附变更清单、精确复跑命令、通过/失败/未测矩阵、截图索引与原始数据位置，以及接口符合性说明。报告写入 `docs/round3/gemini-time-of-day-results.md`，截图和日志随本地目录另交。可提供独立补丁或 Git 提交。完成后用 `git status --short` 说明工作树状态。若发现必须修改 Codex 独占文件，请先给出复现、改动建议和受影响的接口，由 Codex 在集成分支处理。

第一版交付到六时段渐变和固定时光。四季窗景、节气物件、真实天气和多人同步留待之后。最终合并由 Codex 执行。
