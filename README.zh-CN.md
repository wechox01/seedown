[English](README.md) | 简体中文

# Seedown

一个极简的桌面 Markdown 编辑器,基于 [MyGo](https://github.com/egoist/mygo)
与 Web 前端构建,支持 Windows、Linux 和 macOS。

## 功能

- 多标签编辑:同时打开多个文件,每个标签各自保留光标、撤销历史和滚动
  位置;有未保存更改的标签会显示圆点,关闭前会询问。
- 支持从文件管理器的“打开方式”、命令行以及再次启动时在已有窗口中打开
  文件。
- CodeMirror 6 编辑器:行号、自动换行、Markdown 语法高亮和撤销/重做。
- 实时预览:CommonMark 渲染,支持表格、任务列表、脚注、KaTeX 数学公式
  (`$…$` 行内,`$$…$$` 块级)、常见语言的 highlight.js 代码着色,以及
  DOMPurify 消毒。预览相关组件在首次预览时才加载,编辑时保持轻量。
- 大纲侧边栏:列出文档的标题,点击跳转,并有指示当前位置的条目;可从
  标题栏或快捷键切换。
- 本地图片:文档中的相对和绝对图片路径以文档所在目录为基准解析,通过
  应用提供的 `seedown-img://` 协议加载。
- 状态栏:视图模式、文件路径、换行风格、编码、字符与字数统计(CJK 字符
  按字符计数,ASCII 文本按词计数)。
- 编码与换行:可打开和保存 UTF-8、UTF-8 BOM、GBK/GB18030 文件,支持
  CRLF、LF、CR 换行,逐文件生效。
- 查找与替换:支持大小写、全词和正则匹配,单个或全部替换,带匹配计数。
- 设置:编辑器字体和预览字体(均可从系统已安装字体中选择,也可直接
  输入)、编辑器字号、路径分隔符显示格式、新文件的默认换行风格和大纲
  的可见性,即时应用并持久化。预览中的代码沿用编辑器字体,数学公式
  沿用 KaTeX 字体。

## 键盘快捷键

| 按键 | 操作 |
| ---- | ---- |
| Ctrl+O | 打开文件 |
| Ctrl+N | 新建未命名标签 |
| Ctrl+S | 保存 |
| Ctrl+Shift+S | 另存为 |
| Ctrl+W | 关闭标签 |
| Ctrl+E | 切换编辑 / 预览 |
| Ctrl+Shift+T | 切换大纲侧边栏 |
| Ctrl+F | 查找 |
| Ctrl+H | 查找与替换 |
| Ctrl+, | 设置 |

在 macOS 上,快捷键用 Cmd 代替 Ctrl。

## 构建与运行

依赖:Go、pnpm,以及 Linux 上 MyGo 所需的 GTK4 / WebKitGTK 库。

```sh
pnpm install       # 前端依赖
go tool mygo dev   # 用 Vite 开发服务器运行应用,支持热重载
```

一条命令即可在任意机器上构建全部桌面平台,产物输出到 `build/`
(Linux 额外附带 tar.gz 压缩包、deb、rpm 和 PKGBUILD):

```sh
go tool mygo build -platform windows/amd64,linux/amd64,darwin/amd64,darwin/arm64
```

不带 `-platform` 时只构建当前平台。

开发检查:

```sh
go tool mygo generate  # 修改绑定的 Go 服务后,重新生成类型化的前端绑定
pnpm run typecheck     # TypeScript 类型检查
go test ./...          # Go 测试
```

## 结构

```
main.go               应用入口:绑定服务、协议、文件打开、关闭守卫
e2e.go                e2e 构建:嵌入 dist 与自动化插件
internal/document/    大纲标题与文本统计
internal/fileio/      文件对话框、编码、换行、安全保存、待打开文件
internal/settings/    持久化的用户偏好
internal/fonts/       系统已安装字体族,供字体选择使用
internal/images/      seedown-img:// 协议,为预览提供本地图片
internal/appstate/    未保存标签状态,供关闭守卫使用
docs/architecture.md  两端如何协作
index.html            页面外壳
src/                  Web 前端(TypeScript + CSS)
  main.ts             接线、快捷键与退出确认
  state.ts            标签、活动标签与视图模式
  editor.ts           CodeMirror 6 配置,单个视图服务所有标签
  tabs.ts             通过后端的打开 / 保存 / 关闭流程
  preview.ts          markdown-it + KaTeX + DOMPurify 渲染管线
  highlight.ts        highlight.js 语言与配色主题
  toc.ts              大纲侧边栏
  statusbar.ts        状态栏
  analysis.ts         大纲与状态栏共享的 Go 文档分析缓存
  search.ts           查找与替换面板
  settings.ts         设置的加载 / 应用 / 持久化
  settings-ui.ts      设置对话框
  images.ts           本地图片源地址改写为图片协议 URL
  ui.ts               标签栏、模式切换、面板、惰性预览
  modal.ts            未保存更改与错误对话框
  welcome.ts          新标签页的引导文案
  style.css           亮色与暗色主题
  mygo.ts             生成的类型化 IPC 绑定(mygo generate)
mygo.config.ts        MyGo 应用标识、文件关联与构建钩子
vite.config.ts        Vite 开发服务器与构建选项
```
