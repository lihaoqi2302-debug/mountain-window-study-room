# 山窗书屋「时间感」第一版 · Gemini 并行交付与验证报告

2026 年 11 月 30 日

## 1. 交付基线与文件范围

- **分支**：`delegate/gemini-time-of-day`
- **基点提交**：`6659e85a6be8cf499a98434f5513d2bbd0221896`（`fix/scene-input-coupling` HEAD）
- **独立工作树**：`D:/work/study-room-time-gemini`
- **主工作树状态**：`D:/work/study-room-scene-input-fix` 未做任何修改，既有未提交成果保留原样。
- **暂存候选构建**：从主工作树只读复用到 `D:/work/study-room-time-gemini/dist-public/`（gitignored）。构建元数据：`revision: 8c94f62a41dc9600`、`commit: 6659e85a6be8cf499a98434f5513d2bbd0221896`、`dirty: 17`、`builtAt: 2026-11-30T08:57:41.469Z`。

### 变更清单（严格限定在 Gemini 独占写入范围）

| 文件 | 用途 |
| --- | --- |
| `bookstore-source/src/time-of-day/presets.mjs` | 六时段排期表（`05:00`、`08:00`、`12:00`、`17:00`、`19:00`、`23:00`）、20 分钟过渡常量、IEC 61966-2-1 sRGB→线性 RGB 转换、六组不可变冻结配方 |
| `bookstore-source/src/time-of-day/storage.mjs` | `sanctuary-time-mode-v1` 版本化键校验及注入式 `readTimeMode(storage)` / `writeTimeMode(storage, mode)` |
| `bookstore-source/src/time-of-day/index.mjs` | 公共命名导出入口：`TIME_SLOTS`、`TIME_MODE_STORAGE_KEY`、`sampleLighting(date, { mode, reducedMotion })`、`readTimeMode`、`writeTimeMode` |
| `tests/time-of-day/time-of-day.test.mjs` | Node 单元测试（21 项）：时段边界、20 分钟 smoothstep、跨日深夜、DST、减弱动态、非法输入、跨 realm Date、存储容错与隐式时钟/全局存储隔离、配方字段及范围、`night` 基准标定 |
| `tests/time-of-day/preview-lighting.mjs` | 独立预览帧级可逆灯光绑定（全量映射 16 个字段到 `room` / `scene` / `renderer` 并逐帧恢复） |
| `tests/time-of-day/preview-lighting.test.mjs` | Node 单元测试（4 项）：`night` 恒等保持、`morning`/`dusk` 应用与恢复、帧间动态状态保留、非法输入原子拒绝 |
| `tests/time-of-day/preview-server.mjs` | 独立预览 HTTP 服务，绑定 `127.0.0.1:5327`（可通过 `STUDY_TIME_PORT` / `STUDY_TIME_DIST` 覆盖），直接加载工作树 `dist-public/` 与 `bookstore-source/src/time-of-day/` |
| `tests/time-of-day/preview.html` | 独立预览壳页面（支持经典夜景、跟随时间滑条及六个固定时段） |
| `tests/time-of-day/preview-controller.mjs` | 预览控制器，挂载于 `window.__timePreview` 供人工与 Playwright 复现控制 |
| `tests/time-of-day/capture-visuals.mjs` | Playwright 自动化视觉采集脚本，输出桌面高画质与 390 px 移动端低画质 PNG 与原始 JSON |
| `docs/round3/gemini-time-of-day-results.md` | 本交接验证报告 |

## 2. 共用接口符合性说明

入口模块：`bookstore-source/src/time-of-day/index.mjs`

