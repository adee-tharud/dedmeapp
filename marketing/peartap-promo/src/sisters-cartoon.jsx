import React from 'react';
import {AbsoluteFill, Composition, registerRoot, staticFile} from 'remotion';
import {Audio} from '@remotion/media';
import {Character, Check, Mug, Phone, skin, rust, type} from './art';
import {MomInterior, DaughterInterior, Table, SimpleText} from './interiors';
import {Camera, Canvas, Sticker, blink, mouth, ramp, useSeconds} from './motion';
import {CheckInCloseup} from './check-in';
import {Lea} from './lea';

const cues = [
  [.65, 2.05, 'Mine’s my sister.'], [2.05, 4.12, 'She’s usually up before I am.'],
  [4.30, 7.65, 'I check in while the kettle’s on.'],
  [8.19, 11.00, 'If I forget, PearTap reminds me.'],
  [11.33, 13.57, 'Still overdue after both reminders?'],
  [13.63, 16.45, 'It asks my sister to check on me.'],
];

function Kitchen({t, checked}) {
  const lift = ramp(t, .25, 1.15);
  const x = 351 + 12*lift, y = 629 - 100*lift;
  return <Camera x={270} y={422} scale={1.05+.023*Math.sin(t*.59)}>
    <MomInterior time={t}/>
    <Character x={249} y={397+1.5*Math.sin(t*2.5)} scale={1.43} tilt={-3+4*lift}
      eyes={blink(t%3.4,1.53)} look={4*lift} talking={mouth(t,.67,4.08)}/>
    <Table/>
    <Mug x={115} y={630} scale={1.18} steam={Math.sin(t*3.5)*6}/>
    <path d={`M353 590 Q396 625 ${x+19} ${y+10}`} stroke={rust} strokeWidth="32" fill="none" strokeLinecap="round"/>
    <Phone x={x} y={y} angle={9} scale={.35} back/>
    <ellipse cx={x+22} cy={y+8} rx="9" ry="13" fill={skin} transform={`rotate(-25 ${x+22} ${y+8})`}/>
    {checked && <Sticker x={390} y={304} width={140} time={t} at={8} rotation={6} fill="#e5f4ce">
      <Check x={-49} radius={10}/><SimpleText x={10} y={6} size={17}>Checked in</SimpleText>
    </Sticker>}
  </Camera>;
}

function Sister({t}) {
  const move=Math.sin(t*1.8);
  return <Camera x={270} y={458} scale={1.03+.025*ramp(t,0,4)}>
    <DaughterInterior time={t}/>
    <g transform={`translate(268 ${404+move*2}) scale(1.4)`}><Lea tilt={3*move} eyes={blink(t%3,1.22)}/></g>
    <Table cool/>
    <Mug x={106} y={633} scale={1.08} steam={move*6}/>
    <g transform="translate(308 637) rotate(-4)">
      <rect x="-74" y="-19" width="149" height="40" rx="14" fill="#72928a" stroke="#39575c" strokeWidth="3"/>
      <rect x="-76" y="-24" width="153" height="19" rx="8" fill="#c2d2b3" stroke="#39575c" strokeWidth="3"/>
      <rect x="-16" y="-10" width="33" height="15" rx="4" fill="#efbb6a"/>
    </g>
  </Camera>;
}

function Film() {
  const t=useSeconds();
  const cue=cues.find(([a,b])=>a<=t&&t<b);
  return <AbsoluteFill><Canvas background="#fae3c3">
    {t<4.15 || (t>=7.97 && t<11.18) ? <Kitchen t={t} checked={t>=7.97}/> :
      t<7.97 ? <CheckInCloseup time={t-4.15+.18}/> :
      t<16.5 ? <Sister t={t-11.18}/> :
      <g><rect width="540" height="960" fill="#dcefff"/>
        <circle cx="270" cy="398" r="181" fill="#c5e0f6"/>
        <circle cx="270" cy="398" r="146" fill="#b7d7f1"/>
        <defs><clipPath id="tile"><rect x="209" y="337" width="122" height="122" rx="26"/></clipPath></defs>
        <image href={staticFile('check-in-reel/app-icon.png')} x="209" y="337" width="122" height="122" clipPath="url(#tile)"/>
        <SimpleText x={270} y={632} size={65} color="#152852">PearTap</SimpleText>
        <SimpleText x={270} y={691} size={27} color="#152852">A daily check-in for people</SimpleText>
        <SimpleText x={270} y={727} size={27} color="#152852">who live alone.</SimpleText>
      </g>}
    {t<4.15 && <g><rect x="64" y="91" width="412" height="104" rx="25" fill="#fff4dc" stroke="#383448" strokeWidth="3"/>
      <SimpleText x={270} y={135} size={34}>Who’s your</SimpleText>
      <SimpleText x={270} y={174} size={34}>check-in person?</SimpleText></g>}
    {cue && <g><rect x="27" y="752" width="486" height="61" rx="18" fill="#202d46" opacity=".96"/>
      <text x="270" y="791" fontFamily={type} fontWeight="750" fontSize="24" textAnchor="middle" fill="#fff7e7">{cue[2]}</text></g>}
  </Canvas><Audio src={staticFile('sisters-cartoon-mix.wav')}/></AbsoluteFill>;
}
registerRoot(()=> <Composition id="SistersCartoon" component={Film} width={1080} height={1920} fps={24} durationInFrames={480}/>);
