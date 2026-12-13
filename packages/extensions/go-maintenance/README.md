---
description: "DSH-Go storage maintenance: the Settings section that scans and clears Session residue — orphaned checkpoints, orphaned log directories, and unreferenced image attachments."
kind: "package-bundle"
---

# @deepseek-ai/dsh-go-maintenance

English | [中文](README.zh.md)

<p align="center"><b>DSH-Go storage maintenance: clear the leftovers a deleted Session can leave behind.</b></p>

**DSH-Go project plugin.** This package applies only to the DSH-Go portable build of DeepSeek Harness; it is part of the DSH-Go project and is developed alongside DSH-Go, not as part of the upstream DeepSeek Harness distribution. A portable build is a self-contained copy people pick up and move as one, so its users need to reclaim what expired Sessions and their attachments leave behind; this package supplies that need beside the core instead of inside it.

## Summary

A Settings section that counts and clears three kinds of residue: checkpoint records no workspace references, session log directories no workspace references, and image attachments no surviving Session log mentions. Everything runs on request — a boot-time sweep would cost more the longer an installation lives, so the page's buttons drive the two Host Remotes (`goMaintenance.scan`, `goMaintenance.clean`).

Nothing is guessed. A category whose truth cannot be established stays empty: an unreadable Session log, or a persistence backend that keeps no directory, reports no orphan rather than freeing data another Session may still need.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Dev Note](#dev-note)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)

## Use this package

Open **Settings → Maintenance**, press **Scan**, then clear one row or everything. Each row shows what a clear would reclaim; clearing rescans so the numbers match the disk.

The page ships with the DSH-Go portable build. Like every bundle in the installation, it can be switched off in the plugin manager, and switching it back on needs no restart of the Host.

## Understand the implementation

<details>
<summary>How the three categories are found</summary>

- Liveness is the workspace answer, not the store's: every workspace's `sessionIds`, plus the registry's archived and pinned sets. A log the backend still lists but no workspace owns is exactly the residue this page clears — counting it as live made the first build report zero forever. When no workspace references anything at all, the scan reports nothing rather than calling an entire installation an orphan.
- Projections: the checkpoint table lives in the `session_projcache` domain, which the caching service keeps open for its whole life. The facility allows one open per domain, so this package asks that service — `orphanIds(known)` and `pruneOrphans(known)` — instead of opening the table itself.
- Session directories: `SessionPersistence.root` names the directory a backend writes under. A directory is an orphan when no workspace owns its Session, whether it is spelled `session-<id>` (current) or `<id>` (older builds). Before removing one, clean asks the `workspace/session-activity` providers whether work is still running on that id and skips it if so.
- Attachments: image objects are content-addressed (`sha256:<hex>`). Every stored Session log is read page by page and mined for digests; an object is an orphan when no log mentions its digest. A log that fails to read aborts the attachment scan for that call, because an unprovable reference must keep the blob. This category stays deliberately conservative: it never frees a blob another surviving log still shows.
- Every clean writes one audit line to the Host log (`portable/logs/host-<date>.log` in the portable build) through `console`, because `ctx.logger` output does not reach that tee.

</details>

## Dev Note

Host half: a `TypertRemoteService` (`goMaintenance`) with `@Remote('scan')` and `@Remote('clean')`. Browser half: one `settings.section` contribution; it reaches the Host through the `goMaintenance` namespace mounted by `@deepseek-ai/dsh-api-remotes`.

## Model Experience

None, as the maintenance page is a Settings section that registers no tool, prompt section, or schema; the model reads it only when the user opens the page.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

- Attachments only cover image objects under `attachments/v1/objects`. File blobs (`files/`, `file-objects/`) and request-image caches are not scanned yet: their manifests carry the referencing name, so a blind directory sweep could free a file another Session still shows.
- Projection records are counted, not weighed; a cleared record frees no bytes the report can claim.
- The cost ledger keeps billing history for deleted Sessions on purpose, and nothing here touches it.
