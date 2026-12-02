---
description: "DSH-Go Session row actions: one Session-menu row under Archive with its confirmation dialog, and no hover Archive or Restore button."
kind: "package-reference"
---

# @deepseek-ai/dsh-go-session-delete

English | [中文](README.zh.md)

**DSH-Go project plugin.** This package applies only to the DSH-Go portable build of DeepSeek Harness; it is part of the DSH-Go project and is developed alongside DSH-Go, not as part of the upstream DeepSeek Harness distribution. A portable build is a self-contained copy people pick up and move as one, so its users need to remove a Session and its attachments for good instead of only archiving it; this package supplies that need beside the core instead of inside it.

## Summary

`dsh-go-session-delete` is the DSH-Go addition that lets a person delete a Session for good instead of archiving it. Opening a Session row's `⋯` menu shows **Delete session** directly below **Archive session**; choosing it asks for confirmation, and confirming removes the Session's durable log and every grouping trace. The same bundle keeps the hover **Archive** button off the row — archiving and restoring stay in the row menu and the `⋯` menu. Deletion itself is the `workspace.deleteSession` Remote owned by the Workspace Controller.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Dev Note](#dev-note)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## Use this package

Ship it as an ordinary bundle: the DSH-Go installation carries the package, and the `web` profile template enables it, so a fresh profile shows the row with no setup. A profile that already exists can switch it on from the plugin manager, and switching it off removes the row without touching stored Sessions; because both behaviours ship in this one bundle, switching it off also brings the hover Archive button back.

The entry sits in the menu footer group with the other destructive rows, one order step below Archive, and carries the trash glyph. It has no keyboard shortcut: deletion is deliberate, and a mis-typed accelerator on a grouping row is not worth the risk. The confirmation dialog names the Session's title, says the chat history cannot be recovered, and keeps the dialog open with the Host's reason when the deletion is refused — a running Session or a Session the Host no longer knows are reported in the reader's language instead of a raw error code.

### What deletion means

A confirmed delete removes the Session's own directory under the profile's session storage, drops the id from every Workspace row, and drops it from the archived and pinned sets. Archiving, by contrast, keeps the log and only changes how the row is grouped. The Workspace directory itself is untouched, so deleting the last Session of a Workspace leaves the Workspace listed and empty.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The Host capability is shared, not owned here: `SessionPersistence.delete` removes one stored Session (refusing while a write handle owns it), `WorkspaceRegistry.deleteSession` queues the durable delete before it edits any grouping state, and the Workspace Controller exposes both behind `workspace.deleteSession` with `session/not-found` and `workspace/session-active` failures. This package contributes only the browser face — one `ctx.contextMenus.register` row at order 650 with `danger: true`, `afterContent: true` so it stays in the footer beneath Archive, and one `shell.overlay` entry holding the confirmation dialog and its pending request. Both registrations are disposed with the plugin fiber, so disabling the bundle leaves no row and no dialog behind. A third, smaller registration rides the same fiber: one `ctx.slots.inject` into `sidebar.workspaces.session.row.action` that seats an empty component under the built-in `archive` id at `priority: -1`. The list slot renders the lowest priority per id, so the built-in hover button loses that cell while its own registration stays in the ledger; the Workspace frame owns the slot, and the row menu and `⋯` menu keep their archive entries.

</details>

-----

<a id="dev-note"></a>
## Dev Note

The confirmation dialog keeps its in-flight and error state per request, keyed by Session, so a request that fails leaves the dialog usable and a cancelled request discards the state. Tests mount the browser half over the real menu registry and locale runtime with a stub overlay and a stub Remote, which is enough to prove ordering, grouping, absence of a shortcut, the confirm-before-delete contract, and the localized refusal. A second spec mounts the row action list over the real slot registry and proves the empty component wins its cell at `-1` and hands the cell back to the built-in action when the plugin unloads.

-----

<a id="model-experience"></a>
## Model Experience

None, as the browser half only contributes Session menu rows and hides one hover button, while the Host's deletion removes that transcript from later contexts; the package registers no tool, prompt section, or schema.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- The row disappears on the Workspace frame the Host publishes after the delete; the client model also prunes it locally when the call succeeds, so the row is gone before the next reconnect either way.
- Deleting a Session that a subagent or a scheduled task still references is refused only while that work is active; a later reference resolves as a missing Session, exactly like an archived-then-purged one.
- Bulk deletion (all Sessions of a Workspace, or every archived Session) is not part of this package.
- An archived row loses its hover **Restore** button for the same reason; restore stays in the row menu and the `⋯` menu. The shadow is not a separate switch: it ships and turns off with this bundle.