| 导出项 | 约定要求 | 实现情况 |
| --- | --- | --- |
| `TIME_SLOTS` | 按顺序包含 `dawn`、`morning`、`afternoon`、`dusk`、`night`、`late` 的只读数组 | 符合；`Object.freeze(['dawn', 'morning', 'afternoon', 'dusk', 'night', 'late'])` |
| `sampleLighting(date, { mode, reducedMotion })` | 返回 `{ slot, from, progress, params }`；`legacy`、非法模式或 `auto` 下无效日期返回 `{ slot: 'legacy', from: 'legacy', progress: 1, params: null }` | 符合；使用 `Date.prototype.getTime/getHours/...call(date)` 跨 realm 安全读取本地时钟，不依赖 DOM、WebGL、网络或隐式 `new Date()` |
| `readTimeMode(storage)` | 使用注入 Storage 读写 `sanctuary-time-mode-v1`，缺失/损坏/异常回到 `'legacy'` | 符合；仅调用传入 `storage.getItem`，单测中验证全局 `localStorage` 抛错也不会触发 |
| `writeTimeMode(storage, mode)` | 写入同键，成功 `true`，非法模式或存储异常返回 `false` | 符合；非法模式不触发 `setItem` 即返回 `false` |
| `params` 16 字段与单位 | `windowColor`、`windowLight`、`sunColor`、`sun`、`hemiSky`、`hemiGround`、`hemi`、`ibl`、`night`、`fire`、`pend`、`lamp`、`lampGlow`、`table`、`shelf`、`exposure`；颜色为 0–1 线性 RGB 三元组，`night` 保持原场景参考基值 | 符合；全部参数深冻结，`night` 严格保持原标定值（`windowColor: 0x7197c4`、`windowLight: 5.6`、`sun: 0.049`、`night: 0.71`、`fire: 1`、`pend: 14.4`、`lamp: 3.25`、`lampGlow: 0.68`、`table: 0.2`、`shelf: 1`、`exposure: 1.08`） |

## 3. 六时段视觉配方与调优说明

在正式候选构建 `8c94f62a41dc9600` 上对比原型配方后，保持 `night` 基准完全不动，对其余五个时段做了以下收口调优：

| 时段 | 起点 | 原型主要参数 | 最终定稿与调优理由 |
| --- | --- | --- | --- |
| `dawn`（清晨） | 05:00 | `windowColor: 0x8fa9c8`, `windowLight: 4.2`, `exposure: 1.04` | `windowColor: 0x80a4d4`, `windowLight: 4.8`, `sunColor: 0xb8d0ee`, `sun: 0.28`, `hemiSky: 0x9bb4d4`, `night: 0.42`, `fire: 0.22`, `pend: 5.0`, `lamp: 1.0`, `lampGlow: 0.22`, `table: 0.08`, `shelf: 0.45`, `exposure: 1.02`；冷雾蓝更明确，余烬与辅助灯温和收敛 |
| `morning`（上午） | 08:00 | `windowLight: 7.0`, `sun: 0.9`, `hemi: 0.6`, `ibl: 0.40`, `exposure: 1.00` | `windowColor: 0xd8e5f2`, `windowLight: 8.2`, `sunColor: 0xfff5e4`, `sun: 1.12`, `hemiSky: 0xcbd8e6`, `hemi: 0.66`, `ibl: 0.46`, `night: 0.04`, `fire: 0.12`, `shelf: 0.25`, `exposure: 1.04`；改善原型曝光偏暗问题，使自然日照清透而不刺眼 |
| `afternoon`（午后） | 12:00 | `windowColor: 0xf2d6a8`, `windowLight: 6.4`, `sun: 0.8`, `exposure: 1.02` | `windowColor: 0xf5cc8c`, `windowLight: 7.4`, `sunColor: 0xffca82`, `sun: 0.96`, `hemiSky: 0xdfc49c`, `hemiGround: 0x926242`, `hemi: 0.52`, `ibl: 0.38`, `fire: 0.18`, `exposure: 1.04`；拉开与上午的暖金斜光色温差 |
| `dusk`（黄昏） | 17:00 | `windowColor: 0xd59a7a`, `sunColor: 0xffa878`, `hemiSky: 0xb09aa8`, `fire: 0.65` | `windowColor: 0xe09266`, `windowLight: 5.4`, `sunColor: 0xff9b64`, `sun: 0.36`, `hemiSky: 0xa084aa`, `hemiGround: 0x785046`, `hemi: 0.32`, `night: 0.46`, `fire: 0.72`, `pend: 10.5`, `exposure: 1.06`；强化暖橘窗光与灰紫天光的橘紫过渡，室内灯与炉火顺滑点亮 |
| `night`（夜晚） | 19:00 | 原型基准值 | **未改动**：严格沿用暮蓝窗光 + 暖橘炉火对照基线 |
| `late`（深夜） | 23:00 | `windowLight: 2.4`, `hemi: 0.12`, `ibl: 0.14`, `fire: 0.45`, `lamp: 2.4`, `exposure: 1.10` | `windowColor: 0x4b6894`, `windowLight: 1.8`, `sunColor: 0x899cc6`, `sun: 0.015`, `hemiSky: 0x627494`, `hemiGround: 0x45362e`, `hemi: 0.10`, `ibl: 0.12`, `night: 1.0`, `fire: 0.32`, `pend: 0`, `lamp: 1.9`, `lampGlow: 0.44`, `table: 0.10`, `shelf: 0.28`, `exposure: 0.94`；将原型抬高的 `1.10` 曝光压低到 `0.94`，让室内真正安静变暗，同时保持烤燕麦沙发、深胡桃木和酒红地毯层次清晰可辨 |

