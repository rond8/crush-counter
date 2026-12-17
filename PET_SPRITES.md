# Pet sprites — bring your own artwork

The pet system is already wired for custom art. Upload a sprite and the app
uses it everywhere (habitat, dashboard widget, switcher, adoption reveal and
memorial). If a file is missing, the built-in animated sprite sheet is shown
instead, so nothing ever breaks while you work one species at a time.

---

## 1. Where sprites live

Sprites are served from the public `game-assets` bucket:

```
https://ifhtaieggnvoaeuecuxd.supabase.co/storage/v1/object/public/game-assets/pets/custom/<name>
```

The app tries these in order for every pet:

1. `<species>.gif` / `<species>_sick.gif` / `<species>_dead.gif`
2. `<species>.png` / `<species>_sick.png` / `<species>_dead.png`
3. Built-in animated sprite sheet (ships with the app, works offline)

That means you can ship a single GIF, or a PNG first and upgrade it to a GIF
later. Mixing formats between species is fine.

> Custom art lives in `pets/custom/` on purpose. The older static PNGs in
> `pets/` are ignored, so the built-in animated sprite sheet shows until you
> upload your own sprite to `pets/custom/`.

### Built-in artwork

The six default pets come from this sheet:

```
https://res.cloudinary.com/oogjnepp/image/upload/v1793445402/pet_sprites_transparent.png
```

It has one row per species (cat, dog, chick, dragon, bunny, wolf) and three
states per row (IDLE, SICK, DIED), with three frames per state. Those frames
were cut into 18 three-frame strips stored in `src/assets/pets/`:

```
src/assets/pets/dog-idle.png     src/assets/pets/dog-sick.png     src/assets/pets/dog-dead.png
src/assets/pets/cat-idle.png     src/assets/pets/cat-sick.png     src/assets/pets/cat-dead.png
src/assets/pets/bunny-idle.png   src/assets/pets/bunny-sick.png   src/assets/pets/bunny-dead.png
src/assets/pets/dragon-idle.png  src/assets/pets/dragon-sick.png  src/assets/pets/dragon-dead.png
src/assets/pets/chick-idle.png   src/assets/pets/chick-sick.png   src/assets/pets/chick-dead.png
src/assets/pets/wolf-idle.png    src/assets/pets/wolf-sick.png    src/assets/pets/wolf-dead.png
```

Each strip is three 216 × 216 cells side by side (648 × 216) and is played
with a CSS `steps()` flipbook. To change the built-in art, replace those files
— no component changes needed.

The wolf row had no breathing room between its dead poses, so its at-rest
strip repeats the clean seated frame three times instead of trying to cut the
merged blob apart.

### Feeding cut-in

Feeding uses a second sheet:

```
https://res.cloudinary.com/oogjnepp/image/upload/v1793447339/feeding_sprites_transparent.png
```

It was cut into six three-pose strips (`feed-<species>.png`): excited →
munching → content. Each pose is cropped tightly, so the three cells share a
strip height but have their own bounding box. `Pet.jsx` stores each strip's
cell aspect (`ratio`) and body-to-cell height (`body`); `Pet.css` uses those
values to scale the cut-in so the pet's body matches the habitat sprite.

### Exact file names (18 files)

| Species | Normal | Sick | At rest |
| ------- | ------ | ---- | ------- |
| dog     | `dog.gif` | `dog_sick.gif` | `dog_dead.gif` |
| cat     | `cat.gif` | `cat_sick.gif` | `cat_dead.gif` |
| bunny   | `bunny.gif` | `bunny_sick.gif` | `bunny_dead.gif` |
| dragon  | `dragon.gif` | `dragon_sick.gif` | `dragon_dead.gif` |
| chick   | `chick.gif` | `chick_sick.gif` | `chick_dead.gif` |
| wolf    | `wolf.gif` | `wolf_sick.gif` | `wolf_dead.gif` |

PNG equivalents (`dog.png`, `dog_sick.png`, …) work too.

Upload to **Supabase → Storage → `game-assets` → `pets/custom/`**.

---

## 2. Canvas rules (keep every pet consistent)

- **Size:** 512 × 512 px (1024 × 1024 is fine, but keep it square). Export at 512.
- **Background:** transparent. No floor, no shadow, no frame — the UI draws those.
- **Framing:** full body, centred, 6–8 % empty padding on all sides.
- **Baseline:** paws/feet sit on the same line in every sprite (≈ y 470 of 512)
  so pets don't jump around when you switch species or states.
