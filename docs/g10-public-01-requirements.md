# G10-PUBLIC-01 — Public Preview and public Debug decision

> **Historical product decision; current release boundary unchanged.** The original deployment model is archived below. Use [Manual Cloudflare DEV Preview](manual-cloudflare-dev-preview.md) for the canonical release procedure. No new public Debug access or deployment is authorized here.

**Status: APPROVED PRODUCT DIRECTION; IMPLEMENTATION AND DEPLOYMENT NOT AUTHORIZED.**

## Owner decision

The recorded product direction approved public Preview and intended public Debug access as a requirement, replacing the prior restricted collaborator design. It did not authorize deployment, removal of security guards, publication of secrets or changes to Production. [Exact original decision](archive/legacy-brand/docs/g10-public-01-requirements.md.owner-decision.txt). Current public packages exclude protected Debug; no new exposure is approved.

## Superseded documents and scope

- G10-ACCESS-01 (`docs/g10-access-01-collaborator-gate.md`): restricted owner/collaborator authorization policy **superseded for public Preview**.
- G10-ACCESS-04 (`docs/g10-access-04-final-review.md`): previous NO-GO based on identity denial is historically valid for the **old** requirement, not the current public design.
- G10-ACCESS-05 (`docs/g10-access-05-protected-architecture.md`): separate private Debug project and server-side identity allowlist **no longer required** for public Preview.
- G10-ACCESS-07 (`docs/g10-access-07-authorization-matrix.md`): per-user authorization/denial matrix **superseded**; retain as historical record, do not represent it as the current release gate.
- G10-ACCESS-03 offline tests: historical assertions on the existing publication guard remain correct **until a separately reviewed workflow change**. Do not delete or weaken checks as a shortcut.
- G10-ACCESS-06/-08 feasibility observations: historical read-only evidence, no longer gates for collaborator access.
- Public application authorization, production protection, and any future write-capable administrative functionality are outside this change.

Keep historical documents and prior CI evidence intact. This new decision document is canonical for the *new* product intent; operational release gates remain in force.

## Historical deployment proposal and gates

[Archived proposal and PUBLIC-02/03/04 gates](archive/legacy-brand/docs/g10-public-01-requirements.md.deployment-proposal.txt). The present manual Cloudflare release gate, public asset allowlist, protected Debug isolation and separate owner authorization remain unchanged. The archived Vercel procedure is not executable guidance.

## Explicit decision

**Public Preview + public Debug: approved as a requirement. Public Debug deployment: HOLD.**

This file changes no production runtime, Preview configuration, collaborator permissions, deployment workflow or security gate. No deployment may be inferred from merging this documentation.