## 4. 可复跑命令

在 `D:/work/study-room-time-gemini` 下执行：

```powershell
# 1. Node 核心采样、存储与灯光绑定单元测试（25 项）
node --test tests/time-of-day/time-of-day.test.mjs tests/time-of-day/preview-lighting.test.mjs

# 2. 启动独立预览服务（本地端口 5327，使用工作树 dist-public）
node tests/time-of-day/preview-server.mjs

# 3. 自动化视觉采集（桌面高画质 1280x800 + 移动低画质 390x844）
$env:PLAYWRIGHT_MODULE="D:/work/study-room-scene-input-fix/node_modules/playwright/index.mjs"
node tests/time-of-day/capture-visuals.mjs
```

> [!NOTE]
> 本机诊断发现：Chromium 无头模式默认及 `--use-angle=swiftshader` 均会走 SwiftShader 软渲染，在 `high` 档位 HalfFloat MSAAx4 + `UnrealBloomPass` 下极慢且出现右半屏白雾过曝；使用 `--use-gl=angle --use-angle=d3d11 --ignore-gpu-blocklist` 调用本机 NVIDIA GeForce RTX 4060 Laptop GPU 后渲染正常、零报错且约 50 秒完成全部 29 张截屏。

## 5. 通过 / 失败 / 未测矩阵

| 验证项目 | 状态 | 范围与实测结果 |
| --- | --- | --- |
| `time-of-day.test.mjs` | **通过** | 21/21 用例通过：6 段边界、20 分钟 smoothstep、跨日保持 `late`、DST 随本地时钟、减弱动态立即到位、非法模式/无效日期回 `legacy`、跨 realm Date、冻结不可变、`sanctuary-time-mode-v1` 读写及异常容错 |
| `preview-lighting.test.mjs` | **通过** | 4/4 用例通过：`night` 恒等映射、`morning`/`dusk` 应用与恢复、动态房态保留、NaN/Infinity 原子拒绝 |
| 桌面高画质独立预览采集 | **通过** | `1280×800`、`quality: "high"`、`dpr: 1`、`scenery: "mountain"`、RTX 4060 D3D11；16 张截屏完成，0 `pageerror`，0 `console.error`；覆盖 `legacy`、六时段、`17:00/17:10/17:20`、`19:00/19:10/19:20`、`window-morning/dusk/late`、减弱动态与刷新持久化 |
| 390 px 移动端低画质预览采集 | **通过** | `390×844`（`deviceScaleFactor: 3`, `hasTouch: true`, `isMobile: true`, iPhone 13 UA）、自动画质降档 `quality: "low"`、`dpr: 1.25`；13 张截屏完成，0 `pageerror`，0 `console.error`；覆盖 `legacy`、六时段、`19:00/19:10/19:20`、`window-morning/dusk/late`、减弱动态与刷新持久化 |
| 正式场景接线、设置 UI、阅读/断网/WebGL 恢复 | **未测** | 属于 Codex 独占范围（`main.js`、`room.js`、设置界面），留待合入集成分支后联测 |
| `npm run typecheck` / `build:public` / `test:release` | **未测** | 本工作树未改正式入口与构建配置，按交接约定由 Codex 合并后统一执行 |
| Android / iOS Safari 真机复测 | **未测** | 真机仅由 Codex 在集成分支验收；本机 390 px 结果为桌面 Playwright + GPU 模拟 |

## 6. 截图索引与原始数据位置

