# DEUK brand ("Food Redefine")

The brand for Faisal Duke's food videos. Logo: a "D" built from food line icons (fire, wheat, fork and knife, mortar and pestle, a table) drawn in single-weight red lines on black, above the wordmark **D E U K** and the tagline **F O O D  R E D E F I N E**.

## Files (`assets/brand/`)
| File | Use |
|---|---|
| `deuk_logo_original.jpg` | The source artwork, red on black, 1280x1280 |
| `deuk_logo_red.png` | Full logo, transparent background. End cards, title screens |
| `deuk_logo_white.png` | Full logo in white, for red or busy backgrounds |
| `deuk_mark_red.png` / `deuk_mark_white.png` | The "D" alone. Corner watermark, avatar, small sizes |
| `brand.json` | Machine-readable brand: colours, fonts, voice. `build_edit.py` reads it |

## Colour
- **DEUK red `#FF0000`** (measured from the logo): the only accent. Use it for emphasis words, title subtitles, progress bars and the logo. One red element on screen at a time keeps it strong.
- **Black `#000000`:** end cards, title backgrounds, letterboxing.
- **White `#FFFFFF`:** captions and most body text.
- Pure red text over busy footage needs a dark shadow (the composition adds one). Never put red text on a red or orange background. Switch to white, or put a black band behind it.
- H.264 smears saturated red on small text. Keep red text large (60 px or more at 1080 wide).

## Type
- **Montserrat** (open licence, files in `assets/fonts/`) matches the geometric, wide-spaced wordmark.
  - Captions: Montserrat ExtraBold 800, white, about 64 px at 1080 wide.
  - Emphasis words and titles: Montserrat Black 900, uppercase, letter-spacing about 0.18em, echoing "D E U K".
  - Title subtitles: a solid DEUK-red band with white Montserrat ExtraBold uppercase text, letter-spacing 0.16em, on one line. Thin red text on busy footage was unreadable, so the band is deliberate.
- Don't introduce other display faces. The wide-spaced Montserrat *is* the brand voice.

## Logo use
- **Every video ends on the logo:** 1.6 s, red logo on black, a soft scale-in and a whoosh. This is built into the composition (`end_card_seconds` in brand.json; 0 turns it off).
- **Optional corner watermark:** the white "D" mark at about 70% opacity, top-left, 90 px wide. It's off by default (`"watermark": true` in a project's `brand` block turns it on). Use it for reposts or collabs, where the video may circulate without the profile.
- Never stretch, recolour (other than red, white or black) or crop the logo, and never put it over busy footage without a dark backing.

## Voice
- **The narrator is Faisal Duke's own ElevenLabs voice:** voice ID `wIOy9I1bihjojZYDXcWh`, model `eleven_multilingual_v2`, stability 0.45, similarity 0.85, style 0.35, speed 1.05.
- Write scripts in Faisal's first person when he's the one cooking or competing. Short, punchy, confident sentences of about 3 to 9 words.
- The ElevenLabs plan allows `mp3_44100_128` output. 192 kbps needs the Creator tier.

## Tone
"Food Redefine": craft, heat and precision, a little swagger. Show technique close up (hands, flame, knife, plating) and the result as the payoff. No stock music clichés: tight cuts on beats, natural kitchen sound underneath.
