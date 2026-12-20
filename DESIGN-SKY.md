# Nevio design system v3: "Open sky"

Jason, Dec 20, 2026: make Nevio look cultured and artistic (Nous Research's clouds and classical art as the reference), lighter ("things are too dark"), with no orange, and as a complete design system rather than a color change. This file is that system. It is built into `sky.html` by `python3 tools/sky/build.py`; `index.html` stays live until Jason says to switch.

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
| `--ink-2` | #4A5877 | Secondary text |
| `--ink-3` | #6F7D9C | Labels, captions |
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

1. **Skies, full bleed.** Boudin's open sky in the hero, kept close to its own color. Bands between chapters: two anonymous cloud studies and Domenico Tiepolo's cupids in the clouds, recolored cobalt on white. Marville's photograph of the Paris sky in cobalt duotone. Each band fades into paper at its top and bottom and carries a label at its lower right.
2. **Relief and photographs, in medallions.** Wedgwood's Hygieia medallion, in its own blue and white, under the patient network heading. The moon photographed by Loewy in 1896, in the hero lens.
3. **Engraved plates, in cobalt.** Hooke's cork cells and microscope, Gray's skin section, Ursa Major, Hevelius's sky and Galileo's moon phases. Each is printed as a mask in `--cobalt` and placed under a chapter's heading with its caption.

Sources are the Cleveland Museum of Art and the Art Institute of Chicago open access collections (CC0), and Wikimedia Commons (public domain). All are credited in the footer. Find more with their APIs (`openaccess-api.clevelandart.org`, `api.artic.edu`); the environment allows both.

## Components

- **Buttons:** cobalt fill with white text; the ghost button is paper with a hairline. 50 px tall with a 2 px radius.
- **Panels:** paper with a 22% hairline. No shadows.
- **Data:** bars are 4 to 6 px tall on a sky track, and the figure that matters is drawn in cobalt. Dot grids use cobalt for Nevio and jasper for the others. Big figures are set at weight 400 in cobalt.
- **Photos:** team and event photos are a cobalt-on-paper duotone (SVG filter `#duo-day`) and show true color under the pointer or mid-screen on touch.
- **Labels:** `.label`, 13 px in `--ink-3`, with the title in `--ink-2`.
- **Footer:** a pale sky gradient with Turner's clouds on blue paper at 28%, the wordmark set in white stars, and the crescent moon in cobalt.

## What changed from v2 ("Sky")

- Night mode is gone. The page is day only, so the theme toggle is gone too.
- The starfield background canvas is gone. Stars stay only in the footer wordmark.
- Museum paintings replace most of the line art as the main visuals.
- The model's screens went from navy to paper.
- The triage review color went from amber to sea teal.
