# Player portraits

Players are fictional and so are their faces. A portrait never represents a real person.

## Identity first

Each player has one fixed description of their appearance, stored in `player_portrait_profiles`. The image is made from that text only: never from another photo, a real person or current attributes.

- Three versions are valid: V4.2 (`player-portraits-v5`), V4.3 (`player-portraits-v6`) and V4.4 (`player-portraits-v7`). Generating a photo never changes a saved description. New players, from Admin → Players or the opening world, start with V4.4.
- V4.4 uses the V4.3 catalogue, but skin, eye colour, hair texture and hair colour follow the family background: 85% the main one (chosen from both nationalities and the name origins), 15% the other nationality. Every option stays possible for every country. BRA, FRA, USA, CAN, AUS and RSA keep the worldwide mix. Face shape and physique do not depend on the origin.
- Citizenship is not ethnicity. The family background is an artistic choice for fictional players and is never used for real people.
- Code: `backend/src/player-portrait-family-v42.mjs`, `player-portrait-v43.mjs`, `player-portrait-v43-catalog.mjs` and `player-portrait-v44.mjs`.

## From request to publication

1. An administrator asks for one photo from **Admin → Players**. A player who already has a photo in progress, waiting or approved is refused.
2. CheapestImagen, the only photo service, draws it in up to 10 minutes. The text sent is always built from the saved description.
3. When Admin → Players or Photo Review is opened or refreshed, the finished original is copied unchanged to the private archive (Cloudflare R2), because the service deletes its own copy after 72 hours.
4. The image is reviewed against the description in Photo Review (`/dev/photo-review`), available on the local site (`node tools/dev.mjs`) and on Cloudflare DEV Preview for authenticated Administrators only (never in Production).
5. On approval, the photo goes to the private archive as `assets/players/portraits/<player-id>.webp` and becomes visible.

Until then the player shows the standard silhouette. Player photos are **not** stored in the current repository; automated tests use a synthetic figure instead, so they do not need access to R2. The archive stops accepting approvals at 8 GB, below the free limit.

### When something goes wrong

- Nothing is ever retried or sent to another service. Every photo starts with a click.
- **Refused** (no credits, key not accepted, service busy): nothing was started and the player is free at once.
- **Not confirmed** (no clear answer): the player stays reserved for 12 minutes, until the request can only be over, so the same photo is not paid for twice.
- **Not made:** Photo Review lists it for 24 hours. The service does not charge for it.
- There is no limit on photos or credits: check the balance on the CheapestImagen site.

### Service key

The key is a secret named `CHEAPESTIMAGEN_API_KEY`. Never write it in the repository, an issue or a chat.

- **On your computer:** create `backend/.dev.vars` (ignored by Git) with the line `CHEAPESTIMAGEN_API_KEY=` followed by the key, then restart `node tools/dev.mjs`.
- **On Preview:** add it as a secret of the Cloudflare Worker `preview`. Publishing keeps it.

Without the key the button answers that the service is not configured. Code: `backend/src/player-photo-service.ts` (service), `player-portrait-request.ts` (requests), `player-portrait-photo-prompt.mjs` (text).

## Display on the site

The saved photo always stays whole (3:4, full kit). Each view only frames it with CSS, anchored to the top so the hair is never cut.

| Where | Framing |
| --- | --- |
| Player page | Wide bust: face, full sleeves and most of the shirt. 190 × 181 px on desktop, 120 × 114 px on mobile. |
| Statistics, records and history | Round avatar with the whole head and the collar. 48 px on desktop, 40 px on mobile. |
| Match lineups | The same round framing, 30 px on desktop and 24 px on mobile. |

The club squad list shows no photos. The two shared values, `--fc-portrait-profile-scale` and `--fc-portrait-face-width`, are in `assets/app.css`: change them there, never per page.

### Kits on the club home page

