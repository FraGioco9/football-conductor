# Player portraits

Players are fictional and so are their faces. A portrait never represents a real person.

## Identity first

Each player has one fixed description of their appearance, stored in `player_portrait_profiles`. The image is made from that text only: never from another photo, a real person or current attributes.

- Two versions are valid: V4.2 (`player-portraits-v5`) and V4.3 (`player-portraits-v6`). A saved description never changes.
- Citizenship is not ethnicity. The family background is an artistic choice for fictional players and is never used for real people.
- Code: `backend/src/player-portrait-family-v42.mjs`, `player-portrait-v43.mjs` and `player-portrait-v43-catalog.mjs`.

## From request to publication

1. An administrator asks for a photo from the admin area. A second request for a player who already has one waiting or approved is refused.
2. The image is reviewed against the description.
3. On approval, the photo goes to the private archive (Cloudflare R2) as `assets/players/portraits/<player-id>.webp` and becomes visible.

Requests travel through a small separate service: see [Photo server](portrait-server.md) before touching it.

Until then the player shows the standard silhouette. Photos are **not** stored in this repository. The archive stops accepting approvals at 8 GB, below the free limit.

## Quality rules

The original is a transparent PNG of exactly 768 × 1024 px, from head to hips, facing forward, in a plain white short-sleeved shirt. The hair and arms are not cropped and the image is not enlarged.

| Result | Meaning |
| --- | --- |
| **PASS** | A believable footballer who broadly matches the description. Small differences in hair, eyebrows or light are fine. |
| **FAIL** | Clear contradiction of face, complexion or build, wrong anatomy or wrong format. |
| **INCOMPLETE** | The real image could not be examined. |

To check files on your computer (needs FFmpeg):

```bash
node tools/portrait-v4-qa.mjs --png candidate.png --webp candidate.webp
```

This tool only reads files; it never publishes.
