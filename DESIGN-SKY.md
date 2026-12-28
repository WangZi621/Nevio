# Nevio design system v3: "Open sky" (revision 10, Dec 21, 2026)

> **Revision 11 (Dec 28, 2026): the same motion, made light.** Every animation described below stays (Jason: "make it like before, just optimize it"); they now move finished layers instead of redrawing. New since then: one header and one footer landscape on every page, flat buttons (solid cobalt, or white with a thin line; 48 px, 4 px corners), solid edges on the two dark rooms, a near-white wash behind the headline, fainter art behind text, and a phone layout about 40% shorter. See "Motion and shared parts" in `CLAUDE.md`.

Jason, Dec 20, 2026: make Nevio look cultured and artistic (Nous Research's clouds and classical art as the reference), lighter ("things are too dark"), with no orange, and as a complete design system rather than a color change. This file is that system. It is built into `index.html` (the live home page since Dec 21, 2026) from `classic.html` by `python3 tools/sky/build.py`. The reading pages, the privacy notice and the 404 page wear the same tokens (`assets/page.css`'s Sky block).

## Idea

Looking closely is an old art. Painters studied the sky, Galileo drew the spots on the moon, and Hooke drew cells through a microscope. Nevio does the same work for skin lesions. So the page is paper and sky, the art is real public-domain work from museums, and the model's data is drawn in cobalt ink, like a plate in a scientific atlas.

- Product: AI triage of skin lesions for primary care clinics.
- Character: calm, exact, a little grand.
- World: museum skies, Wedgwood jasper, engraved plates, and observatory photographs.
- Signature: the medallion, a circle with a thin ring. The hero lens, Hygieia, the moon phases for the pilot steps and the case lens all use it.

## Principles

1. **Light.** Paper and pale sky from the first screen to the footer. Nothing dark. Screens that show model output are paper too, with the data in cobalt.
2. **Art is content.** Each chapter gets one artwork, and each artwork carries a museum label: title, artist, date, collection. No decoration without a label.
3. **One ink.** Cobalt is the only action and data color. Triage colors appear only on results, always with their words.
4. **Quiet chrome, rich moments.** Navigation, buttons and panels stay plain. The richness goes into the paintings, the medallions and the model's visuals.
5. **Motion explains.** Focus lines (speed lines) flash when something changes: the hero lens draws in once, the case lens bursts on each rescore, and the matchup bursts on each pick. The painting bands drift slowly with the scroll. Nothing loops, and reduced motion turns all of it off.

## Color

| Token | Hex | Use |
|---|---|---|
| `--paper` | #FFFFFF | Page ground, panels |
| `--mist` | #F4F8FC | Raised areas, model screens |
| `--sky` | #E6EFF9 | Tracks, washes |
| `--jasper` | #9DB9E0 | Wedgwood pale blue: inactive data, secondary dots |
| `--cobalt` | #2A52B5 | The one action and data color |
| `--cobalt-deep` | #1E3E8E | Hover, the darkest data |
| `--ink` | #1C2A47 | Text |
| `--ink-2` | #44526F | Secondary text |
| `--ink-3` | #56647F | Labels, captions (dark enough for 4.5:1 on the darkest cloud) |
| `--urgent` | #B23B35 | "Refer urgently" only |
| `--review` | #2B7887 | "Refer for review" only |
| `--routine` | #4D8660 | "Routine follow-up" only |

- No orange, amber or violet anywhere. Paintings with warm tones are cooled in `tools/sky/museum.py`.
- Hairlines are ink at 11% and 22%.
- The model's attention ramp runs from paper to cobalt: #F4F8FC, #D2E0F4, #9DB9E0, #5C83C8, #2A52B5, #1E3E8E.

## Type

- One family: Host Grotesk, self-hosted, weights 300 to 800.
- Display at 400 weight, `clamp(46px, 6.4vw, 96px)`, tracking -0.042em. Section titles at 400, `clamp(36px, 4.2vw, 60px)`, tracking -0.03em. Body 17px with 1.65 line height. Labels 13px.
- Light weights at large sizes give the culture. Bold is for nothing but the wordmark.
- Sentence case, no all-caps labels, no italics and tabular figures, as before.

## Space and shape

- 8 px base. Chapters are separated by `clamp(104px, 11vw, 168px)` and a full-width hairline.
- Content is up to 1280 px wide; the paintings run full bleed.
- Controls and panels have a 2 px radius. Only the medallions are round.
- Depth comes from hairlines and paper, never from shadows.