The Kits box on a club's Overview shows the current kits worn by a player, with one button for each kit: home, away, goalkeeper and, only if the club has it, third.

- **Kits:** the last ones saved in the Kit Editor. A club without saved kits shows the starting kits made from its official colours. Saved versions remain current until the administrator saves a new version. Reset kit restores the selected kit to its last saved version, or to the starting kit if none exists. In the local editor, `/dev/kit-editor/br/2` opens BR-2 directly; selecting a club updates the address so it can be reused.
- **Technical manufacturer:** the Kit Editor offers four fictional manufacturers, each with a geometric logo and a number font: Aurex (Open Sans Condensed Bold), Veldor (Liberation Sans Bold), Neravo (Neravo Display Bold, an original font for digits), and Cortan (DejaVu Serif Condensed Bold). Each club has a stable starting manufacturer, chosen from its identity; one manufacturer choice applies to every kit of the club. The editor groups the manufacturer, commercial sponsor and their shared colour in a Sponsors section. The commercial sponsor, manufacturer and preview number use the same selected ink colour on each kit; the shorts hem has its own switch and colour. Older kits without a manufacturer field use the club’s starting manufacturer without rewriting saved versions; an explicitly saved selection, including none, is preserved. The four marks are SVG files on the same 48 × 40 canvas, and every canvas prints at the same width: to resize a mark on the shirt, draw it larger or smaller in its SVG. The font files and their licences are in `assets/kit-fonts/`. Players do not yet have assigned shirt numbers; the local editor shows a sample 10 following the shorts leg when the selected manufacturer has a number font, but it is not saved or shown on the public club page.
- **Player:** the first of the club's own players whose approved photo can wear a kit. If there is none, a player from another club wears it. The box never names the player.
- **Drawing:** the page and the Kit Editor share the same renderer (`assets/kit-garment.mjs`, `kit-worker.mjs`, `kit-images.mjs`). It recolours the photo in the visitor's browser: no image is created by AI, stored or paid for. The page shows the drawing as an ordinary image, not a canvas, so it scrolls together with the page.
- **Data:** `GET /api/clubs/<club>/kits` is public and read-only. If the kits, the photo or the drawing are not available, the box keeps its "not yet available" text.

## Quality rules

The original is a transparent WebP of exactly 864 × 1152 px, from head to just below the shorts, facing forward, in a plain white short-sleeved shirt and dark charcoal shorts. The hair and arms are not cropped. Long hair is worn tied back or gathered behind the head so it never overlaps the collar, shoulders or shirt.

The arms hang naturally close to the sides. Both relaxed hands, including thumbs and fingertips, should have a small visible gap of transparent background between them and the shorts. This leaves the fabric edges clear for kit colours and side stripes.

### Required margins

The prompt requests 10–25 px of transparent space above the hair or scalp and at least 54 px on each side of the original. Photo Review checks the whole image after scaling it to the game size of 768 × 1024 px. **Approve** stays disabled unless the top margin is 9–22 px inclusive and both side margins are at least 48 px each. The top measurement starts at the first row with at least eight pixels at alpha 64 or higher. Each side uses the outermost pixel at that alpha threshold.

On approval Photo Review saves the displayed image as lossless WebP, including in browsers that do not provide a lossless WebP encoder themselves. The fallback encoder runs locally in the browser. It never crops, stretches, cleans or automatically regenerates the image. Already approved photos are unchanged. Judge edges in Photo Review because some chat previews show colours hidden by transparency in the real file.

### Hand clearance in Photo Review

The two checks refer to the left and right **as seen in the photo**. They scan out from each dark shorts leg towards the first warm-coloured patch on the review canvas. This avoids counting a hole between fingers as clearance. The checks are advisory. They never block approval, change pixels or request a new photo.

- **Good** means at least three near-transparent pixels separate the two regions on each detected row.
- **Possible contact** means at least six consecutive rows show an opaque connection. Touching and overlapping can look identical.
- **Unclear** covers narrow or translucent gaps, brief contact and insufficient evidence. Each side needs at least 48 consecutive rows of usable evidence.

