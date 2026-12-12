# 四场景候选使用说明

本候选从可维护的 99ddca5 和已验的原版 PDF 改动开始。原 47333 运行包提供露台和雪窗的模型归档。归档模块保持原始字节，构建校验 SHA-256。场景进出、门槛碰撞、行走、局部阅读和灯光接入均在源码中维护。

- 模型文件 bookstore-source/archive/solitary-terrace-1e02c74c666b.mjs。
- SHA-256 1e02c74c666b35a3a8b24e5fcc2cf4861da9bbaa4e4197c6ab3b8431ca22faf9。
- 该资产见 47333 随包的 licenses/archived-snow-geometry.md。原始雪窗可编辑建模源及版本 8fa60699 仍待恢复。
- `npm run prerelease` 默认生成带四场景的 `dist-public`，并附带已发布的原版 PDF。
- 复验可运行 node --test tests/scene/terrace-layout.test.mjs、node tests/scene/native-pdf.mjs dist-public、node tests/scene/four-scene.mjs，以及 node tests/scene/four-scene.mjs --mobile。
