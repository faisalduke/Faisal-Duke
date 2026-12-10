import React, { useEffect, useState } from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  interpolate,
  OffthreadVideo,
  Sequence,
  continueRender,
  delayRender,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import rawPlan from "./plan.json";

// DEUK branded edit. Timeline, captions and brand come from plan.json (written by build_edit.py).
type Shot = { src: string; from: number; frames: number; whipIn: boolean; whipOut: boolean; zoom: "push" | "punch" };
type Brand = {
  caption_font: string;
  caption_weight: number;
  caption_color: string;
  emphasis_font: string;
  emphasis_weight: number;
  emphasis_tracking: string;
  accent_color: string;
  logo: string;
  mark_white: string;
  watermark?: boolean;
};
type Timed = { from: number; line: number };
export type Plan = {
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  storyEnd: number;
  brand: Brand;
  vo: string;
  natVolume: number;
  shots: Shot[];
  captions: (Timed & { text: string; to: number })[];
  emphasis: (Timed & { text: string })[];
  titles: (Timed & { main: string; sub: string; to: number })[];
};
const plan = rawPlan as unknown as Plan;

const WHIP = 5;
const brand = plan.brand;
const SHADOW = "0 4px 18px rgba(0,0,0,0.85), 0 0 3px rgba(0,0,0,0.9)";

const useFonts = () => {
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    const weights = ["400", "600", "800", "900"];
    const faces = weights.map(
      (w) => new FontFace("Montserrat", `url(${staticFile(`fonts/montserrat-latin-${w}-normal.woff2`)})`, { weight: w }),
    );
    Promise.all(faces.map((f) => f.load()))
      .then((loaded) => {
        loaded.forEach((f) => document.fonts.add(f));
        continueRender(handle);
      })
      .catch(() => continueRender(handle));
  }, [handle]);
};

const ShotView: React.FC<{ shot: Shot }> = ({ shot }) => {
  const frame = useCurrentFrame();
  const { frames } = shot;
  const scale = (shot.zoom === "punch" ? 1.1 : 1.0) + interpolate(frame, [0, frames], [0, 0.05]);
  let x = 0;
  let blur = 0;
  if (shot.whipIn && frame < WHIP) {
    const p = interpolate(frame, [0, WHIP], [1, 0], { easing: Easing.out(Easing.cubic) });
    x = p * 35;
    blur = p * 28;
  }
  if (shot.whipOut && frame > frames - WHIP) {
    const p = interpolate(frame, [frames - WHIP, frames], [0, 1], { easing: Easing.in(Easing.cubic) });
    x = -p * 35;
    blur = p * 28;
  }
  return (
    <AbsoluteFill style={{ overflow: "hidden", backgroundColor: "black" }}>
      <OffthreadVideo
        src={staticFile(shot.src)}
        volume={plan.natVolume}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `translateX(${x}%) scale(${scale})`,
          filter: blur ? `blur(${blur}px)` : undefined,
        }}
      />
    </AbsoluteFill>
  );
};

