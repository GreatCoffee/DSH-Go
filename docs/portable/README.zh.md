# DSH-Go 便携版

[English](README.md) | 中文

DSH-Go 是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（MIT）的 Windows 便携构建：所有运行期文件都保存在可执行程序旁边的 `portable\` 目录里，整个目录可以搬到任意路径（包括网络驱动器），双击可执行程序即可恢复上次关闭时的状态。

本项目不是 DeepSeek 官方发行版，也未获得官方背书。维护者不具备代码能力，除上游原项目之外的全部改动由 AI 模型 DeepSeek V4.1 Flash 生成、未经任何有资质的工程师审核；请先看 diff、备份 `portable\`，风险自担。

## 目录结构

```
DSH-Go\
├─ DeepSeek Harness.exe
├─ resources\
└─ portable\
   ├─ README.txt
   ├─ dsh-home\
   ├─ user-data\
   ├─ workspace\
   ├─ cache\
   ├─ config\
   ├─ state\
   ├─ logs\
   ├─ temp\
   └─ state.json
```

| 条目 | 内容 |
| --- | --- |
| `DeepSeek Harness.exe` | 启动入口，内置便携引导。 |
| `resources\` | Electron、`app.asar` 与自带的 Node/pnpm 运行时，约 903 MB。 |
| `portable\` | 唯一的数据根：搬走整个目录就把一切搬走了。实际约 13 GB。 |
| `portable\README.txt` | 给直接看这个目录的人准备的说明。 |
| `dsh-home\` | `$DSH_HOME`：`sessions\`、`storages\`、`profiles\`（含插件）、`attachments\`、`.credentials.yaml`。 |
| `user-data\` | Electron profile：Local Storage、`desktop\settings.json`，以及 `logs\` 里的崩溃报告。 |
| `workspace\` | 工作区父目录，每个工作区是它自己的子目录，可以并排放多个。 |
| `cache\` | pnpm store（3.3 GB）与 npm 缓存，兼作 `XDG_CACHE_HOME`。 |
| `config\` | `XDG_CONFIG_HOME`：遵守 XDG 规范的工具与插件的配置。 |
| `state\` | `XDG_STATE_HOME`：同一批工具的日志与运行状态。 |
| `logs\` | 宿主控制台日志 `host-<日期>.log`，保留最近 7 个。 |
| `temp\` | Electron 临时目录。 |
| `state.json` | 上次启动所在的目录，用于识别「搬家」。 |

程序文件与数据完全分离：升级时只替换程序文件，`portable\` 原样保留。

`logs\` 是排查问题的第一现场：便携版没有可回滚的终端，删除被拒绝、缓存清理失败、搬家改写失败这类警告只会写进这里，按天分文件，启动时清理 7 天以前的记录。

插件不必为便携版改写：启动时把 `XDG_CONFIG_HOME`、`XDG_CACHE_HOME`、`XDG_STATE_HOME` 指向 `config\`、`cache\`、`state\`，按 XDG 规范定位文件的插件与工具（billion-context 即是一例）会把配置、缓存和日志留在 `portable\` 内，搬走后一起跟着走。

## 搬家时发生什么

启动时比较 `state.json` 里的 `lastRoot` 与当前可执行程序目录。

| 差异 | 处理 |
|---|---|
| 目录没变 | 什么都不做 |
| 目录变了 | 重写所有保存过的绝对路径：`storages\workspace.json`、会话日志（zstd 逐帧解压 → 替换 → 重压，校验和重新计算）、`profiles` 下的 YAML/JSON，并把会话的 project 目录改成新路径派生出的名字 |
| 派生缓存 | 删除 `storages\session_projcache`，首次检索时自动重建 |

重写数量与失败原因会打印到控制台日志；单个文件失败不会阻断启动。

## 网络驱动器

实测结论：网络共享可以承载 `portable\` 里的数据，但**能否直接双击运行取决于共享是否授予执行权限**。如果共享把登录账号映射成只有读写的身份，Windows 会以 `Access is denied` 拒绝启动可执行文件（用系统自带的 `where.exe` 拷过去同样跑不起来，`icacls` 会显示该身份只有 `(R,W)` 而没有 `(X)`）。这种情况下把整个目录放在共享上只适合作备份与搬运，运行仍需本机磁盘。

数据面本身在 SMB 上是可用的：本项目的会话日志（带校验和的 zstd 帧追加）与会话检索库（SQLite WAL）都在共享上实测通过。

运行在共享上时还有一个行为差异：Windows 的写限制沙箱需要在工作区根目录写访问控制项（ACL），ACL 无法在共享目录上写入，因此当可执行程序位于 UNC 路径或映射网络驱动器时，DSH-Go 以 `danger-full-access` 启动。想强制恢复沙箱，设置 `DSH_PERMISSION_MODE=workspace-write`；在本机磁盘上运行时不改默认值，仍是 `workspace-write`。

共享上还请注意两点：同时只允许一台机器打开同一份 `portable\`（并发写会破坏会话日志）；首次启动要读取 7000 多个文件，冷启动会明显慢于本机磁盘。

## 删除会话（DSH-Go 自带）

DSH-Go 在会话行的 `⋯` 菜单里多了一行**删除会话**，位于**归档会话**下方。它做的是彻底删除：确认后移除该会话的会话日志目录，并从工作区行、归档集合、置顶集合里一并去掉，和归档（只改归组、保留日志）不同。点选后一定会先弹确认框，写清会话标题与「无法恢复」；会话还在跑时宿主会先停掉它的任务再删，不会因此拒绝；确实删不掉时会说明原因（会话已不存在，或后端报出无法清除的占用）。

这一行由安装包内置的 bundle `@deepseek-ai/dsh-go-session-delete` 提供，`web` 档案模板默认启用。它在插件管理器里作为「随安装包提供」的可选 bundle 列出，可以在主列表直接关掉再打开；关掉之后菜单行消失，已保存的会话不受影响。随程序分发的 bundle 不支持「卸载」（DSH 对所有内置 bundle 都是这个规则——真正的卸载要改程序文件），要停用就关掉它。它没有键盘快捷键。

同一个 bundle 也把悬停时出现在会话行上的**归档**按钮收了起来，归档视图里则是**恢复**按钮：归档与恢复仍在该行的菜单和 `⋯` 菜单里，行旁不再有按钮。关掉该 bundle 按钮就会回来，已保存的会话不受影响。

宿主能力（`workspace.deleteSession` 与 `SessionPersistence.delete`）属于核心，因此这个 bundle 只提供界面，删不删得掉由宿主判定。删除前宿主会先发 `workspace/session-close` 释放该会话仍活着的进程内持有者（Agent 注册表关闭它的日志写句柄），所以刚聊过、还开着的会话也能直接删掉，不需要重启；释放失败时由持久化后端报出它无法清除的占用。删除完成后后端发出 `session/deleted`，投影缓存据此丢弃该会话的检查点记录，不会在之后复用同一 id 时读到旧数据。

## 维护（清理残留）

设置页里多了一个**维护**分区，由内置 bundle `@deepseek-ai/dsh-go-maintenance` 提供。点**扫描**会列出三类残留：没有工作区引用的投影缓存检查点、没有工作区引用的日志目录、没有日志引用的图片附件；可以逐类清理，也可以一次全部清理，清理完会自动重新扫描。

“存活”按工作区判定：所有工作区的会话、归档集合、置顶集合。日志还在磁盘上、但已不属于任何工作区的会话算残留——这正是早期版本删除会话后留下的那种目录，界面上看不见也删不掉。如果一个工作区都不引用任何会话，扫描会报空，而不是把整个安装当成残留。清理会话目录前还会确认该会话没有任务在跑。

它只在点击时工作，不会在启动时扫描——装得越久，启动扫描就越慢。判不准的一律不动：某个会话日志读不出来时，本次不会清理任何附件；持久化后端不落目录时，也不报告孤立目录。每次清理都会往 `logs\` 里的宿主日志写一行审计记录。成本台账保留已删会话的计费历史，不在此列。

## 等待纪律（内置 DSH-Go）

每个会话都带着一条硬性规则，由内置 bundle `@deepseek-ai/dsh-go-wait-policy` 提供：任何单次等待、超时或阻塞调用不超过 **180 秒**；长任务运行期间至少每 **30 秒**检查一次进度；需要更久的工作拆成每批不超过 180 秒的连续批次，批与批之间检查进度；长命令放到后台执行、用 `job_output` 收集，而不是一次阻塞调用。

两条机制让规则真正生效。一个系统提示段排在 persona 前缀之后、其他所有指令之前，把规则讲给模型；一个 `tools/pre-execute` 闸门检查每次调用的 `timeoutMs` 或 `timeout_ms`：请求的预算更长时，调用在执行前被拒绝，拒绝原因会告诉模型分批或改后台。上限只有一个数字 `limitMs`（默认 `180000`），文字与闸门因此不会各说各话；`enforce: false` 保留文字、去掉闸门。

与安装里的其他 bundle 一样，可在插件管理器中关闭，重新打开不需要重启。

## 凭据

`portable\dsh-home\.credentials.yaml` 是明文，随目录一起移动，所以换机器后不需要重新登录。分享、上传或提交前请删除它。

## 关闭「引用文本」按钮

在会话里选中文字会浮出**引用文本**按钮，点它把选中的文字作为引用插进输入框。这个按钮由 DSH 自带的 `@deepseek-ai/dsh-message-quotes` 插件提供，插件无条件注册它，没有单独的设置项——但插件管理器可以原生关掉：打开插件列表，展开 `@deepseek-ai/dsh-web-app` 这个 bundle，把它下面 `message-quotes` 那一行的开关关掉即可。DSH 会把 `disabled: true` 写进该档案的 `cordis.patch.yml` 并热重载，所以这个选择在重启和升级后都还在（升级不动 `portable\\`）。

这个开关是插件级的：关掉之后，按钮、引用插入、以及已有引用消息的引用样式会一起消失，那些旧引用会退回成普通的 Markdown 引用。要恢复就把那一行重新打开。

## 关闭了官方自动更新

便携版无法被安装器覆盖（那会把目录搬进 Program Files），因此禁用了官方的强制更新检查；拆包后的自动更新配置本来也不包含在无签名目录构建里。

界面里属于官方发行版的入口在便携版中隐藏：标题栏「应用 → 检查更新…」、侧栏账号菜单的「意见反馈」、设置 → 通用 里的「更新渠道」。同一页底部的版本号显示为「原版版本号（DSH-Go 源码提交）」，例如 `0.2.3-alpha.2（DSH-Go 81cdd50973）`，取自程序目录里 `BUILD-INFO.txt` 的 `commit`。

升级方式是替换程序文件、保留 `portable\`。源码级的更新（跟进官方仓库）见 [SYNC.zh.md](SYNC.zh.md)，构建方法见 [BUILD.zh.md](BUILD.zh.md)。

## 本镜像的 GitHub Actions

本仓库在仓库级关闭了 GitHub Actions（设置 → Actions → General → Disable actions），所以不会有任何 workflow 启动，用量曲线保持平直。这是有意为之：镜像带着上游的 35 个 workflow 文件，而一个刚建好的仓库只要收到第一次 push，它们就会全部启动。

2026-11-05 那次建库 push，加上继承来的 `dependabot.yml` 一次开出的 24 个依赖升级 PR，在 87 分钟里产生了 229 次 workflow 运行。账单面板上的 `$13.73` 是这些分钟的标价，`Billed` 始终是 `$0.00`，因为这笔用量被全额抵扣了。Dependabot 的版本更新已在 `89eb9e5021` 移除，之后 Actions 开关也被关掉。

这些 workflow 文件即使从不运行也保留在原处：`scripts/*.spec.ts` 会读取它们，文档也链接它们，删掉会让 `pnpm test` 和链接检查失败。请保持 Actions 关闭。将来若确实需要某个 workflow，先把 `.github/workflows` 裁到只剩那一个文件——发布、打包和真实 API 这几条最贵，而治理类（`issue-lifecycle`、三个 `Policy`、`weighted-approval`）只服务于上游仓库——再重新启用。

## 更新自己

程序目录里有 `Update-DSH-Go.ps1`，双击 `Update-DSH-Go.cmd` 或用 PowerShell 运行。四行分别对应：下载最新发布版并替换程序文件、只检查有无新版本、先结束正在运行的实例再更新、结束时不停留按键（供自动化）：

```powershell
pwsh .\Update-DSH-Go.ps1          # download the newest release and replace the program files
pwsh .\Update-DSH-Go.ps1 -Check   # only report whether a newer release exists
pwsh .\Update-DSH-Go.ps1 -Force   # stop a running instance first, then update
pwsh .\Update-DSH-Go.ps1 -NoPause # do not wait for a key at the end (for automation)
```

它跟随 `releases/latest` 重定向取得最新的 `go-<commit>` 标签，而不是调用 GitHub REST API——匿名调用会被限流，这一点不要改回去。拿到标签后与 `BUILD-INFO.txt` 的 `commit` 行比对，下载 `DSH-Go-<commit>-win-x64-portable.zip`，**校验 SHA-256**，通过后才覆盖程序文件；`portable\` 始终不动。更新需要联网，仓库公开后无需令牌。每次运行都会在程序目录留下 `update-last.log`。

它在有实例占用程序文件时拒绝更新。该检查按安装目录过滤进程列表，因此连崩溃后遗留的 Chromium helper 也会被算进去——如果你明明关掉了应用它还说在运行，找一个父进程已死的 `DeepSeek Harness.exe` 子进程杀掉，或者加 `-Force`。

绝不要在应用运行时手工替换程序文件：`robocopy` 会在被占用的 `resources\app.asar` 上中途停下，结果只有完整重装才能修复的渲染进程崩溃。

若新版本启动异常，把旧版本目录整体替换回来即可，数据始终在 `portable\` 里不受影响。