These are pixel estimates. Shadows, colour casts, unusual framing or fingers blending into the fabric can mislead them. Inspect both thumbs and fingertips before deciding.

### Manual review

| Result | Meaning |
| --- | --- |
| **PASS** | A believable footballer who broadly matches the description. Small differences in hair, eyebrows or light are fine. |
| **FAIL** | Clear contradiction of face, complexion or build, wrong anatomy or wrong format. |
| **INCOMPLETE** | The real image could not be examined. |

## Kit Editor shirt sponsor

New kits start with the Football Conductor commercial sponsor in white or charcoal, chosen for contrast with the starting shirt. The editor offers three fictional sponsors from each of the eight countries, available to clubs in any country. The selector lists None, Football Conductor, then the remaining names alphabetically, without country labels. The commercial sponsor choice is shared by all kits, including the optional third, while each kit keeps its own sponsor colour. Resetting a kit restores its saved sponsor and manufacturer for all kits. Existing kits with differing sponsors remain readable; a common sponsor must be chosen before the next save. The sponsor can be removed or its colour changed to a club colour or an approved neutral. The choice is saved with each kit version; older kits open without a sponsor. The editor and club page preserve transparent details in sponsor artwork when changing its colour and use the shared garment renderer: the crest sits high on the wearer’s left chest, and the sponsor sits below it, sized to leave room for the crest. Check contrast against the selected shirt and pattern when choosing the variant.

## Kit pattern choices

The shirt editor includes a mirrorable minimalist grand staircase, a mirrorable flank bear, a centred oak, a centred pine, a Christ the Redeemer motif, a mirrorable mountain range (`mountains`), a mirrorable nautical compass rose with rhumb lines (`compass`), a mirrorable ship's helm with nautical chart routes (`helm`), a seamless railway switch network (`railway`), seamless meandering river lines (`river`), an industrial steel truss network (`steelwork`), a mirrorable flank riverside watermill with sweeping water currents (`millwheel`), symmetrical suspension bridge towers and fan cables (`bridge`), a seamless woven nautical rope jacquard (`ropes`), a seamless Iberian ceramic star tile jacquard (`azulejo`), a mirrorable flank coastal lighthouse with waves and light beams (`lighthouse`), seamless interlocking Gothic arches (`arches`), a mirrorable diagonal orange-blossom branch (`azahar`), seamless intertwined olive branches (`olive`), and seamless aerial irrigated fields and canals (`fields`). All use the secondary colour; Tudor rose (`floral`), lion head (`lion`), oak, pine, mountains, compass, helm, railway tracks, river lines, steelwork, millwheel, bridge cables, nautical ropes, azulejos, lighthouse, Gothic arches, orange blossoms, olive branches and fields extend onto the sleeves seamlessly, while the others stay on the torso. The size control scales the Tudor rose, the lion head, the bear, the oak, the pine, the staircase, Christ the Redeemer, mountains, compass, helm, railway tracks, river lines, steelwork, millwheel, bridge cables, lighthouse, orange blossoms, olive branches and fields proportionally in both dimensions; vertical-extent patterns (maritime waves, horizontal stripes, chest bands and yoke) label the control as height. The mirror control reverses the vertical direction of the continuous and stepped shirt gradients.

The shared neutral palette also includes antique gold (`#B08D57`), champagne gold (`#D8C49A`), light silver (`#D5D9DC`), pewter (`#788087`), warm ivory (`#F2EBDD`) and warm charcoal (`#292725`). These are selectable for kits and sponsor colours; contrast still depends on the background and pattern.

