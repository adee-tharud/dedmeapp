import React from 'react';
import {Character, Check, Mug, Phone, Spark, white} from './art';
import {DaughterInterior, SimpleText, Table} from './interiors';
import {Camera, Canvas, CaptionLine, blink, pop, ramp, useSeconds} from './motion';
import {AppWordmark} from './check-in';

const cues = [
  {startMs: 720, endMs: 1390, text: 'My daughter', emphasis: true},
  {startMs: 1390, endMs: 2870, text: 'can see I checked in.'},
];

function BreakfastPlate() {
  return <g transform="translate(408 651) rotate(-6)">
    <ellipse rx="88" ry="26" fill="#ad775c" opacity=".34" />
    <ellipse cy="-3" rx="84" ry="24" fill="#f5ecd3" />
    <ellipse cy="-4" rx="67" ry="17" fill="none" stroke="#b7c6a9" strokeWidth="2" />
    <path d="M-32-12q6-33 34-25 23 5 43 21l-21 17q-19 10-56-13Z" fill="#b96c40" />
    <path d="M-28-14q8-25 30-20 23 5 39 19L22-4q-20 9-50-10Z" fill="#efb55f" />
    <path d="M-13-13q2-11 25-9 6 9 18 9-16 6-28 5Z" fill="#c26c4f" />
    <ellipse cx="-42" cy="-2" rx="6" ry="4" fill="#4d526c" />
    <ellipse cx="-33" cy="1" rx="6" ry="4" fill="#655276" />
  </g>;
}

export function LovedOneScene() {
  const time = useSeconds();
  const lifted = ramp(time, .12, .80) * (1 - ramp(time, 3.3, 4.26));
  const smile = ramp(time, 1.17, 1.6);
  const cardOpacity = ramp(time, .93, 1.07) * (1 - ramp(time, 3.38, 3.65));
  const phoneX = 290 + 27 * lifted;
  const phoneY = 654 - 131 * lifted;
  return <Canvas background="#d7e3cb">
    <Camera x={278} y={438} scale={1 + .10 * ramp(time, .12, 1.34) - .085 * ramp(time, 3.3, 4.15)}>
      <DaughterInterior time={time} />
      <Character x={192} y={395 + 2 * Math.sin(time * 2.3)} scale={1.38} person="daughter"
        tilt={-3 + 9 * lifted - 5 * smile} eyes={blink(time, time < 2.3 ? .55 : 4.08)} look={5 * lifted}>
        <path d="M-96 125q-24 72 17 76l51-8-7-18-39-1 6-47" fill="#266968" />
        <path d="M-47 180q22-9 33-1 13 11-7 17l-23 1Z" fill="#bb795c" />
        <path d="M88 130q29 25 28 59-7 15-29 8l-17-16" fill="#287978" />
      </Character>
      <Table cool />
      <BreakfastPlate />
      <Mug x={104} y={631} scale={.94} color="#b6655a" steam={Math.sin(time * 4) * 7} />
      <path d={`M315 592Q${348 + 10 * lifted} ${652 - 42 * lifted} ${phoneX + 25} ${phoneY + 12}`}
        fill="none" stroke="#287978" strokeWidth="33" strokeLinecap="round" />
      <ellipse cx={phoneX} cy="659" rx="45" ry="8" fill="#663c36" opacity={.22 * (1 - lifted)} />
      <g transform={`translate(${phoneX} ${phoneY}) scale(1 ${.32 + .68 * lifted})`}>
        <Phone x={0} y={0} scale={.34} angle={-69 + 80 * lifted} back />
      </g>
      <path transform={`translate(${phoneX + 20} ${phoneY + 5})`}
        d="M10-13q13 3 15 22-7 20-26 11l-14-13q-5-7 3-10l12 7c-8-16 1-24 10-17Z" fill="#bb795c" />
    </Camera>
    <g opacity={cardOpacity}>
      <g transform={`translate(364 346) rotate(5) scale(${pop(time, .89)})`}>
        <path d="m-37 45-3 41 39-33" stroke="#24435a" strokeWidth="4" fill={white} strokeLinejoin="round" />
        <rect x="-137" y="-61" width="274" height="130" rx="25" fill="#24435a" opacity=".23" />
        <rect x="-141" y="-67" width="274" height="129" rx="24" fill="#fffcf1" stroke="#24435a" strokeWidth="3.6" />
        <AppWordmark x={-77} y={-35} scale={.72} />
        <path d="M-119-24h226" stroke="#e8e9dc" strokeWidth="2" />
        <svg x="-119" y="-7" width="56" height="56" viewBox="0 0 56 56" overflow="hidden">
          <circle cx="28" cy="28" r="28" fill="#f7d6a2" />
          <Character x={28} y={23} scale={.28} />
        </svg>
        <SimpleText x={-51} y={15} size={24} color="#24435a" align="start">Mom</SimpleText>
        <SimpleText x={-51} y={38} size={16} color="#365d55" align="start">Checked in today</SimpleText>
        <Check x={101} y={19} radius={18} />
      </g>
      <Spark x={470} y={236} scale={.8} color="#fff3af" />
      <Spark x={495} y={269} scale={.46} color="#fff7d3" />
    </g>
    <CaptionLine cues={cues} time={time} />
  </Canvas>;
}
