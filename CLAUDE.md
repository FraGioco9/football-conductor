# CLAUDE.md — Football Conductor

All project context and shared rules are in `AGENTS.md`, imported here:

@AGENTS.md

This file holds only what concerns Claude. Add rules that apply to every agent to `AGENTS.md`.

## Claude only

- **Replace auto-assigned random names** (e.g. `claude/epic-ride-xgfyjq`). Once the task is clear and before the first push, create a correctly named branch from the latest `main` and push only that one. The owner explicitly authorizes pushing to branches that follow this convention, even when the session was assigned a different branch.
- **Skills mirror:** `.claude/skills/` is generated from `.agents/skills/` via `node tools/sync-agent-skills.mjs`. Never hand-edit `.claude/skills/`.
- **Sessions & cache hygiene:** use `/clear` for unrelated tasks, `/compact <focus>` at natural breaks, `/rewind` to abandon a dead end while preserving prompt cache, and `/usage` to inspect cache hits. Keep model and MCP servers stable mid-task (switching models or toggling `opusplan` invalidates cached prefixes); keep default deferred MCP tool search enabled.
- **Model selection:** start routine tasks on `sonnet` (or `haiku` for trivial edits) and reserve `opus` for complex/high-risk work (see `docs/local-environment.md`). Avoid `fable` unless explicitly requested (may draw on usage credits).
