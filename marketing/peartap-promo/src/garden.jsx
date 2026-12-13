import React from 'react';
import {Character, Rose, Spark, ink, rust, skin} from './art';
import {SimpleText} from './interiors';
import {Camera, Canvas, CaptionLine, Sticker, blink, mouth, ramp, useSeconds} from './motion';

const cues = [
  {startMs: 1220, endMs: 1910, text: 'Where I go', emphasis: true},
  {startMs: 1910, endMs: 2950, text: 'is my business.'},
];

export function GardenBackground({time}) {
  return <>
    <rect width="540" height="960" fill="#d8e8d6" />
    <circle cx="426" cy="169" r="57" fill="#f7df98" />
    <path d="M0 305Q136 193 284 341 407 220 540 289v450H0Z" fill="#a6bf84" />
    <path d="M0 391q105-68 182-7 73-67 161-11 85-63 197-5v380H0Z" fill="#89aa76" />
    <path d="M0 501q89-74 197-28 164-63 343 0v487H0Z" fill="#6e986c" />
    <path d="M-29 424v-55h44v-19h23v19h31v-19h23v19h30v-19h23v19h32v-19h23v19h32v-19h23v19h31v-19h23v19h31v-19h23v19h32v-19h23v19h31v-19h23v19h31v-19h23v19h32v-19h23v19h32v168H0Z"
      fill="#e2cc9f" />
    <path d="M0 396h540M0 493h540" stroke="#c1a77c" strokeWidth="8" />
    {[28, 80, 133, 185, 238, 291, 344, 397, 449, 501].map(x => <path key={x}
      d={`M${x} 373v158`} stroke="#f6e2b5" strokeWidth="4" opacity=".58" />)}
    <path d="M-20 649q125-63 275-57 133-29 311 23v345H-20Z" fill="#91af72" />
    <path d="M155 960q48-153 173-229 34-21 76-9-101 89-111 238Z" fill="#e7c89d" />
    <path d="M161 960q49-151 156-215" stroke="#f8ddb0" strokeWidth="5" fill="none" opacity=".75" />
    <path d="M-14 205Q73 146 136 235 52 275-14 269Zm8-77Q65 74 108 116 67 185-6 201Z" fill="#72966c" />
    <path d="M1 244q44-43 101-12m-92-62q46-37 79-46" fill="none" stroke="#547e60" strokeWidth="4" />
    <path d="M474 263q16-9 27 3m-28 8q16-3 25 9" fill="none" stroke="#5e7c66" strokeWidth="3" strokeLinecap="round"
      transform={`translate(${Math.sin(time * 2) * 10} ${Math.cos(time * 1.9) * 6})`} />
  </>;
}

export function FlowerBorder({time}) {
  return <>
    <path d="M0 703q67-51 145 13 65-34 145 79 87-59 250-31v196H0Z" fill="#5b8865" />
    <path d="M0 797q64-47 131 20 61-39 143 56 143-69 266-17v104H0Z" fill="#3e715d" />
    <path d="M91 960Q81 862 21 815M388 960q18-84 86-97m-4 97q8-77 62-119" stroke="#83a471" strokeWidth="4" fill="none" />
    <path d="M86 920q-64-10-75-64 47 10 75 64m313-17q0-57 39-82 12 46-39 82m96-17q13-52 45-59v36Z"
      fill="#719666" />
    <Rose x={77} y={729} scale={.78} color="#e79781" tilt={-12 + 5 * Math.sin(time * 2)} />
    <Rose x={130} y={756} scale={.67} color="#eec279" tilt={16 + 4 * Math.sin(time * 2 + 1)} />
    <Rose x={491} y={759} scale={.9} color="#e59278" tilt={-16 + 4 * Math.sin(time * 2 + 2)} />
    <Rose x={442} y={784} scale={.66} color="#e4b36f" tilt={14 + 6 * Math.sin(time * 2)} />
    <Spark x={56} y={860} scale={.37} color="#e9b980" />
    <Spark x={490} y={897} scale={.42} color="#e6bb72" />
  </>;
}

