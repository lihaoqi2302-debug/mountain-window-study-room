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
