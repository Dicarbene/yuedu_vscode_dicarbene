# yuedu VS Code 插件

这是一个参考 `D:\github\yuedu_ds` 功能实现的 VS Code 扩展，用于连接 Legado「阅读」App 的局域网 Web 服务，并把小说正文低调显示在 VS Code 状态栏中。

## 功能

- 连接 Legado HTTP API，例如 `http://192.168.1.23:1234/`。
- 读取 Legado 书架并选择当前书籍。
- 获取章节目录和正文。
- 在 VS Code 状态栏按短片段显示正文。
- 支持上一页、下一页、上一章、下一章。
- 支持自动翻页。
- 支持暂停伪装、恢复显示、隐藏状态栏。
- 可将章节与片段位置写回 Legado 阅读进度。

## 使用前准备

1. 手机和电脑连接同一个局域网。
2. 打开 Legado 阅读 App 的 Web 服务。
3. 记下 Web 服务地址，例如 `http://192.168.1.23:1234/`。

## 开发运行

```bash
npm install
npm run compile
```

然后在 VS Code 中按 `F5` 启动 Extension Development Host。

## 命令

- `yuedu: 老板键`
- `yuedu: 连接 Legado`
- `yuedu: 选择书架书籍`
- `yuedu: 下一页`
- `yuedu: 上一页`
- `yuedu: 下一章`
- `yuedu: 上一章`
- `yuedu: 切换自动翻页`
- `yuedu: 暂停并伪装`
- `yuedu: 恢复显示`
- `yuedu: 隐藏状态栏`
- `yuedu: 显示当前阅读`
- `yuedu: 跳转`
- `yuedu: 设置跳转页`

## 快捷键

- `Ctrl+M`: 老板键，随机显示不同语言的 Hello World，随时可用。
- `Ctrl+Alt+,`: 上一页，仅在文本编辑器聚焦时可用。
- `Ctrl+Alt+.`: 下一页，仅在文本编辑器聚焦时可用。
- `Ctrl+Alt+;`: 跳转到 `yuedu.jumpPage` 设置的页码，仅在文本编辑器聚焦且已设置跳转页时可用。

## 配置

- `yuedu.httpBase`: Legado Web 服务地址。
- `yuedu.snippetLength`: 状态栏显示字数。
- `yuedu.autoTurnSeconds`: 自动翻页间隔。
- `yuedu.stealthLabel`: 暂停或伪装时显示的状态栏文本。
- `yuedu.statusAlignment`: 状态栏位置。
- `yuedu.statusPriority`: 状态栏优先级。
- `yuedu.saveProgress`: 是否写回阅读进度。
- `yuedu.jumpPage`: `Ctrl+Alt+;` 跳转到的页码，设置为 `0` 时关闭跳转快捷键。

## 说明

状态栏空间有限，本插件会清理 HTML、压缩空白并分段显示正文。图片章节不会在状态栏中显示图片，只会略过 HTML 标签内容。
