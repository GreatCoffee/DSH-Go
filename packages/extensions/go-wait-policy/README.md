---
description: "DSH-Go waiting discipline: a system-prompt section that states the three-minute cap and the thirty-second progress check, and a dispatch gate that refuses a call above the cap."
kind: "package-bundle"
---

# @deepseek-ai/dsh-go-wait-policy

English | [中文](README.zh.md)

<p align="center"><b>DSH-Go waiting discipline: no single wait above three minutes, and a progress check every thirty seconds.</b></p>

**DSH-Go project plugin.** This package applies only to the DSH-Go portable build of DeepSeek Harness; it is part of the DSH-Go project and is developed alongside DSH-Go, not as part of the upstream DeepSeek Harness distribution. A portable build runs on models that lose long prose rules in a short context, so the waiting budget belongs where it is enforced — a prompt section and a dispatch gate beside the core, not inside it.

## Summary

The row contributes a `deployment:wait-policy` system-prompt section, ordered right after the persona prefix, stating the hard rule: no single wait above 180 seconds, a progress check every 30 seconds, longer work split into 180-second batches, and background execution with `job_output`. A `tools/pre-execute` gate denies any call whose `timeoutMs` or `timeout_ms` exceeds the cap before it runs. One `limitMs` feeds both text and gate; `enforce: false` keeps the text and drops the gate.

## Table of Contents

- [Use this package](#use-this-package)
- [Model Experience](#model-experience)
- [Dev Note](#dev-note)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

## Use this package

The bundle is built into the DSH-Go portable installation. Like every bundle in the installation, it can be switched off in the plugin manager; switching it back on needs no restart of the Host.

Override the cap or the gate from a profile patch:

```yaml
- id: go-wait-policy
  config:
    limitMs: 120000
    enforce: true
```

## Dev Note

The rule sits in two places because a prompt section is not enforcement: the section states the budget, and the `tools/pre-execute` gate rejects a call above it before the call runs, so a model that skips the prose still cannot start the wait. Both read one `limitMs`, and the section text is derived from it, so a profile that lowers the cap changes the text and the gate together.

## Model Experience

### Wait-discipline section and dispatch gate

#### What the model sees

One static section follows the persona prefix, and a denied call returns a corrective error in place of a tool result.

##### Wait-discipline section

```markdown
Wait discipline (hard rule):
- No single wait, timeout, or blocking call may exceed 180 seconds (180000 ms). That covers shell commands, job waits, agent waits, polling loops, and any tool call that blocks before returning.
- While waiting on long-running work, check progress at least every 30 seconds: read the job output, the log, or an intermediate result, then continue.
- Work that needs more than 180 seconds must be split into consecutive batches of at most 180 seconds each, with a progress check between batches.
- Prefer background execution over one long blocking call: start the work with `run_in_background: true`, then collect it with `job_output` using `wait: true` and a `timeout_ms` within the cap. A shell call that reaches its timeout is moved to a background job; collect it instead of re-issuing the same long wait.
- A tool call that requests a timeout above 180000 ms is rejected before it runs; reissue it within the cap or start it in the background.
```

#### Token effect

The section is static prose of roughly 200 tokens, paid once per request like every other system section. A denial replaces a tool result, so it costs one round trip instead of the wait it refused.

#### KV Cache effect

Append-only and stable: the section text depends only on `limitMs`, so a fixed configuration keeps the reusable request prefix intact.

## Known Limitations and Deferred Work

- The 30-second progress check is stated, not enforced; only the timeout cap is mechanical.
- The gate reads `timeoutMs` and `timeout_ms` only. A tool that blocks without a timeout argument — or a private executor that owns its own long budget — is covered by the text alone.