## Art direction

Three tiers, each with its own treatment.

0. **The page's sky.** One tall strip of cloud studies (`img/art/sky-ground.webp`: Marville's Paris sky, anonymous watercolor studies and Turner's clouds, all mapped to pale sky and paper) sits fixed behind every section at 55%, with a fine paper grain (`img/sky/grain.webp`) at 40% over it. Scrolling the page moves through it from top to bottom, slower than the page, so the whole site reads as one climb through the sky. Sections stay transparent; panels are paper on top of it. Under reduced motion it stays still.
1. **Skies, full bleed.** Boudin's open sky in the hero, kept close to its own color. Under it, Ferretti's sketch for a ceiling fresco in pale cobalt, seen only through the hero lens. Bands between chapters: two anonymous cloud studies and Domenico Tiepolo's cupids in the clouds, recolored cobalt on white. Marville's photograph of the Paris sky in cobalt duotone. Each band is printed onto the page's sky (multiply), fades out at its top and bottom, and carries a label at its lower right.
2. **Wedgwood jasper, in its own blue and white.** The Hygieia medallion under the patient network heading, and the oval Plaque with Marriage of Cupid and Psyche (1787) hanging beside the questions, with a soft drop shadow because it is an object on a wall.
3. **Engraved plates, in cobalt.** Hooke's cork cells and microscope, Gray's skin section, Ursa Major, Hevelius's sky, Galileo's moon phases and the Tarocchi Urania (evidence). Each is printed in `--cobalt`, as a mask or as an image multiplied onto the sky, and placed under a chapter's heading with its caption.

Sources are the Cleveland Museum of Art and the Art Institute of Chicago open access collections (CC0), and Wikimedia Commons (public domain). All are credited in the footer. Find more with their APIs (`openaccess-api.clevelandart.org`, `api.artic.edu`); the environment allows both.

## Components

- **Buttons:** cobalt fill with white text; the ghost button is paper with a hairline. 50 px tall with a 2 px radius.
- **Panels:** paper with a 22% hairline. No shadows.
- **Data:** bars are 4 to 6 px tall on a sky track, and the figure that matters is drawn in cobalt. Dot grids use cobalt for Nevio and jasper for the others. Big figures are set at weight 400 in cobalt.
- **Photos:** team and event photos are a cobalt-on-paper duotone (SVG filter `#duo-day`) and show true color under the pointer or mid-screen on touch.
- **Labels:** `.label`, 13 px in `--ink-3`, with the title in `--ink-2`.
- **Hero lens:** a white-rimmed circle with a tick ring and focus lines. It rests where the layout puts it (`.lens-spot`), follows a mouse or pen over the right of the hero with a short glide, returns when the pointer leaves, and opens a little wider as the hero scrolls away. Through it, the ceiling painted beneath the sky. On touch and under reduced motion it stays at rest. The headline sits on the painting's calm left side at up to 108 px.
- **Footer:** the page's sky deepens to a pale blue, with the wordmark set in white stars.

## Revision 10: through the lens, and the collection

Jason, Dec 21, 2026: the "Thirteen rooms" guide made no sense and is gone; the hero needed a Godly-grade first screen.

- **The portal** (wide screens, 900 x 620 and up): the hero is pinned for 280vh. At rest it is Shen Zhou's painting, the headline, one sentence, two buttons, and a small porcelain-rimmed lens under them showing the model's cobalt map of the case. Scrolling parts the headline (its two halves slide out to either side), brings the painting closer, and grows the lens until it fills the screen; inside is the night room's deep cobalt with the Iznik tiles, and the patient network demo window rises into it and starts playing. The lens sits under the measured bottom of the buttons. Keyboard focus in the window scrolls through the lens to it; the window is inert until the lens is open. On phones, small windows and under reduced motion there is no pin: the window sits under the headline as in revision 9.
- **The collection** (before the footer): every work on the page, fourteen in all, hung salon style on a cobalt wall in frames fitted to each picture (objects hang without mounts). Each swings into place the first time the wall is seen, drifts at its own pace on scroll, straightens and shows its label under the pointer, and links to its room. Two-column masonry on phones.

## Revision 9: the demo in the hero, the painting under the pointer, and a night room

Jason, Dec 20, 2026: more art, culture and animation in the hero; bring back the demo with the patient data added or not, the numbers and the layers switching; the pointer effect where color changes; a swarm; look at everything in Godly, Minimal Gallery and On Display; dark themes are fine.

