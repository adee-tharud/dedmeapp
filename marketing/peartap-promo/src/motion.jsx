import React from 'react';
import {Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {ink, type, white} from './art';

export const ramp = (time, from, to) => interpolate(time, [from, to], [0, 1], {
  extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(.2, .75, .23, 1),
});

export const pop = (time, at) => interpolate(time, [at, at + .17, at + .31], [.65, 1.055, 1], {
  extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(.2, .88, .4, 1),
});

export function useSeconds() {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  return frame / fps;
}

export const blink = (time, at) => 1 - .92 * Math.max(0, 1 - Math.abs(time - at) * 11);
export const mouth = (time, from, to) => time > from && time < to
  ? .17 + .8 * Math.abs(Math.sin((time - from) * 18) * Math.sin((time - from) * 8.4))
  : 0;

export function Canvas({children, background, grain = true}) {
  return <svg width="1080" height="1920" viewBox="0 0 540 960" style={{display: 'block', background}}>
    <defs>
      <pattern id="paper-grain" patternUnits="userSpaceOnUse" width="180" height="180">
        <image href={staticFile('paper-grain.png')} width="180" height="180" />
      </pattern>
      <linearGradient id="caption-shade" x1="0" x2="0" y1="0" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#242337" stopOpacity="0" />
        <stop offset="1" stopColor="#242337" stopOpacity=".27" />
      </linearGradient>
    </defs>
    {children}
    {grain && <rect width="540" height="960" fill="url(#paper-grain)" opacity=".19" style={{mixBlendMode: 'multiply'}} />}
  </svg>;
}

export function Camera({x = 270, y = 480, scale = 1, children}) {
  return <g transform={`translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})`}>{children}</g>;
}

export function CaptionLine({cues, time}) {
  const cue = cues.find(({startMs, endMs}) => time * 1000 >= startMs && time * 1000 < endMs);
  if (!cue) return null;
  const scale = .96 + .04 * ramp(time, cue.startMs / 1000, cue.startMs / 1000 + .12);
  return <g>
    <rect x="0" y="665" width="540" height="295" fill="url(#caption-shade)" />
    <text x="0" y="0" transform={`translate(270 772) scale(${scale})`} textAnchor="middle" fontSize="39"
      fontFamily={type} fontWeight="900" letterSpacing="-.9" paintOrder="stroke" strokeWidth="7.4"
      stroke={ink} strokeLinejoin="round" fill={cue.emphasis ? '#ffdb71' : white}>{cue.text}</text>
  </g>;
}

export function Sticker({x, y, width, time, at, rotation = -4, fill = white, children}) {
  if (time < at) return null;
  return <g transform={`translate(${x} ${y}) rotate(${rotation}) scale(${pop(time, at)})`}>
    <rect x={-width / 2 + 4} y="-23" width={width} height="52" rx="17" fill={ink} />
    <rect x={-width / 2} y="-28" width={width} height="52" rx="17" fill={fill} stroke={ink} strokeWidth="3.5" />
    {children}
  </g>;
}
