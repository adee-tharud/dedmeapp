import React from 'react';
import {Check, Phone, Spark, blue, ink, rust, skin, white} from './art';
import {AppWordmark} from './check-in';
import {PhoneBackdrop, SimpleText} from './interiors';
import {Canvas, CaptionLine, Sticker, pop, ramp, useSeconds} from './motion';

const cues = [
  {startMs: 1050, endMs: 1920, text: 'And I’ve left her'},
  {startMs: 1920, endMs: 2830, text: 'a private note.', emphasis: true},
  {startMs: 3060, endMs: 4200, text: 'Just in case.'},
];

function Lock({x = 0, y = 0, color = white, scale = 1}) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path d="M-10 1v-7a10 10 0 0 1 20 0v7" stroke={color} strokeWidth="3.6" fill="none" />
    <rect x="-14" y="-1" width="28" height="22" rx="5" fill={color} />
    <path d="M0 6v7" stroke="#755a96" strokeWidth="3.1" strokeLinecap="round" />
  </g>;
}

function SecretPhone({time, saved}) {
  const touch = ramp(time, .97, 1.72) * (1 - ramp(time, 1.76, 2.05));
  return <>
    <path d="M-16 780q142-36 206-202l50 54Q167 834 9 850Z" fill={rust} />
    <path d="M140 642q25-88 50-101l31 67q-31 43-66 67Z" fill={skin} />
    <Phone x={265} y={451} scale={1.34} angle={-6}>
      <AppWordmark y={-109} />
      <path d="M-74-93H74" stroke="#e1e9f7" strokeWidth="2" />
      <SimpleText x={0} y={-62} size={17} color="#2e3f66">New secret message</SimpleText>
      <rect x="-72" y="-45" width="144" height="34" rx="9" fill="#e9eef8" />
      <SimpleText x={-60} y={-23} size={13} color="#334870" align="start">To my daughter</SimpleText>
      <rect x="-72" y="1" width="144" height="65" rx="9" fill="#eff0f7" />
      <path d="M-58 19h96m-96 14h82m-82 14h55" stroke="#aab3c9" strokeWidth="4.1" strokeLinecap="round" />
      <rect x="-72" y="82" width="144" height="37" rx="11" fill={saved ? '#daeddc' : blue} />
      {saved && <Check x={-39} y={100} radius={9} fill="#d0e6d1" />}
      <SimpleText x={saved ? 10 : 0} y={105} size={14} color={saved ? '#36634c' : white}>{saved ? 'Saved' : 'Save message'}</SimpleText>
    </Phone>
    <path d="M146 652q12-63 48-75c13-4 15 8 4 19l-11 12 10-3c15 3 14 13 4 22l-19 13q-12 31-36 12Z" fill={skin} />
    <path d="M171 630q11-4 27-14" stroke="#a65f52" strokeWidth="2.6" fill="none" strokeLinecap="round" />
    <g transform={`translate(${(1 - touch) * 73} ${(1 - touch) * 65})`}>
      <path d="M560 746 416 629l-43 55 148 164 39 13Z" fill={rust} />
      <path d="M422 647q-25-50-64-66l-43-20c-15-7-26 9-12 19l39 25-23-5c-18-3-24 14-7 20l20 10q-21-3-18 11l38 25q18 19 52 23Z" fill={skin} />
      <path d="m311 575 26 14m-15 24 14 4m-10 22 13 5" stroke="#a65f52" strokeWidth="2.7" fill="none" strokeLinecap="round" />
    </g>
  </>;
}

function SealedEnvelope({time}) {
  const close = ramp(time, 2.58, 3.03);
  const slide = ramp(time, 2.45, 2.95);
  const seal = pop(time, 2.94);
  return <>
    <g transform={`translate(268 ${471 + 5 * close * Math.sin((time - 3) * 2.6)}) rotate(${-9 + 5 * close}) scale(${pop(time, 2.24)})`}>
      <rect x="-148" y="-56" width="315" height="203" rx="33" fill="#36274c" opacity=".26" />
      <rect x="-156" y="-71" width="312" height="204" rx="31" fill="#b48b6d" />
      <path d="M-151-60-6-174q6-5 12 0L151-60Z" fill="#f7cf97" opacity={1 - close} />
      <g transform={`translate(0 ${120 * slide})`} opacity={1 - slide}>
        <rect x="-101" y="-140" width="202" height="161" rx="13" fill="#fffbec" />
        <path d="M-77-111H70m-147 24h137m-137 24h103" stroke="#c6bbc0" strokeWidth="6" strokeLinecap="round" />
        <path d="M-77-45H72" stroke="#e2c5c4" strokeWidth="2" />
      </g>
      <path d="M-155-39q0-30 31-30L-2 10 126-69q29 1 29 30v142q0 30-30 30h-250q-30 0-30-30Z" fill="#fbd7a3" />
      <path d="M-151 114-24 20m175 94L22 20" stroke="#d5a577" strokeWidth="3" fill="none" />
      <path d="M-150-57Q-145-69-129-69h258q16 0 21 12L13 53Q0 63-13 53Z" fill="#ffedd0" opacity={close} />
      <g transform={`translate(0 36) scale(${seal})`} opacity={ramp(time, 2.8, 2.99)}>
        <circle r="34" cy="4" fill="#59417a" />
        <circle r="34" fill="#755a96" />
        <Lock y={-4} scale={.9} />
      </g>
    </g>
    <Spark x={94} y={390} scale={.92 * ramp(time, 2.42, 2.75)} color="#ffdfa0" />
    <Spark x={449} y={419} scale={1.25 * ramp(time, 2.86, 3.08)} color="#ffdfa0" />
    <Spark x={417} y={553} scale={.65 * ramp(time, 2.97, 3.19)} color="#ffecc8" />
  </>;
}

export function SecretScene() {
  const time = useSeconds();
  return <Canvas background="#8c73a2">
    <PhoneBackdrop purple />
    {time < 2.24 ? <SecretPhone time={time} saved={time >= 1.74} /> : <SealedEnvelope time={time} />}
    <Sticker x={269} y={240} width={244} time={time} at={2.49} rotation={-5} fill="#fff0ce">
      <path d="M-98-5v-4a7 7 0 0 1 14 0v4" fill="none" stroke="#5c4676" strokeWidth="2.5" />
      <rect x="-101" y="-6" width="20" height="16" rx="3" fill="#5c4676" />
      <SimpleText x={12} y={7} size={22} color={ink}>Secret Message</SimpleText>
    </Sticker>
    <CaptionLine cues={cues} time={time} />
  </Canvas>;
}
