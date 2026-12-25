# Slide Studio SDK · 意映工坊开发者工具包

让任何开发者、AI 智能体、科研工具和创意软件都能生成可编辑的演示稿。SDK 使用 Apache-2.0，原生 App 保持闭源。

[English](README.md) · [格式规范](docs/FORMAT.md) · [作者致谢](ACKNOWLEDGEMENTS.md) · [产品官网](https://www.mecury.co.uk/slide-studio/)

## 运行

需要 Node.js 20 或更新版本，无需安装第三方依赖。

```sh
npm test
node bin/slide-studio-sdk.mjs demo sample.json
node bin/slide-studio-sdk.mjs validate sample.json
node bin/slide-studio-sdk.mjs pack sample.json sample.sld
node bin/slide-studio-sdk.mjs html sample.json preview.html
```

本版本支持可编辑文本、单段统一文本样式、幻灯片背景、讲稿、入场转场元数据、JSON 校验、HTML 静态播放预览和可互操作的未加密 SLD 交换文件。已通过本地 Slide Studio 开发版 CLI 读取、原生保存、重读的内容一致性验证；尚未验证 App Store 版本或 GUI 导入。浏览器预览不是原生动效引擎。

暂不支持图片、图表、复杂动效、任意脚本和商业素材导入，也不支持读取原生 App 的加密文稿。SDK 的公开协议与私有 App 内部实现完全分离。欢迎社区贡献后续功能、模板规范及兼容性测试，贡献素材时应提供原始来源、作者及适用许可。

感谢所有开源软件和创意资源的作者。参阅 [ACKNOWLEDGEMENTS.md](ACKNOWLEDGEMENTS.md) 与 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
