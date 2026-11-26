# How close is the mix on screen to the real paint?

Each Benjamin Moore paint here is described by what is in the can: a Regal Select Matte base plus Gennex colorants. Pouring paints together pools those ingredients, and the colour of the pool is worked out with the same light-scattering physics that paint companies use for colour matching (two-constant Kubelka–Munk with a surface correction, over 31 wavelengths). Almost nothing measured about real Benjamin Moore mixes has been published, so the evidence below is pieced together from what has been. It shows what each piece says and how far to trust it. [EXP: 2027-02-26]

**What the numbers mean.** Differences are given in ΔE (CIE 2000). Below 1, most people cannot tell two swatches apart side by side. Around 2, a careful eye sees it side by side. Around 5 and up, they look like different paints. [EXP: 2027-02-26]

## The short version

- **Real Benjamin Moore formulas:** only 7 real formulas for catalogue colours could be found in published sources. With colorant strengths fitted to the others, the colour worked out from each formula lands a median of 4.1 away from Benjamin Moore's published colour, and 15.0 at worst. This is the only test against real Benjamin Moore paint, and it is small. [EXP: 2027-02-26]
- **The physics on real mixtures:** on 27 measured mixtures of artist acrylics, the predictions land a median of 1.8 away; 1.5 for mixtures containing white, 3.2 for strong colours mixed without white. [EXP: 2027-02-26]
- **Not knowing the real recipes:** mixed half and half with White Dove, half of the catalogue paints could land more than 3.2 away from what the page shows if their real recipe is a different plausible one, and one in ten more than 11.1. Most of that comes from not knowing which base each paint is made in. Where the base is known, the figures fall to 0.5 and 3.5. [EXP: 2027-02-26]
- **The limit of the evidence:** Benjamin Moore's own on-screen colours and its light reflectance values disagree with each other by a median of 0.9 in lightness, so differences much below 1 cannot be checked at all. Your screen adds its own error on top. [EXP: 2027-02-26]

## 1. Real Benjamin Moore formulas

Benjamin Moore's COLORx manual, written for its dealers, shows six real catalogue formulas in its screenshots. A homeowners' association colour list gives one more (HC-184). These seven are the only real formulas for catalogue colours that could be found in published sources. Each was scored twice against the colour Benjamin Moore publishes for that paint. [EXP: 2027-02-26]

- **Safety sheets alone:** colorant strengths come from the middle of each ingredient range on Benjamin Moore's safety sheets, with no real formula used anywhere. Median 9.0, worst 17.7. That is clearly visible, so the strengths were then fitted to real formulas. [EXP: 2027-02-26]
- **Strengths fitted to the other formulas:** each colour's formulas were set aside, the colorant strengths were fitted to the rest, and only then were the set-aside formulas worked out. Median 4.1, worst 15.0. The page uses strengths fitted to all seven: black ×0.41, oxide red ×3.68, oxide yellow ×2.01, phthalo blue ×0.65, phthalo green ×0.61, white ×0.99, magenta ×2.23, orange ×1.01, organic red ×1.80, organic yellow ×1.24 (× the safety-sheet estimate). [EXP: 2027-02-26]

