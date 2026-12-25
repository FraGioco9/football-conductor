---
name: fc-github-workflow
description: Manage Football Conductor GitHub issues, branches, commits, Draft PRs, checklists, Roadmap #681 updates, and authorized merges. Use when opening or updating an issue, creating a task branch, preparing a Draft PR, updating checklists, or executing an owner-authorized merge. Do not use for diagnosing CI failures or selecting CI test lanes (use fc-ci-certification).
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
- Shared rules, naming, and merge procedure: `AGENTS.md`
- Claude-only branch rule: `CLAUDE.md`
- Unique priority roadmap: GitHub issue `#681`
- Living decision logs: `#390` (players), `#452` (Match Engine), `#1068` (Economy V2)

## Procedure
1. **Sync and retrieve context:** verify `main` is current (`git fetch origin main`), read the assigned issue and acceptance criteria, check open PRs for overlap, and inspect only the relevant `docs/` pages and code.
2. **Verify authorization:** check that the task is explicitly authorized by the owner. An existing issue, label, or `PROPOSED` decision never grants implementation, merge, or deploy permission.
3. **Create one dedicated branch:** use `type/issue-short-description` (`feat`, `fix`, `refactor`, `perf`, `assets`, `ci`, `docs`, `chore`; lowercase, hyphens, 2–5 words). Never reuse a branch for unrelated work.
4. **Follow title and body conventions (English on GitHub, Italian in chat):**
   - Issue title: `AREA-NN — Short summary` (no trailing period, no status tags; never rename existing titles).
   - PR title: `type(issue): short summary` (or `type: short summary` without an issue).
   - Bodies: short and current (what, why, status, checklist `- [ ]` / `- [x]`). Edit in place instead of appending long logs.
   - Decision status labels: `PROPOSED`, `APPROVED`, `IMPLEMENTED`, `VERIFIED`, `SUPERSEDED`. Never infer missing approvals retroactively.
5. **Open a Draft PR:** push the branch and open a Draft PR (`gh pr create --draft --base main --head <branch>`) with issue link (`Closes #N` when applicable), summary of changes, exact-head verification evidence, and risks. Keep auto-merge disabled.
6. **Merge only when explicitly authorized for that specific PR:**
   - Check existing exact-head CI runs first (do not re-dispatch a passing `FULL` run).
   - Update the PR body with exact-head evidence, mark Ready (`gh pr ready <N>`), and enable squash auto-merge (`gh pr merge <N> --auto --squash --delete-branch`).
   - If `main` moves ahead (`BEHIND`), update the branch (`gh pr update-branch <N>`) and wait for re-validation.
   - After merge: tick completed issue checklist items, update Roadmap `#681` if the issue is listed there, and sync local `main`.

## Done criteria
- Branch, PR, and issue follow `AGENTS.md` naming, checklist, and English-on-GitHub rules.
- Exact-head CI evidence is recorded truthfully as `PASS`/`FAIL`/`PENDING`/`UNKNOWN`.
- Roadmap `#681` is updated only for resolved listed items (never reprioritized without approval).

## Authorization boundaries
- **Hard stops requiring explicit owner approval:** merging or enabling auto-merge, closing issues/PRs, deleting branches, changing rulesets/permissions, deploying/publishing the site, or changing Roadmap `#681` priorities.
