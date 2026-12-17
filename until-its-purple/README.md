# UNTIL IT'S PURPLE — launch kit

Promotional art and copy for **Until It's Purple**, a webtoon inspired by
Crush Counter.

**Status: coming soon.** Nothing in this kit says the comic is available yet.
Every CTA reads “coming soon” on purpose. When Episode 01 goes live, swap those
lines (see [Launch-day switch](#launch-day-switch)).

![cover](assets/cover-until-its-purple.png)

---

## What's in the box

| File | Size | Where to use it |
| --- | --- | --- |
| `assets/cover-until-its-purple.png` | 1080 × 1920 | Story / Reel end card / vertical cover |
| `assets/cover-square.png` | 1080 × 1080 | Webtoon Canvas thumbnail / IG feed |
| `assets/card-hook.png` | 1080 × 1350 | Carousel slide 1 / teaser post |
| `assets/card-lore.png` | 1080 × 1350 | Carousel slide 2 / “four colors” explainer |
| `assets/card-quote.png` | 1080 × 1350 | Quote post / story |
| `assets/card-launch.png` | 1080 × 1350 | Launch announcement / pinned post |

All copy — logline, Webtoon description, captions, Reel script, X thread,
hashtags, alt text — is in **[PROMO.md](PROMO.md)**.

Open **[preview.html](preview.html)** to see everything on one page.

---

## The pitch

> Nia has sent the same anonymous heart every Friday for 412 days. When it
> finally turns purple, it isn't from the boy she's been waiting for — it's from
> a username she invented.

The four crush-counter colors drive the whole campaign:

| Color | Meaning |
| --- | --- |
| 💜 Purple | Mutual. They chose you back. |
| 💚 Green | Competition. Someone got there first. |
| ❤️ Red | A secret admirer. |
| 💛 Yellow | The username doesn't exist. |

---

## Re-render

Requires Chrome and PowerShell (Windows).

```powershell
cd until-its-purple
powershell -ExecutionPolicy Bypass -File .\render.ps1
```

The script writes all six PNGs into `assets/` and prints their dimensions.
If Chrome lives somewhere else, edit `$chrome` at the top of `render.ps1`.

---

## Edit the kit

| File | Controls |
| --- | --- |
| `src/theme.css` | Palette, fonts, shared title styles |
| `src/cover.html` | Vertical cover copy, episode number, handle |
| `src/cover-square.html` | Square thumbnail layout |
| `src/card.html` | All four social cards (copy lives in the `cards` object) |
| `src/cards.css` | Social card layout |
| `src/art.svg` | The illustration: heart moon, city, two silhouettes |

Each HTML file is a fixed-size stage. Text is real HTML, so you can edit it
without any design software. Re-render after changes.

---

## Swap the characters

The two figures in `src/art.svg` are **placeholder silhouettes**, not final
character art. They're there to establish the mood and can be replaced without
touching the layout:

1. Open `src/art.svg`.
2. Find the blocks marked `LEFT FIGURE` and `RIGHT FIGURE`.
3. Replace or redraw those `<g>` groups.
4. Keep the `0 0 1080 1050` viewBox so every asset stays aligned.

If you have a finished illustration, you can drop it in as `art.svg` at the same
viewBox and re-render. The cover, square, and launch card all use that one file.

---

## Launch-day switch

Search the `src/` folder for these strings and replace them when the comic is
actually readable:

| Now | On launch day |
| --- | --- |
| `Coming Soon` | `Out Now` |
| `coming soon to Webtoon Canvas` | `read on Webtoon Canvas` |
| `Coming soon to Webtoon Canvas` | `Read on Webtoon Canvas` |

Then:

1. Re-run `render.ps1`.
2. Update `PROMO.md` captions from “coming soon” to “out now”.
3. Replace `[link]` and `[add on launch day]` with the real URL.
4. Replace `@yourhandle` everywhere.

---

## Notes

- **Webtoon thumbnail:** `cover-square.png` is 1080 × 1080, the standard Canvas
  thumbnail ratio. The vertical 1080 × 1920 file is for social, not the series
  listing.
- **Safe areas:** the vertical cover keeps the centre clear of TikTok/IG UI
  overlays and puts the credits in a solid bottom band.
- **Fonts:** Fraunces + Plus Jakarta Sans, both SIL Open Font License. Files are
  in `fonts/`, so the kit renders offline.
- **No stock photos:** everything is vector/CSS, so it stays sharp at any size.
- **Tone:** the campaign is a teaser. It explains the four colors, withholds the
  identity of @someday, and never reveals the Episode 01 twist.