- **Hero window = the patient network demo, small:** eight biopsy-confirmed samples shown as the model's maps (never photos), a Photo only / With patient details switch, and the research model's real layer outputs (`assets/patient-network.json`: image network, the patient network's three layers, the three combining layers) sweeping in layer by layer with a counter, then the scores counting and the seal changing (scores and suggestions from `SPECIMENS`). Plays once on arrival for the case; pick any sample.
- **The painting answers the pointer:** under the pointer, a soft circle shows the painting's own ink (`shen-clouds-color.webp`) through the cobalt print, as the specimens do. Loose ink lifts off the painting into a swirl around the pointer and settles back when it stops (canvas `#swarm`, particles seeded on the painting's dark pixels; nothing moves without the pointer; off on touch and under reduced motion).
- **The night room** (from the galleries' dark sections): "What the model sees, layer by layer" sits on deep cobalt ink `#0E1B3D` with the Iznik tiles glowing in it (`wall-iznik-night.webp`), the feature maps shown as light on dark, text in pale ink.

## Revision 8: the gallery hero

Jason, Dec 20, 2026: the hero still looked bad and broke; use the four galleries more. The pattern the galleries share (Godly's Cofounder and Agentwork; Minimal Gallery's Atmos and Set Space): a short centered headline at the top, then the product itself as a large window floating in a painted sky.

- **Headline:** "Which lesion can't wait?" centered over Shen Zhou's skyscape, one sentence under it, two buttons. No floating lens.
- **The window:** a Nevio result screen (title bar with the mark and the sample case ID) in three panes: the model's cobalt map of the photo in a porcelain-rimmed lens with ticks; what the model is given (photo, looks like a mole, age and sex, body site); the scores and the seal verdict. On arrival it plays the case one detail at a time using the research model's real step outputs: 6/18/75 Refer for review, 74/24/2, 72/27/2, 82/17/2 Refer urgently. Pick any detail to see that step. Focus lines converge behind it.
- **Sizes:** the hero is as tall as its content, so the window never collides with the header or the headline. Three panes from 1100 px, two below, one column on phones with the scores before the details.

## Revision 7: the hero shows the product

Jason, Dec 20, 2026: the old headline was a bad hero; less text, show the product more; a better logo; animate the numbers and pictures.

- **Hero copy (replaced in revision 8):** "Look closer" and one sentence: Nevio scores a skin lesion photo with the patient's details and suggests how soon to refer; the clinician decides. Two buttons. Sky only; `index.html` keeps its own copy.
- **Result card:** a mounted card at the lower right of the painting holds the real case (ISIC_5700648, biopsy-confirmed melanoma in situ): the model's cobalt map of the photo (never the photo itself, so no lesion shows on first load), a Photo only / With patient details switch, three brush bars and a seal verdict. On arrival it plays once: photo only (6, 18, 75, Refer for review), then with the details (82, 17, 2, Refer urgently), the numbers counting and the seal stamping. The switch replays either state. Real outputs only; the card says so.
- **Logo:** a cobalt seal: a disc with a thin white lens ring, a white sun and three cloud bands (`img/sky/mark.svg`, inline in the header, footer and intro). Wordmark `nevio` at 500, tracked tight.
- **Animation:** big figures count up the first time they are seen (site score, the +8.4, the facts); prints, objects, the medallion and team photos tilt a few degrees toward the pointer. The case readout and body sites follow the same system (a mounted card, ink-drop checks, glazed number tiles, a seal verdict, the figures on a porcelain plate).

## Revision 6: every surface is sky or art

Jason, Dec 20, 2026: too much white; not snippets of art; every surface should be clouds or art, as Hermès does; a skyscape hero, maybe an Asian landscape in blue and white with speed lines and duotone; scrolling with momentum; more animation; charts, text and boxes in the theme; use the galleries (Godly, Minimal Gallery, On Display) more.

- **Hero:** Shen Zhou's *The Thousand Acres of Clouds* (after 1490), full bleed in cobalt and white. The lens is a real magnifier: it shows the same painting at twice the size under it. Focus lines converge on it. Room I is now ink painting; Boudin moved to the band before the pilot steps (Room XI, oil painting).
- **Sky:** the page's sky is at full strength (`#7A9FD7` to `#F4F8FE`), one tall strip with no seams. Sections have no hairlines between them.
- **Walls:** six rooms carry their work across the whole section, printed in the sky's own tones so it is never darker than the sky (`wall-*.webp`; specimens, patient network, the visit, evidence, layers, pilot). The image is sticky, so the room's art stays behind you as you scroll through it. Text on a wall gets a mist halo.
- **Ink on sky:** outside paper, all text is set in ink (`--ink-2` and `--ink-3` are near ink); on paper cards the three inks return. Ink on the darkest sky is 5:1.
- **Paper cards:** white with grain, a hairline, a soft shadow onto the sky, and an inner mat line 9 px in (`outline-offset: -9px`), like a mounted print. From the galleries: product cards floating on full-bleed landscapes (Godly's Solidroad, Deck).
- **Data in ink:** bars are dry-brush strokes (`img/sky/brush.webp` mask), filled dots are ink drops (`img/sky/blot.webp`), hollow dots stay thin rings. Big figures are set at weight 400 and gallery scale (up to 188 px), after On Display's oversized type.
- **Buttons are sky:** the cobalt button is a strip of deep watercolor cloud, the ghost button pale cloud; the clouds drift across under the pointer. The header is frosted glass.
- **Motion:** scrolling is the browser's own (the momentum glide, the fast-scroll speed lines, and the drifting sky were removed on Dec 22, 2026 because they made the page lag); art unrolls top to bottom the first time it is seen; headings rise word by word. All off under reduced motion, and nothing moves on its own.

## The museum of blue (revision 5)

Jason, Dec 20, 2026: "make us unique, I don't want to look 1 to 1 with Hermès ... what if each section is a different style of art?" So the page is a walk through a museum where every room is a different tradition, and every tradition is blue: some were made blue (cobalt glaze, cyanotype, jasper), the rest are printed here in the page's cobalt. The UI stays one system; only the art changes from room to room.

| Room | Section | Tradition | Work |
| --- | --- | --- | --- |
| I | Hero | Ink painting | Shen Zhou, The Thousand Acres of Clouds, after 1490 (cobalt; the lens magnifies it) |
| II | Specimens | Cyanotype | Anna Atkins, Scolopendrium Vulgare, 1852 to 1854 (as made) |
| III | The case | Dermoscopy | The case photo itself: the clinic's own medium |
| IV | Body sites | Star atlas | Ursa Major, Urania's Mirror, 1824 |
| V | Patient network | Jasperware | Wedgwood, Hygieia medallion (as made) |
| VI | A normal visit | Woodblock print | Hiroshige, Night Rain at the Azuma Shrine (band, cobalt) |
| VII | Privacy | Engraving | Hooke's microscope, 1665 |
| VIII | Evidence | Italian prints and drawings | Domenico Tiepolo's cupids (band); the Tarocchi Urania |
| IX | Layer by layer | Iznik tile | Wall Tiles, Iznik, 1600s (as made) |
| X | Team | Photograph | Marville, Sky Study, Paris (band) |
| XI | Pilot steps | Oil painting | Boudin, Seascape with Open Sky (band); Galileo's moon phases |
| XII | Pilot form | Book engraving | Hevelius, Selenographia, 1647 |
| XIII | Questions | Porcelain | Plate with Isle of the Immortals, Jingdezhen, 1723 to 1735 (as made) |

- Every caption opens with its room and medium (`.medium`, 12 px, 500, `--cobalt-deep`), then the museum label.
- Objects kept as made (cyanotype, tile, porcelain, jasper) keep their own color and get a soft shadow, as things hung on a wall. Prints and paintings are printed in cobalt.
- The room sign (`#room-sign`) is set vertically in the left margin on screens 1200 px and wider: the room numeral in cobalt, a hairline, the medium. It changes as each section crosses the middle of the screen, appears after the first screen, and hides over the footer. Sections and bands carry `data-room` and `data-medium`.
- A new room takes a new tradition, not a second work in one already shown.

## What changed in revision 4

- The hero is a lens over two paintings: Boudin's sky, and Ferretti's ceiling beneath it. The headline is larger.
- Every section sits on one continuous sky of cloud studies and paper grain instead of white.
- New pieces: Ferretti's ceiling sketch, the Wedgwood Cupid and Psyche plaque and the Tarocchi Urania. The moon photograph, the Turner footer layer and the footer crescent are gone.
- `--ink-2` and `--ink-3` are darker so captions keep 4.5:1 over the clouds.

## What changed from v2 ("Sky")

- Night mode is gone. The page is day only, so the theme toggle is gone too.
- The starfield background canvas is gone. Stars stay only in the footer wordmark.
- Museum paintings replace most of the line art as the main visuals.
- The model's screens went from navy to paper.
- The triage review color went from amber to sea teal.
