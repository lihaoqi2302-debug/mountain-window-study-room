# 首次进屋分段计时

在 Windows 桌面运行。安装仓库锁定的依赖和 Playwright Chromium 后，从仓库根目录执行。

```powershell
npm run build:public
node scripts/perf/boot-phases.mjs
```

默认从 `dist-public` 启动本地静态服务，依次跑桌面大屏和 390 px 触控模拟。每种环境用 3 个全新浏览器上下文，各跑一次首次导航及同会话第二次导航。两次导航都屏蔽 Service Worker，静态响应允许 HTTP 缓存。报告写到 `test-results/boot-phases/report.json`。环境变量 `STUDY_BOOT_DIST`、`STUDY_BOOT_PORT`、`STUDY_BOOT_REPORT` 可覆盖相应路径和端口。

| 阶段结束标记 | 记录内容 |
| --- | --- |
| `setup-ready` | 渲染器、场景与基础交互准备 |
| `cover-ready`、`artwork-ready` | 封面及画作纹理分别就绪 |
| `room-built` | 同步执行 `buildRoom()` |
| `props-ready` | 家具交互、藏书拾取、行走与唱片机绑定 |
| `book-ready`、`scenery-ready` | 初始书页准备、窗景及环境准备 |
| `warm-start`、`warm-ready` | 后处理等准备结束、四向预热返回 |
| `fonts-ready` | 预热后的剩余字体等待 |
| `first-draw` | 第一次后处理绘制调用返回 |
| `entry`、`explore` | 准备移除加载遮罩、交互开放 |

各段是场景 iframe 内的墙钟时间。资源等待可能与其他工作重叠。预热、绘制调用返回以及场景进入可操作的标记都属于浏览器侧证据，不能单独推出 GPU 完成耗时或实际显示帧率。触控模拟也需与 iOS、Android 真机报告分别记录。

普通访问不会写入这些标记。脚本末尾会用一个未注入计时开关的新浏览器上下文验证这一点。

## 首轮结果

本地候选修订 `1f638c9d7adda6e8`，每格为三轮中位数，单位秒。

| 配置 | 缓存 | 导航到可操作 | 建房 | 四向预热 | 进场 |
| --- | --- | ---: | ---: | ---: | ---: |
| 桌面高画质 | 冷 | 6.72 | 1.49 | 1.26 | 2.80 |
| 桌面高画质 | HTTP 暖 | 6.43 | 1.38 | 1.22 | 2.80 |
| 390 px 低画质模拟 | 冷 | 5.80 | 0.96 | 0.77 | 2.81 |
| 390 px 低画质模拟 | HTTP 暖 | 5.63 | 0.85 | 0.97 | 2.80 |

进场动画耗时稳定。动画之前，建房与预热是两段最大的单项。优化预热前应固定同机位和快速转向用例，比较可操作后的第一段连续帧，避免将首次着色器或纹理准备成本转移到用户操作时。

## 四向与单向预热对照

```powershell
node scripts/perf/prewarm-ab.mjs
node scripts/perf/prewarm-ab.mjs --reverse
```

对照脚本从同一公开构建启动两个本地静态服务。候选只替换预绘方向列表，保留 `compileAsync`、着色器、加载顺序和进场。脚本校验两个 iframe 路径实际返回的 HTML，再用新浏览器上下文交替运行三组配对。桌面走鼠标拖动，390 px 模拟走触控输入，每次都检查镜头真实转动。

转向数据统计的是 rAF 回调间隔。截图在转向采样之后才抓取，用于检查最终画面是否可见，瞬时单帧仍需专门的逐帧检查。原始证据在 `test-results/prewarm-ab/` 和 `test-results/prewarm-ab-reverse/`。

修订 `1f638c9d7adda6e8` 的结果如下。每行各有三组配对，时间为中位数。