| Paint | Product and base | Formula (oz x 32nds) | Published | Safety sheets | ΔE | Fitted to others | ΔE |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Tarrytown Green HC-134 (General) | Aura Exterior Flat (629), 629-4X | Y3 5x6, S1 3x1, W1 1x21, B1 4x13 | #415752 | #204347 | 9.0 | #1A5656 | 8.0 |
| Tarrytown Green HC-134 (Vinyl Select) | Aura Exterior Flat (629), 629-4X | Y3 2x18, W1 1x0, M1 3x24, G1 7x8 | #415752 | #006257 | 11.7 | #325453 | 4.1 |
| Lilac Pink 2074-40 | Aura Interior Eggshell (524), 524-2X | W1 0x8, M1 7x3, R2 0x10, G1 0x11 | #C280B4 | #C0A5C8 | 11.5 | #C692C0 | 4.9 |
| Truffle AF-130 | Aura Interior Matte (522), 522-2X | Y3 4x4, S1 0x24, W1 3x0, M1 0x23 | #C6B097 | #B2ADA6 | 8.8 | #C8B6A7 | 4.1 |
| Vivid Peach 025 | Aura Interior Matte (522), 522-1X | Y2 0x9.75, O1 0x6.375, R3 0x5.375 | #F1B7A4 | #F1CBB5 | 7.2 | #E4B2A4 | 2.7 |
| Mascarpone AF-20 | Color Samples (127), 127-1X | Y3 0x0.1875, Y2 0x0.25, S2 0x1, R1 0x0.125 | #F8F7E8 | #ECECE4 | 3.9 | #F1EEE3 | 2.9 |
| Cottage Red HC-184 | Regal Select Exterior Moorglo soft gloss (W096), W096-4X | S1 1x8, W1 0x6, R2 1x6, R3 0x13 | #662A25 | #3F3737 | 17.7 | #4B3D3C | 15.0 |