原始输出目录：`D:/work/study-room-time-gemini/test-results/gemini-time-of-day/`（gitignored，随本地目录另交）

- **原始遥测与校验 JSON**：`test-results/gemini-time-of-day/capture-results.json`
- **构建身份**：`revision: 8c94f62a41dc9600`（`commit: 6659e85a6be8cf499a98434f5513d2bbd0221896`, `dirty: 17`）

### 桌面高画质（`desktop-high/`）

- **环境**：`1280×800`，`quality: "high"`，`dpr: 1`，`scenery: "mountain"`，`glRenderer: ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU ... D3D11)`
- **主同机位**：`position: [-3.29, 1.33, 3.30]`，`target: [-1.63, 1.13, -0.70]`，`fov: 48`（默认 `explore` 视角）
  - `legacy.png`（`mode: legacy`, `applied: false`）
  - `dawn.png` / `morning.png` / `afternoon.png` / `dusk.png` / `night.png` / `late.png`
  - 午后→黄昏渐变：`afternoon-to-dusk-start-1700.png`（`progress: 0`）、`afternoon-to-dusk-mid-1710.png`（`progress: 0.5`）、`afternoon-to-dusk-end-1720.png`（`progress: 1`）
  - 黄昏→夜晚渐变：`dusk-to-night-start-1900.png`（`progress: 0`）、`dusk-to-night-mid-1910.png`（`progress: 0.5`）、`dusk-to-night-end-1920.png`（`progress: 1`）
- **朝窗对照机位**：`position: [2.2, 1.45, 2.8]`，`target: [-2.6, 1.25, -0.1]`，`fov: 50`
  - `window-morning.png` / `window-dusk.png` / `window-late.png`（同机位验证窗玻璃 `night` 反射、窗光落点、落地灯/台灯光斑与地毯/沙发层次）

### 390 px 移动端低画质（`mobile-390-low/`）

- **环境**：`390×844`，`devicePixelRatio: 3`，`quality: "low"`，`dpr: 1.25`，`hasTouch: true`，`isMobile: true`，`scenery: "mountain"`
- **主同机位**：`position: [-0.25, 1.32, 3.04]`，`target: [0.05, 1.02, -0.76]`，`fov: 48`
  - `legacy.png` / `dawn.png` / `morning.png` / `afternoon.png` / `dusk.png` / `night.png` / `late.png`
  - 黄昏→夜晚渐变：`dusk-to-night-start-1900.png`（`progress: 0`）、`dusk-to-night-mid-1910.png`（`progress: 0.5`）、`dusk-to-night-end-1920.png`（`progress: 1`）
- **朝窗对照机位**：`window-morning.png` / `window-dusk.png` / `window-late.png`

## 7. 给 Codex 集成时的非阻塞建议

1. `bookstore-source/src/room.js` 当前 `buildRoom()` 返回了 `windowLight`、`sun`、`hemi`、`fireLight`、`lampSpot`、`lampCone`、`shelfLights`、`windowPane`，但未直接挂出以下三个对象：
   - 吊灯主光 `pendLight`（可通过 `room.root.getObjectByName('pendant-reading-pool')` 获取）
   - 边桌台灯 `tableLight`（位于 `room.root.getObjectByName('side-reading-lamp')` 的子 `PointLight`）
   - 吊灯/落地灯发光精灵 `pendGlow`、`lampGlow`（目前作为未命名 `Sprite` 直接挂在 `room.root` 下）
   建议 Codex 在正式 `room.js` 中直接导出这四个引用，或在 `main.js` 绑定时参照 `tests/time-of-day/preview-lighting.mjs` 处理；同时注意将 `lampCone.material.uniforms.uOpacity.value` 随 `lamp` 缩放、将 `windowPane.uniforms.hearthGlow.value` 随 `fire` 缩放（并在 `room.update` 帧内避免覆盖或与之相乘），以免白天关灯后保留体积光锥或窗玻璃过亮火光反射。
2. `room.js` 中落地灯与边桌灯罩材质本身带自发光暖色，属于既有静态造型设定；白天关闭 `lampSpot` / `lampCone` / `lampGlow` / `tableLight` 后地面和书架光斑正常熄灭，无需改动模型贴图。
