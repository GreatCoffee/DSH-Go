---
description: "DSH-Go 等待纪律：一个系统提示段，规定每次等待不超过三分钟、每三十秒检查一次进度，以及一个在调用前拒绝超限等待的派发闸门。"
kind: "package-bundle"
---

# @deepseek-ai/dsh-go-wait-policy

[English](README.md) | 中文

<p align="center"><b>DSH-Go 等待纪律：单次等待不超过三分钟，每三十秒检查一次进度。</b></p>

**DSH-Go 项目插件。** 本包只适用于 DeepSeek Harness 的 DSH-Go 便携构建；它是 DSH-Go 项目的一部分，随 DSH-Go 一起开发，不属于上游 DeepSeek Harness 发行版。便携构建所配的模型在短上下文中会丢掉长段文字规则，所以等待预算放在能被强制执行的地方——核心之外的提示段与派发闸门，而不是核心内部。

## 概述

本行贡献一个 `deployment:wait-policy` 系统提示段，紧跟在 persona 前缀之后，写明硬性规则：单次等待不超过 180 秒；至少每 30 秒检查一次进度；更久的工作拆成每批 180 秒；用 `job_output` 后台执行。一个 `tools/pre-execute` 闸门在调用执行前拒绝 `timeoutMs` 或 `timeout_ms` 超过上限的请求。同一个 `limitMs` 同时供文字与闸门使用；`enforce: false` 保留文字、去掉闸门。

## 目录

- [使用本包](#use-this-package)
- [模型体验](#model-experience)
- [开发备注](#dev-note)
- [已知限制与待办](#known-limitations-and-deferred-work)

<a id="use-this-package"></a>
## 使用本包

本 bundle 内置在 DSH-Go 便携安装中。与安装里的其他 bundle 一样，可在插件管理器中关闭；重新打开不需要重启 Host。

在 profile patch 中覆盖上限或闸门：

```yaml
- id: go-wait-policy
  config:
    limitMs: 120000
    enforce: true
```

<a id="dev-note"></a>
## 开发备注

这条规则放在两处，因为提示段本身不是强制手段：提示段说明预算，`tools/pre-execute` 闸门在调用真正执行前拒绝超限的调用，因此跳过说明的模型也同样无法发起该等待。两者读同一个 `limitMs`，提示文字由它生成，所以配置调低上限时，文字与闸门一起改变。

<a id="model-experience"></a>
## 模型体验

### 等待纪律段与派发闸门

#### 模型看到什么

persona 前缀之后跟一个静态段；被拒绝的调用用一条纠正性错误取代工具结果。

##### 等待纪律段

```markdown
Wait discipline (hard rule):
- No single wait, timeout, or blocking call may exceed 180 seconds (180000 ms). That covers shell commands, job waits, agent waits, polling loops, and any tool call that blocks before returning.
- While waiting on long-running work, check progress at least every 30 seconds: read the job output, the log, or an intermediate result, then continue.
- Work that needs more than 180 seconds must be split into consecutive batches of at most 180 seconds each, with a progress check between batches.
- Prefer background execution over one long blocking call: start the work with `run_in_background: true`, then collect it with `job_output` using `wait: true` and a `timeout_ms` within the cap. A shell call that reaches its timeout is moved to a background job; collect it instead of re-issuing the same long wait.
- A tool call that requests a timeout above 180000 ms is rejected before it runs; reissue it within the cap or start it in the background.
```

#### Token 影响

该段是约 200 token 的静态文字，与所有系统段一样每次请求付一次。拒绝会用一次工具结果替换掉原本被拒绝的等待，因此只多一个往返。

#### KV Cache 影响

仅追加且稳定：该段文字只取决于 `limitMs`，配置不变时请求前缀保持可复用。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制与待办

- 30 秒进度检查只是规定，不是强制；只有超时上限是机械执行的。
- 闸门只读 `timeoutMs` 与 `timeout_ms`。没有超时参数就会阻塞的工具、或自带长预算的私有执行器，只靠文字约束。
