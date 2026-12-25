---
name: fc-github-workflow
description: "Manage Football Conductor GitHub issues, branches, commits, Draft PRs, checklists, Roadmap #681 updates, and authorized merges. Use when opening or updating an issue, creating a task branch, preparing a Draft PR, updating checklists, or executing an owner-authorized merge. Do not use for diagnosing CI failures or selecting CI test lanes (use fc-ci-certification)."
---

# Football Conductor — GitHub Workflow

## When to use
- Retrieving an assigned issue, acceptance criteria, or open PRs before coding.
- Creating a dedicated task branch, committing changes, or opening/updating a Draft PR.
- Updating issue/PR checklists, living decision logs, or Roadmap `#681` after an approved milestone.
- Executing the exact merge procedure when the owner explicitly authorizes merging a specific PR.

## When NOT to use
- Diagnosing failing GitHub Actions jobs, choosing IMPACT/FULL/REUSE modes, or registering new tests in CI manifests → use `fc-ci-certification`.

## Authoritative sources
- Shared rules, naming, decision statuses, and merge policy: `AGENTS.md`
- Claude-only branch rule: `CLAUDE.md`
- Unique priority roadmap: GitHub issue `#681`
- Living decision logs: `#390` (players), `#452` (Match Engine), `#1068` (Economy V2)

## Procedure
1. **Sync and retrieve context progressively:** verify `main` is current (`git fetch origin main`), read the assigned issue and acceptance criteria, check open PRs for overlap, and select a matching context depth (`LIGHT`/`STANDARD`/`DEEP` per `AGENTS.md`).
2. **Verify authorization:** confirm explicit owner approval. An existing issue, label, or `PROPOSED` decision never authorizes implementation, merge, or deploy.
3. **Create one dedicated branch:** follow `AGENTS.md` branch naming (`type/issue-short-description`, 2–5 words). Never reuse a branch for unrelated work.
4. **Apply English GitHub conventions:** follow `AGENTS.md` formats for titles (`AREA-NN — Short summary`, `type(issue): short summary`), short in-place bodies with `- [ ]` / `- [x]` checklists, and decision statuses (`PROPOSED`, `APPROVED`, `IMPLEMENTED`, `VERIFIED`, `SUPERSEDED`).
5. **Open a Draft PR:** push and run `gh pr create --draft --base main --head <branch>` with `Closes #N` (when applicable), summary, exact-head evidence, and risks. Keep auto-merge disabled.
6. **Merge only when explicitly authorized for that specific PR:**
   - Check existing exact-head CI runs first (`gh pr checks <N>` / `gh run list --branch <branch>`); never re-dispatch a passing `FULL` run.
   - Update PR evidence, mark Ready (`gh pr ready <N>`), and enable squash auto-merge (`gh pr merge <N> --auto --squash --delete-branch`).
   - If `main` moved ahead (`BEHIND`), update the branch (`gh pr update-branch <N>`) and wait for re-validation.
   - After merge: tick completed issue checklist items, update Roadmap `#681` only if the issue is listed there, and sync local `main`.

## Done criteria
- Branch, PR, and issue follow `AGENTS.md` naming, checklist, and English-on-GitHub rules.
- Exact-head CI evidence is recorded truthfully as `PASS`/`FAIL`/`PENDING`/`UNKNOWN`.
- Roadmap `#681` is updated only for resolved listed items (never reprioritized without approval).

## Authorization boundaries
- **Hard stops requiring explicit owner approval:** merging or enabling auto-merge, closing issues/PRs, deleting branches, changing rulesets/permissions, deploying/publishing the site, or changing Roadmap `#681` priorities.