export function GardenScene() {
  const time = useSeconds();
  const approach = ramp(time, 1.45, 2.37);
  const cut = ramp(time, 2.64, 2.83);
  const lift = ramp(time, 2.84, 3.94);
  const gripX = 417 - 48 * lift;
  const gripY = 594 - 79 * lift;
  return <Canvas background="#d8e8d6">
    <Camera x={295} y={497} scale={1 + .1 * ramp(time, 1.95, 2.61) - .068 * ramp(time, 3.14, 4.68)}>
      <GardenBackground time={time} />
      <path d="M134 804l22-173h178l23 187q-133 35-223-14Z" fill="#8e4d46" />
      <Character x={230} y={459 + 4 * Math.sin(time * 1.9)} tilt={-5 + 11 * approach - 9 * lift}
        scale={1.37} look={4 * approach} eyes={blink(time, time < 3 ? .77 : 3.81)}
        talking={mouth(time, 1.22, 2.85)}>
        <path d="M-97 132q-17 65 0 71 27 10 78-19l-16-18-43 6 7-30Z" fill={rust} />
      </Character>
      <path d={`M347 616Q${374 - 9 * lift} ${632 - 72 * lift} ${gripX - 15} ${gripY + 9}`}
        stroke={rust} strokeWidth="39" strokeLinecap="round" fill="none" />
      <path d="M416 605q-7 67 7 100" stroke="#3d7257" strokeWidth="5" fill="none" />
      <Rose x={416 - 35 * lift} y={542 - 83 * lift} scale={.98 + .18 * lift} tilt={-7 + 28 * lift} />
      <path transform={`translate(${gripX} ${gripY})`}
        d="M-19-5q14-11 28-8 10 7-1 14L-2 12q-9 5-17-3Z" fill={skin} />
      <path d={`M148 658q22 60 82 25l${121 + 13 * approach}-${54 + 5 * approach} -12-30-131 44-20-32Z`} fill={rust} />
      <path d="M154 645q13 3 25 24m29 13 118-45" fill="none" stroke="#e17960" strokeWidth="2.7" strokeLinecap="round" />
      <g transform={`translate(${345 + 39 * approach - 28 * lift} ${644 - 51 * approach + 25 * lift}) rotate(${-12 + 17 * cut})`}>
        <path d={`M8 1 53 ${-12 + 11 * cut}q-7 14-33 19Z`} fill="#393d55" />
        <path d="M8 1 57 2Q52 11 17 12Z" fill="#687288" />
        <path d="M8 3Q-14-26-23-11q-3 14 12 16L5 9q-33-7-32 7 1 12 17 10L12 9" fill="none" stroke="#a84f49" strokeWidth="6.2" strokeLinecap="round" />
        <path d="M-35 1q4-9 17-8l8 6q5 7-4 10-8 11-17 8Z" fill={skin} />
        <circle cx="11" cy="5" r="3" fill="#eac382" />
      </g>
      {time > 2.67 && time < 3.2 && <Spark x={428} y={566} scale={.5 * (1 - ramp(time, 2.76, 3.2))} />}
      <FlowerBorder time={time} />
    </Camera>
    <Sticker x={271} y={272} width={348} time={time} at={.48} rotation={-4} fill="#fff3c7">
      <g transform="translate(-143 -2)" fill="none" stroke={ink} strokeWidth="2.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M-10-2a10 10 0 0 1 20 0C10 5 0 13 0 13S-10 5-10-2Z" /><circle cy="-2" r="3" />
        <path d="m-12 12 24-25" />
      </g>
      <SimpleText x={15} y={7} size={24} color="#293c38">No location tracking</SimpleText>
    </Sticker>
    <CaptionLine cues={cues} time={time} />
  </Canvas>;
}