- **Scale:** the head should occupy roughly the same area in all six species.
  Chibi proportions: oversized head, tiny body, short limbs.
- **Angle:** 3/4 front view, sitting, facing the viewer.
- **Outline:** thick, rounded, dark brown `#4A2A12`, 8–10 px at 512 px.
- **Colours:** flat fills with soft gradient shading. Blush `#FF8FA3` at ~50 %.
- **Eyes:** big glossy dark-brown ovals with two white highlights.
- **No text, no watermark, no UI elements.**

Palettes that match the current pets:

| Species | Body | Accent / inner ear | Belly |
| ------- | ---- | ------------------ | ----- |
| dog     | `#C8813E` | `#8C5524` | `#FFF6E9` |
| cat     | `#6E8AA8` | `#F2C6D0` | `#FFF6E9` |
| bunny   | `#F1E6F7` | `#FFC2D6` | `#FFFDFF` |
| dragon  | `#F2942B` | `#F8CE72` | `#FBE3A8` |
| chick   | `#FFD24A` | `#FF9E3D` | `#FFF1B8` |
| wolf    | `#8B93A8` | `#D7DCE8` | `#F4F6FB` |

---

## 3. Copy‑paste prompt (image generator)

Use the same prompt for every species and only change the **SUBJECT** line so
the style stays identical.

```text
Cute kawaii mobile-game pet sprite, SUBJECT, chibi proportions with an
oversized head and a tiny body, short rounded limbs, sitting in a friendly
3/4 front view facing the viewer. Thick rounded dark-brown outline (#4A2A12),
flat pastel colours with soft gradient shading, big glossy dark-brown eyes
with two white highlights, small smile, soft pink blush cheeks. Clean vector
illustration style, crisp edges, no texture, no grain. Full body visible,
centred, 8% empty padding, standing on an invisible baseline. Transparent
background, PNG, 512x512, isolated character, no shadow, no floor, no frame,
no text, no watermark.
```

Subject lines:

```text
SUBJECT = a happy puppy with floppy brown ears and a small wagging tail
SUBJECT = a calm blue-grey kitty with pointy ears, whiskers and a curled tail
SUBJECT = a soft lavender-white bunny with long upright ears and a cotton tail
SUBJECT = a chubby orange baby dragon with tiny horns, small bat wings and a spade-tipped tail
SUBJECT = a round golden chick with a tiny tuft, an orange beak and little wings
SUBJECT = a silver-grey wolf pup with fluffy cheek fur, pointed ears and a bushy tail
```

Negative prompt:

```text
photo, 3d render, realistic fur, harsh shadows, busy background, gradient
background, cropped head, cut-off paws, multiple characters, text, watermark,
extra limbs, human hands, creepy eyes, asymmetry, different art style
```

### State variants

Append one of these to the base prompt:

```text
STATE = healthy idle: bright colours, relaxed smile, eyes open
STATE = sick: slightly pale and desaturated, droopy ears, half-closed eyes,
        a small sweat drop, slouched posture, still cute and not distressing
STATE = at rest: gentle closed eyes (or small x eyes), soft grey-blue tint,
        small golden halo above the head, calm floating pose, respectful and
        sweet, no gore
```

---

## 4. Animated GIF prompts

### Option A — direct image-to-video / animated sprite tool

```text
Animate this exact character as a seamless idle loop for a mobile game pet.
Subtle breathing bob (2–3 px), one blink every ~4 seconds, ears twitch once,
tail wags gently, no camera movement, no scale change, transparent background,
loopable, 10 fps, 16 frames, character stays perfectly centred and identical
between frames.
```

### Option B — sprite sheet (best for pixel art or hand-drawn frames)

```text
A 2x2 sprite sheet of the same SUBJECT, four idle-animation frames of a
seamless loop, each frame exactly 512x512, identical character, identical
scale, identical camera angle and position, transparent background. Frame 1:
neutral. Frame 2: body raised 3 px, ears up. Frame 3: neutral, eyes closed
(blink). Frame 4: body lowered 2 px, tail shifted. Clean grid, no borders,
no labels, no shadows.
```

Frame guidance:

- Idle loop: 4–8 frames at 8–12 fps (0.6–1 s per loop).
- Blink: 1 frame every 3–5 s; don't blink every loop.
- Happy: 6–10 frames with a small hop.
- Keep the loop seam invisible: first and last frame should match.
- Keep each GIF under ~600 KB so mobile data stays reasonable. 512 px,
  12–16 frames and 128-colour palette usually lands around 150–400 KB.