const Caption: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  const pop = interpolate(frame, [0, 3], [0.92, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          top: "61%",
          left: "7%",
          width: "86%",
          textAlign: "center",
          fontFamily: brand.caption_font,
          fontWeight: brand.caption_weight,
          fontSize: 64,
          lineHeight: 1.1,
          color: brand.caption_color,
          transform: `scale(${pop})`,
          textShadow: SHADOW,
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

const Emphasis: React.FC<{ text: string }> = ({ text }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame, fps, config: { damping: 11, stiffness: 220 } });
  const scale = interpolate(s, [0, 1], [1.8, 1]);
  const blur = interpolate(frame, [0, 4], [14, 0], { extrapolateRight: "clamp" });
  const out = interpolate(frame, [26, 32], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const size = Math.min(190, Math.floor(1500 / Math.max(4, text.length)));
  return (
    <AbsoluteFill style={{ alignItems: "center" }}>
      <div
        style={{
          position: "absolute",
          top: "11%",
          fontFamily: brand.emphasis_font,
          fontWeight: brand.emphasis_weight,
          fontSize: size,
          letterSpacing: brand.emphasis_tracking,
          marginRight: `-${brand.emphasis_tracking}`,
          color: brand.accent_color,
          transform: `scale(${scale})`,
          filter: `blur(${blur}px)`,
          opacity: out,
          textShadow: "0 6px 30px rgba(0,0,0,0.75), 0 0 4px rgba(0,0,0,0.9)",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

const Title: React.FC<{ main: string; sub: string; frames: number }> = ({ main, sub, frames }) => {
  const frame = useCurrentFrame();
  const all = main.split(" ");
  const half = Math.ceil(all.length / 2);
  const rows = all.length > 2 ? [all.slice(0, half), all.slice(half)] : [all];
  const fadeOut = interpolate(frame, [frames - 6, frames], [1, 0], { extrapolateLeft: "clamp" });
  return (
    <AbsoluteFill
      style={{
        alignItems: "center",
        opacity: fadeOut,
        background: "radial-gradient(ellipse at 50% 34%, rgba(0,0,0,0.6), rgba(0,0,0,0) 70%)",
      }}
    >
      <div style={{ position: "absolute", top: "22%", textAlign: "center", width: "92%" }}>
        {rows.map((row, r) => (
          <div
            key={r}
            style={{
              fontFamily: brand.emphasis_font,
              fontWeight: brand.emphasis_weight,
              fontSize: 104,
              lineHeight: 1.12,
              letterSpacing: "0.08em",
              color: "white",
              textShadow: SHADOW,
            }}
          >
            {row.map((w, j) => {
              const d = (r * half + j) * 4;
              const o = interpolate(frame, [d, d + 4], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
              const y = interpolate(frame, [d, d + 6], [40, 0], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: Easing.out(Easing.cubic),
              });
              return (
                <span key={j} style={{ display: "inline-block", opacity: o, transform: `translateY(${y}px)`, margin: "0 14px" }}>
                  {w}
                </span>
              );
            })}
          </div>
        ))}
        {sub ? (
          <div
            style={{
              display: "inline-block",
              marginTop: 26,
              padding: "10px 22px 10px 30px",
              backgroundColor: brand.accent_color,
              color: "white",
              fontFamily: brand.caption_font,
              fontWeight: 800,
              fontSize: Math.min(38, Math.floor(1500 / Math.max(10, sub.length))),
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              whiteSpace: "nowrap",
              opacity: interpolate(frame, [14, 22], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
              transform: `scaleX(${interpolate(frame, [14, 22], [0.6, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })})`,
            }}
          >
            {sub}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

const EndCard: React.FC<{ frames: number }> = ({ frames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - 2, fps, config: { damping: 14, stiffness: 120 } });
  const fadeIn = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: "clamp" });
  const fadeOut = interpolate(frame, [frames - 5, frames], [1, 0], { extrapolateLeft: "clamp" });
  return (
    <AbsoluteFill style={{ backgroundColor: "black", justifyContent: "center", alignItems: "center", opacity: fadeIn * fadeOut }}>
      <Img
        src={staticFile(brand.logo)}
        style={{ width: 520, transform: `scale(${interpolate(s, [0, 1], [0.86, 1])})`, opacity: s }}
      />
    </AbsoluteFill>
  );
};

export const DeukEdit: React.FC = () => {
  useFonts();
  const shots = plan.shots;
  const titleLines = new Set(plan.titles.map((t) => t.line));
  const endFrames = plan.durationInFrames - plan.storyEnd;
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {shots.map((s, i) => (
        <Sequence key={i} from={s.from} durationInFrames={s.frames} premountFor={30}>
          <ShotView shot={s} />
        </Sequence>
      ))}
      {plan.titles.map((t, i) => (
        <Sequence key={`t${i}`} from={t.from} durationInFrames={t.to - t.from}>
          <Title main={t.main} sub={t.sub} frames={t.to - t.from} />
        </Sequence>
      ))}
      {plan.captions
        .filter((c) => !titleLines.has(c.line))
        .map((c, i) => (
          <Sequence key={`c${i}`} from={c.from} durationInFrames={Math.max(1, c.to - c.from)}>
            <Caption text={c.text} />
          </Sequence>
        ))}
      {plan.emphasis.map((e, i) => (
        <Sequence key={`e${i}`} from={e.from} durationInFrames={32}>
          <Emphasis text={e.text} />
        </Sequence>
      ))}
      {brand.watermark ? (
        <Sequence durationInFrames={plan.storyEnd}>
          <AbsoluteFill>
            <Img src={staticFile(brand.mark_white)} style={{ position: "absolute", top: 70, left: 60, width: 90, opacity: 0.7 }} />
          </AbsoluteFill>
        </Sequence>
      ) : null}
      {endFrames > 0 ? (
        <Sequence from={plan.storyEnd} durationInFrames={endFrames}>
          <EndCard frames={endFrames} />
        </Sequence>
      ) : null}

      <Audio src={staticFile(plan.vo)} />
      {shots
        .filter((s) => s.whipIn)
        .map((s, i) => (
          <Sequence key={`w${i}`} from={Math.max(0, s.from - 7)}>
            <Audio src={staticFile("edit/sfx/whoosh.wav")} volume={0.35} />
          </Sequence>
        ))}
      {plan.emphasis.map((e, i) => (
        <Sequence key={`h${i}`} from={e.from}>
          <Audio src={staticFile("edit/sfx/hit.wav")} volume={0.6} />
        </Sequence>
      ))}
      {endFrames > 0 ? (
        <Sequence from={Math.max(0, plan.storyEnd - 6)}>
          <Audio src={staticFile("edit/sfx/whoosh.wav")} volume={0.3} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