| 环境与首次拖动 | 可操作时间，四向 → 单向 | 首转最长回调间隔，四向 → 单向 |
| --- | ---: | ---: |
| 桌面高画质，向左 | 7.02 → 6.57 秒 | 16.8 → 50.1 ms |
| 桌面高画质，向右 | 6.71 → 6.57 秒 | 16.8 → 16.8 ms |
| 390 px 低画质模拟，向左 | 5.93 → 5.72 秒 | 16.7 → 16.8 ms |
| 390 px 低画质模拟，向右 | 6.24 → 5.64 秒 | 16.8 → 16.7 ms |

两侧拖动的实际角度不同，各行只比较同侧的两个版本。高画质向左时，三次单向预热均出现约 50 ms 的回调间隔，正式路径继续使用四向预热。低画质可继续做真机对照。下一项性能调查优先分解 `buildRoom()`。

## 建房细分

同一个分段脚本会输出 `roomMarks`，记录墙面纹理、书脊图集、其他纹理、外壳、书架、壁炉、沙发、其他阅读家具及灯饰。首次细分中，桌面高画质的阅读岛段约 450 ms，壁炉段约 203 ms，其他程序纹理约 349 ms。阶段上界包括该段内发生的几何合并。

法线贴图改为预计算整数坐标的插值权重。用 Node 端像素缓冲逐一比对，圈绒、皮革和羊毛三张 512 px 法线图的 RGBA 字节哈希相同，局部生成中位数分别从 32.4、32.5、44.3 ms 降至 27.1、25.5、31.5 ms。这组是函数微基准。

沙发盖毯的碰撞计算按三角形覆盖的横坐标分桶。浏览器内对照每档三次，沙发的 45 组几何属性数组逐一 SHA-256 相同。仅测建房函数时，高、中、低档沙发段中位数分别从 408、240、56 ms 降到 63、51、26 ms。艺术画作在该几何夹具中使用占位纹理，两版条件相同。完整书屋另外跑分段计时与交互回归。

壁炉的 32³ 流动噪声场改为预计算每轴三线性插值索引和权重。32,768 字节数据逐字节一致，高档炉火创建的 Node 微基准从 26.4 ms 降到 2.2 ms。低档继续使用原有轻量贴片。

沙发几何对照使用 `node scripts/perf/sofa-geometry.mjs`。脚本从 Git 读取基线 `6659e85`，用同套本地依赖分别构建基线和工作树，核对三档画质中每个网格的非空属性与索引缓冲区。旧的分段计时对照可加 `--captured-baseline` 读取本地 `room-reference.mjs`。

`node scripts/perf/texture-equivalence.mjs` 从同一 Git 基线复验三张 512 px 法线图的 RGBA 与混合后的 32³ 炉火流动场。脚本检查尺寸、字节长度及逐字节等价，并打印 SHA-256。

证据见 `test-results/room-build-phase/` 内的 `report.json`、`candidate.json`、`normal-baseline.json`、`normal-candidate.json`、`sofa-geometry.json`、`flame-baseline.json` 和 `flame-candidate.json`。

进一步测试 `--bins=16` 和 `--bins=64`。沙发几何仍逐字节相同，16 桶在高档较慢，64 桶在中低档没有稳定收益，保留 32 桶。另在壁炉及柴火筐尝试复用劈柴侧面的中间顶点数据，三档几何属性一致，耗时变化方向不一致，因此撤回该变更。原始证据为 `sofa-bins-16.json`、`sofa-bins-64.json` 和 `hearth-geometry.json`。

## 四向预热细分

修订 `fbbe56acbc9331a1` 完成 12 轮计时与普通访问零计时标记检查。`warmMarks` 从进入离屏预热开始，依次记录编译等待、四向绘制及其定时器让出、恢复目标。各阶段独立取三轮冷启动中位数，单位毫秒。绘制计时包含调用和让出，不能当作 GPU 完成时刻。

