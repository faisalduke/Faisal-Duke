# Edit style rules

Distilled from four TikTok references (a talking-head tutorial, a cinematic cooking piece, a kitchen vlog and a broadcast cooking clip), measured with `scripts/analyze_reference.py`. They are *inspiration*: borrow techniques, never their footage, audio, logos, catchphrases or exact shot sequences.

## Targets (check every render against these)
| | Target | Why |
|---|---|---|
| Format | 1080x1920, 30 fps, H.264 + AAC | Vertical feeds |
| Average shot | 0.9 to 1.5 s (fast references: about 1.0 s) | Something new on screen every 0.6 to 0.7 s keeps retention |
| Longest unchanging frame | 2 to 3 s at most | Punch-ins, captions or graphics can count as change |
| Speech | 3.5 to 4.5 words a second, no pause over about 0.35 s | References cut nearly every breath |
| First cut | By 1.0 to 1.5 s, ideally to the payoff | All four hooks show or promise the result immediately |
| Loudness | -14 LUFS integrated, -1 dBTP | TikTok, Reels and Shorts normalise to about this level |
| Length | 25 to 45 s for a story piece | |

## Hooks (pick one per video)
1. **Promise and proof:** say what this is, cut to the finished result within 1 s.
2. **Contrarian claim:** "Everyone told me…" plus stacked short facts, a new shot per line.
3. **Mood and one bold line:** a visual transformation plus a big emphasis word.
4. **Specific number:** "five ways", "90 minutes", "3 judges".
Speak from frame 1. Put the hook in text in the first second (sound-off viewers).

## Captions
- 1 to 3 words at a time, timed to each spoken word, using the script's exact words, centred around 61% down the frame (clear of faces and of TikTok's buttons in the bottom 20%).
- Small and clean, not giant pop-up words. 1 or 2 emphasis words per video become big red text near the top, with a low "hit" sound.

## Colour
One look per video: `natural` (bright, slightly warm, for events, daylight kitchens and phone footage) or `moody` (darker, warm highlights, crushed blacks, for night kitchens and hero food shots). Set it with `"look"` in script.json.

## Motion and transitions
- **Cuts:** hard cuts by default. Whip transitions (with a whoosh) only at section changes, 2 to 4 a minute, on a beat or line start.
- **Punch-ins:** alternate shots start punched in at 110%, and every shot drifts in 5% so nothing is static.
- **Coverage pattern:** you, then hands or product close-up, then the result, then a reaction, then back to you.
- **Graphics:** one signature graphic idea per video at most, in brand colours.

## Sound
- **Voice first:** the voice leads. The footage's own sound (crowd, sizzle) sits underneath at about 16% volume (`nat_volume`).
- **Music:** none is baked in unless licensed. Recommend adding a sound at upload, at 15 to 25% volume. Never lift film or TV audio.
- **Sound effects:** a whoosh on whips and the end card, a hit on emphasis words, kept subtle.

## Story shape that works for food content
Payoff first (result, medal, plate), then context, then process in 3 to 5 quick beats (shop, prep, cook, finish, plate), then tension (judges, clock, crowd), then payoff again with the call to action, then the DEUK end card.
