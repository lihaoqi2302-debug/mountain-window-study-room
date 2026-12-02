# 山窗书屋六时段集成验收

2026 年 12 月 2 日。验收基线 `bf6cd22`，Gemini 交付 `78443f4`，合入提交 `30daf72`。候选构建 `a16b99f2a8072db1`，核心离线包 12,811,871 B，比上一候选增加 6,393 B。窗景扩展仍为 7,383,040 B。

在正式书屋的「窗外」面板选择「书屋时光」。新访客默认经典夜景，可切换跟随本地时间或固定清晨、上午、午后、黄昏、夜晚、深夜。跟随模式在边界后过渡 20 分钟，减弱动态模式直接采用当前时段。偏好存本机，阅读、查看实体藏书和共享房间沿用基础布光。

| 检查 | 结果 |
| --- | --- |
| 生产构建、TypeScript、发布审计 | 通过，审计 10/10。 |
| 时段和存储模块 | 单测 25/25。 |
| 正式场景桌面 1280 px、移动 390 px | 六个固定时段的绘制数据各异，固定夜晚与经典夜景的静态光照值一致。时光设置无横向溢出，回到经典夜景后恢复原值。 |
| 本地时间渐变 | 正式场景模拟 19:00、19:10、19:20，绘制曝光分别为 1.06、1.07、1.08。 |
| 阅读与离线偏好 | 从上午进入阅读时恢复原阅读光线，保留时段偏好。390 px 保存离线版后断网新开，固定上午恢复。 |
| 经典夜景回归 | 高画质转向采样未出现整屏闪白，双指缩放未误翻页，指针锁定退出及 WebGL 阅读恢复通过。 |

样片和读数由 `node tests/time-of-day/room-integration.mjs` 生成，位于 `test-results/room-time-lighting/`。由桌面 Chromium 运行，移动尺寸使用触控模拟。渐变按三个时间点取样。该候选仍待 Android、iOS 真机与公网验收。

```powershell
npm run build:public
node --test tests/time-of-day/time-of-day.test.mjs tests/time-of-day/preview-lighting.test.mjs
node tests/time-of-day/room-integration.mjs
npm run test:release
```

## 四季窗景

2026 年 12 月 2 日。本地构建 `43e63eb60957b474`。原有阿尔卑斯雪山和极光仍可选择，春与冬复用原有晨雾松林和冬日雪林。夏与秋采用两张新的 CC0 摄影全景，来源和校验值见 [素材记录](../../bookstore-source/assets/scenery/current-provenance.json)。

「窗外」面板可手动选季节，或开启「跟随本地季节」。自动模式以设备本地月份按北半球划分，3、6、9、12 月为季节起点。默认进入经典雪山。新全景按需读取，390 px 模拟使用 1536 px 贴图。核心离线包 12,828,914 B，可选窗景包 10,848,642 B。核心包单独使用时，未能获取所选窗景会显示内置雪山并保留偏好。

`node tests/time-of-day/seasonal-scenery.mjs` 验证了桌面首次进屋和打开面板均未请求新全景，快速切换时迟到的失败不会覆盖当前窗景，切换结束只保留一张运行时全景纹理。390 px 模拟覆盖断网回退、恢复连接、保存窗景扩展、断网重开以及模拟跨季月份变化。记录和样片位于 `test-results/seasonal-scenery/`。本轮验收使用桌面 Chromium，手机真机和公网未测。

## 书屋的本地痕迹

候选版 `60ca40d39162c693`。五本架上藏书在放回后各自留下 3 mm 的前移痕迹，最多 12 mm。读过《地球 Online》后，茶几上书本的丝带延展。累计完成 600 分钟专注后，窗台出现一盆小苗，后续仅枝叶生长。专注累计只保存在当前浏览器，早期版本仅保留了旧的当日记录，可从该记录接续。

`node --test tests/time-of-day/shelf-memory.test.mjs` 通过存储容错、复位、重载和上限验证。`node tests/time-of-day/room-memory.mjs` 在正式构建验证五本藏书仍可检查、放回时原父组与朝向恢复、书签随实际翻页和重载恢复，以及专注和休息结算分别跨过或停留在 600 分钟门槛。600 分钟和 3,000 分钟的盆栽位姿、花盆尺度一致，只有枝叶尺寸变化。原始结果见 `test-results/room-memory/report.json`。生产构建、桌面和 390 px 时光回归及 10 项发布审计通过。

## 首批节气陈设

本地候选 `c5f2d6b4fea1aa1c`。立春窗台出现一枝迎春，冬至茶几出现一碗汤圆。展示区间为 UTC+8 的节气当天及之后两天。「窗外」面板可关闭节气陈设，偏好存本机。2026–2035 年的立春和冬至共 20 条日期已逐一核对。其他年份沿用日常陈设。 [香港天文台历年历表](https://www.hko.gov.hk/en/gts/time/conversion1_text.htm)

`node --test tests/time-of-day/solar-terms.test.mjs` 验证日期边界。 `node tests/time-of-day/solar-term-room.mjs` 验证普通日无新模型分配、冬至出现及消退、减弱动态时关闭蒸汽、汤圆碗与桌上实体书的间距、迎春与专注绿植的间距，以及 390 px 断网新开和开关持久化。旧汤圆摆位未通过与实体书的包围盒检查，调整后通过。核心离线包比上一候选增加 3,203 B。部件由程序生成并复用书屋材质，测试使用桌面 Chromium 和 390 px 触控模拟。

[回归证据](../../test-results/solar-term-decor/report.json) · [立春截图](../../test-results/solar-term-decor/spring-branch.png) · [冬至截图](../../test-results/solar-term-decor/winter-bowl.png)

立秋批次 `3b672b624413ff3f` 在茶几手记的右页加一片银杏叶。模型使用手记的同一个位置和朝向，沿用三日展示区间与节气陈设开关。已逐年核对 2026–2035 年立秋日期。日期单测 4/4，正式构建下立秋出现及消退、叶片边界和原有立春冬至回归通过，其中立春侧覆盖 390 px 断网重开。10 项发布审计通过。核心离线包增加 1,294 B。 [立秋截图](../../test-results/solar-term-decor/autumn-bookmark.png)