---

## 5. Turn frames into a GIF

**ezgif.com** (no install): *Video to GIF* or *Upload → Split sprite sheet →
set delay 100 ms → Loop forever → Optimize → Save*.

**ffmpeg** (frame sequence → transparent GIF):

```bash
ffmpeg -framerate 10 -i frame_%02d.png \
  -vf "scale=512:512:flags=lanczos,split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=alpha_threshold=128" \
  -loop 0 dog.gif
```

**ffmpeg** (one PNG → gentle bob loop, quick placeholder):

```bash
ffmpeg -loop 1 -i dog.png -t 1.2 \
  -vf "scale=512:512,format=rgba,fade=in:st=0:d=0.01" -r 10 -loop 0 dog-idle.gif
```

Prefer WebP? The app currently looks for `.gif` then `.png`. Say the word and
it can try `.webp` as well.

---

## 6. Upload & cache

1. Supabase dashboard → Storage → `game-assets` → `pets/custom/`.
2. Upload with the exact names above.
3. Replacing an existing file keeps the same URL, so bump the sprite version
   in `src/lib/pet.js`:

```js
export const PET_SPRITE_VERSION = 2   // <- increase after replacing art
```

That appends `?v=2` to every sprite URL and forces phones to fetch the new
files instead of the cached ones.

---

## 7. Checklist before shipping

- [ ] Transparent background, no baked-in shadow.
- [ ] Feet on the same baseline for all 18 files.
- [ ] Head/body scale consistent across species.
- [ ] Loop is seamless (first frame = last frame).
- [ ] Checked at 40 px (switcher), 70 px (dashboard widget) and 220 px (habitat).
- [ ] Checked on a real phone with the app built (`npm run build && npx cap sync android`).
- [ ] Sick and at-rest sprites still look cute, not disturbing.

---

## 8. Where the code lives

| File | Purpose |
| ---- | ------- |
| `src/lib/pet.js` → `getPetImage()` | Builds custom sprite URLs, `PET_SPRITE_EXTENSIONS`, `PET_SPRITE_VERSION` |
| `src/components/PetSprite.jsx` | Plays the built-in flipbook; overlays custom art when it exists |
| `src/components/PetSprite.css` | Flipbook timing, custom-art fade, dead/sick states |
| `src/assets/pets/*.png` | Built-in three-frame strips (216 px cells) |
| `src/pages/Pet.jsx` | Habitat, switcher, adoption reveal, memorial, feed cut-in, wolf hunt, trades |
| `src/pages/Pet.css` | Habitat, feed cut-in, wolf card, revival, trade styles |
| `src/components/PetWidget.jsx` | Dashboard card |

The moment a file exists at the URL above, the built-in flipbook is covered
by your sprite — no further code changes needed.

---

## 9. Gameplay wired to the art

### Level-scaled decay

`pet_tick` stretches the decay interval as a pet levels up instead of changing
per-stat numbers:

| Level | Tick interval | Effective loss |
| ----- | ------------- | -------------- |
| 1–9   | every 1 hour  | baseline (hunger/happiness −2, health −1, sick health −3) |
| 10–14 | every 2 hours | half speed |
| 15+   | every 3 hours | one third speed (capped by the 0.35 slowdown floor) |

Leftover hours are kept on `last_tick_at`, so opening the page often never
loses progress. See `supabase/migrations/20261101_pet_decay_scaling.sql`.

### Wolf fame hunts

A living, well-fed, non-sick wolf can hunt once per day
(`pets.last_fame_steal_date`). The heist steals 2–4 fame at level 1 and scales
to about 10 at high levels, never more than the target currently has. The town
gets one `fame_loss` notification. Wolves still pay the normal +2 coins daily
gift. See `supabase/migrations/20261101_pet_wolf_and_revive.sql`.

### Rewarded-ad revival

A passed-away companion shows a memorial panel (either the full-screen
adoption view when it was the only pet, or a compact card above the habitat
when other pets are still alive). Watching a rewarded ad calls
`revive_pet_with_ad`, which:

- restores 45 health and at least 40 hunger/happiness,
- clears sickness and the death timestamp,
- keeps the pet's level and XP,
- allows one revival per pet per day,
- requires a free habitat slot.

The ad SDK is shown through `showRewardedAd()` in `src/lib/ads.js`; the server
never grants the revive unless the client reports a completed view, matching
the existing ad-reward trust model.
