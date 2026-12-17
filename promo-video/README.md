# Crush Counter — November promo

Announcement video for the November 2026 redesign, built with Remotion.
Everything is code: change a line, re-render, no editor required.

## Outputs

| File | Size | Use |
| --- | --- | --- |
| `out/november-promo.mp4` | 1080×1920, 25s, 30fps | Reels / TikTok / Shorts / Stories |
| `out/november-promo-poster.png` | 1080×1080 | Square feed post / thumbnail |
| `out/november-teaser.mp4` | 1080×1920, 7s | Short teaser (previous cut) |
| `out/november-square.png` | 1080×1080 | Teaser still |
| `out/november-story.png` | 1080×1920 | Teaser still |

## Structure (25s)

| Time | Scene | Beat |
| --- | --- | --- |
| 0:00–0:03 | Cold open | "EVERY HEART. EVERY CRUSH. EVERYTHING." |
| 0:03–0:09 | Reveal | Logo ring draws, "a new look" |
| 0:09–0:15 | What's changing | Fresh face · redesigned screens · Living Flag |
| 0:15–0:20 | Same energy | "SAME APP. NEW ENERGY." |
| 0:20–0:25 | End card | "NOVEMBER 2026" + notifications CTA |

## Render

```powershell
cd promo-video
npm install
npm run render:promo        # vertical video
npm run still:promo-poster  # square poster
```

Both scripts point at `C:\Program Files\Google\Chrome\Application\chrome.exe`.
If Chrome lives elsewhere, update the `--browser-executable` flag in
`package.json`.

## Editing

- **Date/copy** — the strings live in `src/promo/NovemberPromo.jsx`
  (`STATEMENTS`, `CARDS`, and the `November` scene). The poster copy is in
  `NovemberPoster` at the bottom of the same file.
- **Timing** — scene lengths are the `durationInFrames` props on
  `<Series.Sequence>` in `NovemberPromo`. The composition total in
  `src/Root.jsx` must match the sum (currently 750 frames).
- **Brand** — colors and the `GRAD` gradient are at the top of the file.
  Fonts are self-hosted in `public/fonts` and loaded by
  `src/teaser/fonts.js`; the logo is drawn by `src/teaser/CrushMark.jsx`
  from `resources/logo-mark.svg`.

## Notes

- The render is silent. Drop a music bed in with any editor, or add
  `staticFile('audio/track.mp3')` + `<Audio src=... />` in
  `NovemberPromo` and re-render.
- Portrait layout keeps the centre 1080×1400 clear of the edges, so
  TikTok/Instagram UI overlays don't cover the text.
