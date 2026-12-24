<div align="center">

<img src="./resources/icon.png" width="128" alt="Seedown 图标" />

# Seedown

基于 [MyGo](https://github.com/egoist/mygo) 与 Web 前端构建的极简桌面 Markdown 编辑器。

[English](README.md) | 简体中文

[![Go](https://img.shields.io/badge/Go-1.27.3-00ADD8?logo=go&logoColor=white)](https://go.dev/)
[![MyGo](https://img.shields.io/badge/MyGo-1.0.0--beta.15-4b7bec)](https://github.com/egoist/mygo)
[![平台](https://img.shields.io/badge/platform-Windows%20%7C%20Linux%20%7C%20macOS-2ea44f)](#构建与运行)
[![许可证](https://img.shields.io/badge/license-GPL--3.0-blue.svg)](LICENSE)

</div>

Seedown 是面向 Windows、Linux 和 macOS 的轻量级 Markdown 编辑器。它将 CodeMirror 6 编辑器和 Go 渲染的实时预览结合在一起，预览相关特性按需加载，保持编辑轻快。

## 功能

- 多标签编辑：每个标签保留各自的光标、撤销历史和滚动位置；有未保存更改的标签显示圆点，关闭前会询问。
- 系统集成：可从文件管理器的“打开方式”、命令行或再次启动时在已有窗口中打开文件；从文件管理器拖入 Markdown 文件时，每个文件在新标签页中打开。
- 编辑器：CodeMirror 6，支持行号、自动换行、Markdown 语法高亮和撤销/重做。
- 实时预览：CommonMark 渲染，支持表格、任务列表、脚注、KaTeX 数学公式（`$…$` 行内，`$$…$$` 块级）和常见语言的 chroma 代码着色。raw HTML 与危险 URL 直接省略。编辑与预览互相切换时保持对应的阅读位置。
- 预览交互：网页链接在系统浏览器中打开，脚注引用在预览内跳转，鼠标悬停时显示链接网址或脚注内容。点击图片打开自适应窗口的灯箱，支持滚轮、按钮和键盘缩放，以及拖动和方向键平移；按 Esc 或点击空白区域关闭。
- 编辑导航：Ctrl+点击（macOS 为 Cmd+点击）Markdown 中的链接、图片或脚注，会跟随其在预览中对应的目标。
- 公式预览：光标位于行内或行间公式内时，悬浮显示 KaTeX 渲染结果，并随公式编辑实时更新。
- 大纲侧边栏：列出文档标题，点击即可跳转，并指示当前所在位置；可从标题栏或快捷键切换。
- 本地图片：文档中的相对和绝对图片路径以文档所在目录为基准解析，通过应用提供的 `seedown-img://` 协议加载，在编辑和预览模式中使用同一解析结果。
- 首页与文件对话框：应用启动后显示 Seedown 首页和“打开文件”按钮；顶部栏也有打开按钮，两者均调用系统文件选择器。
- 状态栏：显示视图模式、文件路径、换行风格、编码、字符与字数统计（CJK 字符按字符计数，ASCII 文本按词计数）。
- 编码与换行：可打开和保存 UTF-8、UTF-8 BOM、UTF-16 LE/BE、GBK、GB18030 文件，支持 CRLF、LF、CR 换行，逐文件生效。
- 查找与替换：支持大小写、扩展和正则匹配，单个或全部替换，带匹配计数。扩展模式支持 `\t`、`\n` 等转义符，并与正则模式互斥。
- 设置：主题（跟随系统、亮色或暗色）、编辑器字体和预览字体（可从系统已安装字体中选择，也可直接输入）、文本字号、界面字号、图片最大宽度、默认打开模式和新文件的默认换行风格，即时应用并持久化。预览中的代码沿用编辑器字体，数学公式沿用 KaTeX 字体。

## 键盘快捷键

| 按键 | 操作 |
| ---- | ---- |
| Ctrl+O | 打开文件 |
| Ctrl+N | 新建未命名标签 |
| Ctrl+S | 保存 |
| Ctrl+Shift+S | 另存为 |
| Ctrl+W | 关闭标签 |
| Ctrl+Tab | 下一个标签（循环） |
| Ctrl+Shift+Tab | 上一个标签（循环） |
| Ctrl+E | 切换编辑 / 预览 |
| Ctrl+Shift+T | 切换大纲侧边栏 |
| Ctrl+F | 查找（编辑模式） |
| Ctrl+H | 查找与替换（编辑模式） |
| Ctrl+, | 设置 |
| Ctrl+点击 | 在编辑器中跟随链接、图片或脚注目标 |

在 macOS 上，快捷键用 Cmd 代替 Ctrl。

## 构建与运行

依赖：Go、pnpm，以及 Linux 上 MyGo 所需的 GTK4 / WebKitGTK 库。

### 本地运行

```sh
pnpm install       # 安装前端依赖
go tool mygo dev   # 用 Vite 开发服务器运行应用，支持热重载
```

### 构建

一条命令即可在任意机器上构建全部桌面平台，产物输出到 `build/`（Linux 额外附带 tar.gz 压缩包、deb、rpm 和 PKGBUILD）：

```sh
go tool mygo build -platform windows/amd64,linux/amd64,darwin/amd64,darwin/arm64
```

不带 `-platform` 时只构建当前平台。

### 开发检查

```sh
go tool mygo generate  # 修改绑定的 Go 服务后，重新生成类型化的前端绑定
pnpm run typecheck     # TypeScript 类型检查
pnpm test              # 前端单元测试
go test ./...          # Go 测试
```

## 许可证

Seedown 使用 [GNU General Public License v3.0](LICENSE) 许可证。
