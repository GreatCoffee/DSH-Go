---
description: "DSH-Go 会话行操作：会话菜单「归档会话」下方的一行删除入口及其确认对话框，并隐藏行悬停的归档/恢复按钮。"
kind: "package-reference"
---

# @deepseek-ai/dsh-go-session-delete

[English](README.md) | 中文

**DSH-Go 项目专属插件。** 本包仅适用于 DSH-Go 便携版 DeepSeek Harness；它是 DSH-Go 项目的一部分，与 DSH-Go 同时开发，不属于上游 DeepSeek Harness 发行版。便携版是能整体搬走的绿色副本，用户需要把会话连同附件彻底删除，而不只是归档；本包在核心之外提供这一能力，而不是改在核心之内。

## 概述

`dsh-go-session-delete` 是 DSH-Go 增加的插件，让人可以彻底删除会话，而不只是归档。打开会话行的 `⋯` 菜单，会在**归档会话**下方看到**删除会话**；点选后先弹确认，确认后才删除该会话的持久日志与所有归组痕迹。这一行只是界面：真正的删除经由 Workspace 导航接缝（`ctx.uiWorkspace.deleteSession`）完成——与归档一样，它会在删除当前视图后清空该视图。同一个 bundle 还把悬停时出现在会话行旁的**归档**按钮（归档视图里是**恢复**）收了起来：这两个动作仍可在行菜单与 `⋯` 菜单里找到，指针旁不再出现破坏性按钮。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [开发说明](#dev-note)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## 使用本包

按普通 bundle 发布：DSH-Go 安装包内置本包，`web` 档案模板默认启用，因此新建档案无需设置即可看到该菜单项。已存在的档案可以在插件管理器里打开；关掉后这一行消失，已保存的会话不受影响。两个行为同属这一个 bundle，因此关掉它也会让悬停的归档按钮回来。

入口位于菜单页脚分组，与其他破坏性操作同组，排序比归档低一档，并使用垃圾桶图标。它没有键盘快捷键：删除是深思熟虑的动作，在归组行上误触一个快捷键并不值得。确认对话框会写出会话标题，说明聊天记录无法恢复；被拒绝时对话框保持打开并给出宿主的原因——会话仍在运行、或宿主已不认识该会话，都会以读者的语言说明，而不是抛出原始错误码。

### 删除意味着什么

确认删除后会移除档案会话存储下该会话自己的目录，从每个 Workspace 行中移除该 id，并把它从归档集合与置顶集合中移除。归档则相反：保留日志，只改变归组方式。Workspace 目录本身不受影响，因此删掉一个 Workspace 的最后一个会话后，该 Workspace 仍然存在，只是为空。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部——点击展开</summary>

宿主能力是共享的，不属于本包：`SessionPersistence.delete` 删除一个已存储会话（写入句柄占用时拒绝），`WorkspaceRegistry.deleteSession` 先排队持久删除、再修改任何归组状态，Workspace Controller 把两者放在 `workspace.deleteSession` 之后，并以 `session/not-found` 与 `workspace/session-active` 表示失败。本包只提供浏览器侧：一行 order 650、`danger: true`、`afterContent: true` 的 `ctx.contextMenus.register`（因此留在页脚、位于归档下方），以及一个承载确认对话框与其待确认请求的 `shell.overlay` 条目。两者都随插件 fiber 释放，所以禁用 bundle 后不会留下菜单行或对话框。同一 fiber 上还挂着一处更小的注册：一次 `ctx.slots.inject` 进入 `sidebar.workspaces.session.row.action`，以内置 `archive` id、`priority: -1` 放一个空组件。list slot 对每个 id 只渲染优先级最低者，因此内置的悬停按钮丢掉这一格，而它自己的注册仍留在账本里；slot 由 Workspace 框架拥有，行菜单与 `⋯` 菜单的归档入口不受影响。

</details>

-----

<a id="dev-note"></a>
## 开发说明

确认对话框按请求、以会话为键保存进行中与错误状态，因此失败的请求仍可继续使用对话框，取消的请求则丢弃状态。测试把浏览器侧挂在真实的菜单注册表与语言运行时上，overlay 与 Remote 使用桩，足以证明排序、分组、没有快捷键、先确认后删除的约定，以及本地化的拒绝提示。另有一份测试把行按钮列表挂在真实的 slot 注册表上，证明空组件以 `-1` 赢得该格，并在插件卸载时把这一格交还给内置动作。

-----

<a id="model-experience"></a>
## 模型体验

无。浏览器侧只贡献会话菜单行并隐藏一个悬停按钮；宿主侧的删除会让该对话记录从此后本应包含它的上下文中消失，但本包不注册工具、提示词小节或 schema。

#### KV Cache 影响

无；本包既不组装也不发送提供方请求。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- 宿主在删除后发布 Workspace 帧时该行消失；调用成功时客户端模型也会在本地剪除，因此无论哪种情况，重连前该行都已不在。
- 仅当子代理或定时任务仍在运行时，删除其引用的会话才会被拒绝；之后的引用会表现为「会话不存在」，与归档后被清理的会话完全一致。
- 批量删除（一个 Workspace 的全部会话，或全部已归档会话）不属于本包范围。
- 归档视图的行同样不再显示悬停的**恢复**按钮，恢复仍留在行菜单与 `⋯` 菜单里。这一遮蔽不是独立开关：它随本 bundle 一起发布、一起关闭。