Seven formulas are too few for a reliable typical figure or a 90th percentile, so every case is listed. Most strengths rest on one or two formulas. Y1 appears in none of them, so **Y1 is unmeasured**. None is in Regal Select Matte, the line the page uses, so **the Regal Select Matte bases are unmeasured**. The formulas date from 2007 to 2012 and may have been revised since. HC-184 is the worst in both scorings. Its list does not say what can size the formula is for (it was read as a gallon, COLORx's default), and nothing published can show whether the formula, its can size or the description of the colorants is at fault. [EXP: 2027-02-26]

What this tests: how well the colorants are described, which matters for which base the page assumes and for how strongly deep paints tint. It matters less for mixing catalogue paints, because each of their recipes is fitted to the published colour. [EXP: 2027-02-26]

The two real formulas for Tarrytown Green HC-134 are a natural check. Benjamin Moore makes the same published colour two different ways, so a perfect description would work them out to the same colour. With safety-sheet strengths they come out 14.7 apart. With strengths fitted to the other formulas they come out 4.6 apart, and 5.2 apart when each is mixed half and half with White Dove. How far apart the two real mixes would land is unknown. [EXP: 2027-02-26]

## 2. The physics on measured mixtures of real paint

Yoshio Okumura's 2005 RIT thesis measured 27 mixtures of three Golden artist acrylics (Hansa Yellow Opaque, Pyrrole Red, Ultramarine Blue), two at a time, with and without titanium white, along with each paint's tints in white. For this test, the paint descriptions were fitted **only** from the tint measurements and Golden's published spectra. The method was then fixed, and the 27 mixtures were predicted once and compared with the measurements. [EXP: 2027-02-26]

| | Median | 9 in 10 within | Worst |
| --- | --- | --- | --- |
| All 27 mixtures | 1.8 | 9.0 | 10.2 |
| 18 mixtures with white | 1.5 | 3.5 | 4.2 |
| 9 mixtures without white | 3.2 | 10.2 | 10.2 |
| The thesis's own predictions, which used full measured spectra | 1.4 | 6.1 | 8.5 |

[EXP: 2027-02-26]

The worst cases are blue and yellow mixed without white. The thesis traces these to the yellow being slightly see-through in its test films, and its own predictions fail on the same mixtures. Held-out tints, meaning single paints in white at strengths left out of the fit, come out with a median of 0.6 and a worst of 2.5 (104 tints). These are artist acrylics, not Benjamin Moore paint. They show how well this physics and this kind of data predict real mixing, not how well Benjamin Moore's colorants are described. [EXP: 2027-02-26]

| Mixture | Measured | Predicted | ΔE | Thesis ΔE |
| --- | --- | --- | --- | --- |
| Blue + Yellow (3:1) with 0% white | #32503C | #4C5240 | 9.0 | 6.1 |
| Blue + Yellow (1:1) with 0% white | #416839 | #666A3C | 10.2 | 8.5 |
| Blue + Yellow (1:3) with 0% white | #658530 | #878434 | 9.6 | 7.9 |
| Yellow + Red (3:1) with 0% white | #D65B2F | #E35A31 | 2.7 | 4.2 |
| Yellow + Red (1:1) with 0% white | #CD4133 | #D84334 | 2.4 | 3.1 |
| Yellow + Red (1:3) with 0% white | #C73232 | #CE3635 | 1.8 | 1.5 |
| Red + Blue (3:1) with 0% white | #703735 | #6A3C3B | 2.8 | 2.2 |
| Red + Blue (1:1) with 0% white | #553837 | #513C3C | 3.2 | 3.3 |
| Red + Blue (1:3) with 0% white | #423738 | #403B3D | 3.3 | 3.2 |
| Blue + Yellow (1:1) with 20% white | #658353 | #748354 | 4.2 | 3.6 |
| Yellow + Red (1:1) with 20% white | #D65647 | #DE5545 | 1.5 | 1.7 |
| Red + Blue (1:1) with 20% white | #6F4E5C | #69515F | 3.5 | 1.0 |
| Blue + Yellow (1:1) with 40% white | #7D9669 | #839668 | 1.8 | 1.5 |
| Yellow + Red (1:1) with 40% white | #DD695A | #E36656 | 1.4 | 0.9 |
| Red + Blue (1:1) with 40% white | #836478 | #7D6578 | 2.5 | 1.0 |
| Blue + Yellow (1:1) with 60% white | #93A87E | #96A97C | 1.1 | 0.9 |
| Yellow + Red (1:1) with 60% white | #E47D6F | #E97B6B | 1.3 | 0.4 |
| Red + Blue (1:1) with 60% white | #98798E | #91798E | 2.3 | 0.8 |
| Blue + Yellow (1:1) with 80% white | #ABBC9B | #ABBE97 | 1.3 | 0.7 |
| Yellow + Red (1:1) with 80% white | #EB9B8B | #EF9787 | 1.3 | 0.4 |
| Red + Blue (1:1) with 80% white | #AF95AB | #AA95AA | 1.6 | 0.7 |
| Blue + Yellow (3:1) with 50% white | #75948B | #789488 | 1.5 | 1.0 |
| Blue + Yellow (1:3) with 50% white | #A1AE63 | #A6AF63 | 1.3 | 1.4 |
| Yellow + Red (3:1) with 50% white | #E7875F | #ED855B | 1.4 | 1.5 |
| Yellow + Red (1:3) with 50% white | #DC6467 | #E16465 | 1.4 | 0.3 |
| Red + Blue (3:1) with 50% white | #A36575 | #9D6676 | 1.6 | 0.5 |
| Red + Blue (1:3) with 50% white | #7C7999 | #747997 | 3.4 | 1.2 |

The measured colours were read from the thesis's vector figure 27. The reading reproduces the thesis's published errors to within 0.01: its mean of 2.21 (here 2.21) and the six worst cases it names, 8.48 down to 3.28. [EXP: 2027-02-26]

## 3. What not knowing the real recipes costs

Benjamin Moore does not publish recipes, so each catalogue paint gets one worked out to reproduce its published colour in its base. It is built the way the Gennex guidelines say real ones are: up to three colorants plus white, preferring oxides and black. Other plausible recipes give the same colour in the can but can mix differently. For every catalogue paint the page kept up to eight plausible recipes. For deep-base paints it also kept recipes with more or less total colorant, across the range seen in real deep-base formulas. Where the base was worked out rather than read from a product page, it also kept the recipe in the next base up or down, since that check gets the base wrong about 41% of the time. It then measured how far each mix could move from what the page shows. This is a measurement of the model against itself, not against real paint. [EXP: 2027-02-26]

| Mixed half and half with | Half of paints could move more than | One in ten more than | Same, if the base were known | Base 1 paints (median) | Base 4 paints (median) |
| --- | --- | --- | --- | --- | --- |
| White Dove OC-17 | 3.2 | 11.1 | 0.5 and 3.5 | 2.3 | 11.1 |
| Hale Navy HC-154 | 6.1 | 7.6 | 0.4 and 2.7 | 6.7 | 5.1 |

[EXP: 2027-02-26]

Two things drive this. How strongly a deep paint tints depends on how much colorant is really in it, which is not published. A light paint's covering power depends on which base it is made in, and that is known for only 39 catalogue records. [EXP: 2027-02-26]

## 4. The limit of the evidence

Across all 4068 published colours, Benjamin Moore's on-screen colour and its light reflectance value (LRV) disagree by a median of 0.9 in lightness (L*). One in ten disagree by more than 2.3. The gap is systematic: dark colours are shown a median of 3.6 darker on screen than their LRV says, light ones 0.8 lighter. This is what you would expect if the on-screen colours leave out the shine off the paint's surface and the LRVs include it. The page matches the on-screen colours. Working the page's recipes back to LRVs with the shine included gives a median gap of 1.6 in lightness, against 0.9 between Benjamin Moore's own two figures. 125 colours have a red, green or blue value at its limit (0 or 255), which means the true colour is more vivid than a screen can show. [EXP: 2027-02-26]

## Also checked

- **Catalogue colours reproduced:** 3560 of 3591 distinct colours get a recipe within 1 of their published colour (median 0.00). 31 cannot be matched that closely; the worst are Rocky Mountain Sky 2066-40 (2.1), True Blue 2066-50 (1.9), Lemon Glow 2025-60 (1.3). [EXP: 2027-02-26]
- **Which base each paint is made in:** 39 catalogue records take their base from Benjamin Moore's product pages. The rest are worked out as the base with the most white that can reach the colour with a normal amount of colorant. Checked blind against the 39 product pages, the worked-out base is right 23 times and one base off 16 times (15 lighter, 1 darker). [EXP: 2027-02-26]
- **Your screen:** an uncalibrated screen can easily be several ΔE off. Everything above compares numbers, not what your screen shows. [EXP: 2027-02-26]

## What was used

| Source | Where | Retrieved |
| --- | --- | --- |
| Benjamin Moore colour catalogue snapshot (4,068 records from api.benjaminmoore.io, taken 2026-11-05 by the Undertone project) | https://github.com/josh-williams/undertone/tree/c45af850be6e838cfe9fa8bf6c30db6530ab7677/data/benjamin-moore | 2026-11-26 |
| Okumura, Y. (2005). Developing a spectral and colorimetric database of artist paint materials. MS thesis, Rochester Institute of Technology | https://repository.rit.edu/theses/4892 | 2026-11-26 |
| Golden Artist Colors heavy-body acrylic reflectance spectra, 10 mil drawdowns over white (via realtimerendering.com) | https://www.realtimerendering.com/golden.html | 2026-11-26 |
| Benjamin Moore safety data sheets for the 13 Gennex colorants and the bases above | media.benjaminmoore.com/WebServices/prod/assets/production/datasheets/ | 2026-11-26 |
| Benjamin Moore, Best Practices for Retail Color Matching with the Gennex system (2010) | https://media.benjaminmoore.com/RetailServices/prod/colorx/BestPrac_RetColMat_WB_ENG.pdf | 2026-11-26 |
| Benjamin Moore, Moore's COLORx manual (six real formulas in its screenshots) | https://media.benjaminmoore.com/RetailServices/prod/colorx/COLORx.pdf | 2026-11-26 |
| Bristol View Homeowners Association colour list (one real formula, HC-184) | https://bristolview.org/paint-colors.shtml | 2026-11-26 |
| Garaga garage-door Gennex formulas (how deep-base formulas are built; no colour data) | https://cmsgaraga.garaga.com/FAQ/BenjaminMooreCodes_ENG.pdf | 2026-11-26 |
| Benjamin Moore product pages for 39 Regal Select Matte colours (which base each is made in) | benjaminmoore.com/en-us/product/… | 2026-11-26 |
| CIE 1931 2° observer and illuminant D65 tables (via the colour-science package) | https://www.colour-science.org | 2026-11-26 |

[EXP: 2027-02-26]

## What is grounded and what is estimated

Grounded in published information: [EXP: 2027-02-26]

- the physics (Kubelka–Munk with Saunderson's surface correction, CIE colorimetry); [EXP: 2027-02-26]
- which pigments are in B1, G1, R1, R3, S1, S2, W1 and Y3, and the ranges of how much, from Benjamin Moore's safety sheets; [EXP: 2027-02-26]
- how much titanium white and filler each base contains, from its safety sheet; [EXP: 2027-02-26]
- the published colour and LRV of every catalogue paint; [EXP: 2027-02-26]
- 39 catalogue records' bases (from product pages), the seven real formulas, and Benjamin Moore's rules for building formulas; [EXP: 2027-02-26]
- the spectral shapes of the pigments, from RIT's measured tints and Golden's measured spectra of acrylics made with the same pigment types. [EXP: 2027-02-26]

Estimated: [EXP: 2027-02-26]

- the undisclosed organic pigments, chosen as whichever candidate lets the most catalogue colours be made: M1 as PR122, O1 as PO48, R2 as PR112, Y2 as PY74, Y1 as PY74; the phthalo blue in B1 is taken as PB15:4; [EXP: 2027-02-26]
- colorant strengths: they start from the middle of each safety-sheet range and assumed pigment loadings for the artist paints the spectra came from, then are fitted to the seven real formulas; [EXP: 2027-02-26]
- how much the fillers scatter light, and how much shine the on-screen colours include (none); [EXP: 2027-02-26]
- every catalogue recipe, and the base of every paint without a product page; [EXP: 2027-02-26]
- one product line (Regal Select Matte), one sheen, and a film thick enough to hide what is underneath. [EXP: 2027-02-26]

Colorants as modelled: B1 Thalo Blue: PB15:4; G1 Thalo Green: PG7 + PG36; M1 Magenta: PR122; O1 Orange: PO48; R1 Red Toner: PR101; R2 Organic Red: PR112; R3 Oxide Red: PR101; S1 Black: PBk7; S2 Gray: PBk7; W1 White: PW6; Y1 Organic Yellow (exterior): PY74; Y2 Organic Yellow (interior): PY74; Y3 Oxide Yellow: PY42. [EXP: 2027-02-26]

## Weak spots, plainly

- No mixture of real Benjamin Moore paint has ever been measured for this. The physics test uses artist acrylics. [EXP: 2027-02-26]
- Only seven real formulas, none in Regal Select Matte. They are dated 2007 to 2012, so the colours may have been reformulated since. [EXP: 2027-02-26]
- Benjamin Moore's undisclosed pigments are guesses that fit the catalogue, not facts. [EXP: 2027-02-26]
- Golden's spectra are single coats of full-strength paint, and for strong pigments the deepest absorption is lost in the surface shine. The fit fills that in from the tints. [EXP: 2027-02-26]
- The physics test's own worst case, strong blue and yellow without white, is 10.2. Deep mixes without white deserve the least trust. [EXP: 2027-02-26]

## What would make this stronger, cheapest first

1. The base each paint is made in. Benjamin Moore shows it on every colour's product page and on every can label (for example N548-4X). It was gathered here for only 39 colours, and it is the biggest single source of uncertainty in mixes. Adding more to `product_page_bases` in `pipeline/facts.json` shrinks it directly. [EXP: 2027-02-26]
2. More real formulas for catalogue colours, ideally in Regal Select Matte: a Benjamin Moore dealer can print any of them, and a can label shows one. Each one becomes both a test case and more data for the colorant strengths. They can be added to `pipeline/facts.json`, and everything here is rebuilt from them. [EXP: 2027-02-26]
3. A handheld colour meter reading of a few real mixes of Benjamin Moore paint, the only direct test of mixing. [EXP: 2027-02-26]
4. RIT's measured spectra for the same pigments, which need the lab's permission. These would replace the spectral shapes estimated from Golden's data. [EXP: 2027-02-26]

## How this was made

Everything above is produced by `make` in this folder. It downloads the sources (checked against fixed checksums), fits the paint descriptions, fits colorant strengths to the real formulas in `pipeline/facts.json`, works out the catalogue recipes, and writes this account with these numbers. The physics is one file, `app/physics.js`, used both by the page and by the scripts that produced these figures. [EXP: 2027-02-26]