The shirt selector offers classic patterns alongside a gradient; halves and quarters start with reversed sleeves when selected; existing saved sleeve choices are preserved. Sash patterns (`sash`, `sash2`, `sashLines`, `fanSash`), diagonal stripes, diagonally etched stripes, diagonal diamonds (`diagonalDiamonds`), maritime waves, Tudor rose, lion head, bear, staircase, mountains, compass, helm, railway tracks, river lines, millwheel, bridge cables, nautical ropes, lighthouse, orange blossoms, olive branches, fields and sunburst rays (`sunburst`) offer a horizontal mirror toggle (defaulting to off for existing kits). Shorts offer solid, vertical stripes, horizontal stripes, halves, quarters, checks, diagonal stripes, graded stripes, stepped gradients, gradients, halftone circles, fleur-de-lis, fading hexagons, fading fishnet, oak (canopy foliage), pine (upper geometric chevrons and contours), mountains (topographic contours), railway tracks, river lines, steelwork, nautical ropes, azulejos, Gothic arches, olive branches, fields, shaded tiles, shaded prisms, bricks, diamonds and diagonal diamonds (with a mirror toggle on diagonal stripes, diagonal diamonds, gradients, stepped gradients, river lines, nautical ropes, olive branches and fields). Pattern choices follow a fixed order from simple, classic designs to more elaborate ones. Counts can be any whole number from 3 to 21 for both shirts and shorts; even striped counts meet at the centre, sleeves follow with even or odd counts, and vertical stripe patterns continue cleanly to the shirt sides. The editor also offers stripes split into two or three colours, a two-colour cross, outlined stripes, a fan sash, a two-colour sash, a sash of spaced thin lines, diagonally etched stripes, a stepped gradient, halftone circles, connected hexagon outlines and diamond fishnet outlines fading out two-thirds up the shirt, an all-over staggered fleur-de-lis jacquard, irregular crashing maritime waves across the lower two-thirds, a climbing heraldic Tudor rose bouquet and vine extending across the torso and sleeves, a flank lion head with radiating roar rays continuing onto the sleeves, retro shaded geometric tiles (`tiles`), retro shaded chevron prisms (`prism`), a three-colour diamond-interlaced chest chevron (`chevron3`), a three-colour stepped chevron mosaic (`mosaic`), argyle diamonds with diagonal stitch lines, running-bond brickwork (`bricks`), crest-centred sunburst rays (`sunburst`), two-colour collar-centred rays (`collarRays`) and diagonally oriented diamonds (`diagonalDiamonds`), a shallow chest chevron, plain and checked stripes through the club crest and two touching chest bands with independent colours. Outlined stripes continue to the sides; their transition takes equal space from both colours and uses up to three progressively thinner lines, simplifying it when space is limited. Split stripe defaults keep each colour and the background at approximately equal widths; three-colour stripes and the three-colour diamond chevron use a fourth colour control, while the three-colour chevron mosaic, argyle and collar rays use a third colour. Horizontal stripes, maritime waves, bear, staircase, Redeemer, sunburst rays, collar rays and chest bands use plain sleeves, while Tudor rose, lion head, oak, pine, mountains, compass, helm, railway tracks, river lines, steelwork, millwheel, bridge cables, nautical ropes, azulejos, lighthouse, Gothic arches, orange blossoms, olive branches, fields, fleur-de-lis, shaded tiles, shaded prisms, chevron mosaic, argyle, bricks, diagonal diamonds and both gradients can follow or cross onto the sleeves. The cross and double chest band are centred on the sponsor; the two-colour cross alternates colours across diagonally opposite quarters. Halftone circles leave the lower hem clear and fade out two-thirds up the shirt. A sponsor may have an optional opaque coloured background forming a continuous horizontal band across the torso, covering the shirt pattern. The stepped gradient starts at eleven steps, and the shorts use smaller hexagonal, fishnet and fleur-de-lis grids. Pattern opacity is controlled by the existing colour opacity settings; translucent pattern colours blend with the primary colour, and fabric shading affects their visible brightness.