| 配置 | 编译 | 第一向 | 第二向 | 第三向 | 第四向 | 导航到可操作 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 桌面高画质 | 132 | 643 | 162 | 246 | 12 | 6,244 |
| 390 px 低画质模拟 | 103 | 346 | 165 | 291 | 13 | 5,707 |

大部分等待出现在前三向绘制阶段。`warm-breakdown.json` 保留各次记录。相同修订通过连续转向、指针锁定、双指缩放隔离、翻页和 WebGL 恢复检查。进场计时通过长帧及回调阻塞验证，CDP 页面冻结未观察到停帧，证据中单列为未测。

`node scripts/perf/prewarm-ab.mjs --small-target` 和 `node scripts/perf/prewarm-ab.mjs --small-target --reverse` 只比较 48 px 与 16 px 离屏目标，均执行四向预热。24 次浏览器采样完成，四组首次转向的最长回调间隔中位数均为 16.8 ms。16 px 的预热中位数改善介于 18–225 ms，同向配对结果受首次编译开销和运行顺序影响。左转组的 390 px 进场耗时中位数反而多 48 ms。保留 48 px 目标，试验报告在 `test-results/prewarm-ab-target/` 与 `test-results/prewarm-ab-target-reverse/`。

## 本轮收尾

本地公开构建修订 `fbbe56acbc9331a1`，核心 12,805,408 B，场景扩展 7,383,040 B。构建内的类型检查及 10 项发布审计均通过。390 px 浏览器触控模拟在保存离线版后断网新开页面，内置书可翻页，本地六页 PDF 可导入、缩放和翻页，未记录页面错误或请求失败。原始输出为 `test-results/parallel-round3/room-final-offline.json`。本轮真机 iOS/Android、后台切回与公网部署未验收。

后续补测使用 `node tests/mobile/real-device/lifecycle-cdp.mjs`。同一修订在桌面 Chromium 的 360 px 与 390 px 触控模拟均通过。外层和 iframe 都收到原生的隐藏、冻结、恢复和重新可见事件。冻结期间定时器、rAF 和场景帧计数停止。两档视口在开场冻结约 3.5 秒后，重新可见到可操作分别为 29 ms 和 11 ms。阅读态冻结约 30 秒后回到同一文档，保留页码并可触控翻页。原始结果为 `test-results/mobile-lifecycle-cdp/report-360.json` 和 `report-390.json`。移动系统切 App、标签被回收后的重载，以及公网部署仍需单独验收。

移动翻页按钮在粗指针下的最小尺寸提高到 44×44 CSS px。生命周期脚本先在 360 px 旧构建确认 38×38 px 会触发断言，再在本地修订 `b0404f13fd2b315e` 验证 360 px 和 390 px 的两个按钮尺寸。实际触点距「下一页」按钮中心向外 20 px，超出旧按钮半径。冻结前后各点一次，页码从 1 到 2 再到 3。公开构建核心包增加 20 B。失败对照和最新完整报告位于 `test-results/mobile-lifecycle-cdp/read-arrows-red-360.json` 与 `test-results/mobile-lifecycle-cdp/report.json`。

阅读页眉回归先在 `b0404f13fd2b315e` 复现 360 px 章节名被「共学」按钮覆盖，再在 `8c94f62a41dc9600` 验证。720 px 及以下把该入口放进页眉右侧留白。360/390 px 下入口尺寸为 66×44 px，与页眉最小水平间距 6 px，与阅读工具垂直间距 16 px。四个视口（360、390、1024、1280 px）都通过交叠检查，关闭共学面板后焦点回到入口。1024/1280 px 额外用 Enter 打开和 Escape 关闭面板。30 秒冻结恢复、断网打开内置书及 PDF 导入、缩放与翻页也通过。证据见 `test-results/mobile-lifecycle-cdp/reading-header-8c94f62a41dc9600.json`、`test-results/reading-header-desktop/report.json` 和 `test-results/parallel-round3/reading-header-offline.json`。
