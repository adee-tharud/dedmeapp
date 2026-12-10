import React from 'react';
import {staticFile} from 'remotion';
import {Character, Check, Mug, Phone, Spark, blue, rust, skin} from './art';
import {MomInterior, PhoneBackdrop, SimpleText, Table} from './interiors';
import {Camera, Canvas, CaptionLine, Sticker, blink, mouth, pop, ramp, useSeconds} from './motion';

export function AppWordmark({x = 0, y = 0, scale = 1}) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <image href={staticFile('pear-mark.svg')} x="-46" y="-17" width="18" height="18" />
    <SimpleText x={11} y={0} size={19} color="#1b3d73">PearTap</SimpleText>
  </g>;
}

export function CheckInCloseup({time}) {
  const done = time >= 1.9;
  const approach = ramp(time, 1.42, 1.9);
  const settle = ramp(time, 1.92, 2.28);
  const fingertip = approach * (1 - settle);
  const burst = ramp(time, 1.91, 2.38);
  return <>
    <PhoneBackdrop />
    <g transform={`translate(0 ${15 * (1 - ramp(time, 1.28, 1.52))})`}>
      <path d="M-12 676q133-18 177-129l46 32q-73 154-167 186Z" fill={rust} />
      <path d="M133 614q29-49 43-84 7-17 36-17l31 43q-31 62-79 87Z" fill={skin} />
      <Phone x={270} y={437} scale={1.25 - .023 * fingertip} angle={-7}>
        <AppWordmark y={-104} />
        <path d="M-72-89H72" stroke="#e2ecf6" strokeWidth="2" />
        <rect x="-75" y="-61" width="150" height="161" rx="24" fill={done ? '#edf6ec' : '#eaf2ff'} />
        {done ? <g transform={`translate(0 -6) scale(${pop(time, 1.9)})`}>
          <Check x={0} y={-10} radius={28} fill="#cee9cb" color="#367754" />
        </g> : <path d="M0 4C-39-19-22-43 0-28 22-43 39-19 0 4Z" fill="none" stroke={blue} strokeWidth="4.5" />}
        <SimpleText x={0} y={42} size={done ? 19 : 25} color={done ? '#376344' : '#1b4791'}>
          {done ? 'Checked in' : 'I’m okay'}
        </SimpleText>
        <SimpleText x={0} y={65} size={13} weight={650} color="#576f88">{done ? 'Today' : 'Tap to check in'}</SimpleText>
      </Phone>
      <path d="M153 593q5-54 34-70c17-9 28 2 15 14l-18 17 9-4c18-3 22 11 9 23l-18 17c-6 15-23 21-31 3Z" fill={skin} />
      <path d="M170 572q12 0 27-12" fill="none" stroke="#a75e4f" strokeWidth="2.7" strokeLinecap="round" opacity=".55" />
      <g transform={`translate(${85 * (1 - fingertip)} ${77 * (1 - fingertip)})`}>
        <path d="M554 708 417 582l-51 45 139 171 49 20Z" fill={rust} />
        <path d="M431 605c-10-25-32-54-54-75l-57-41c-14-11-30 5-17 18l38 35-34-13c-15-6-23 10-11 19l21 13c-16-7-25 9-12 18l37 29q21 23 56 29Z" fill={skin} />
        <path d="M311 499q13 11 27 21m-26 31 17 11m-4 16 15 10" stroke="#ab6554" strokeWidth="2.8" fill="none" strokeLinecap="round" />
      </g>
      {done && <g opacity={1 - .2 * burst}>
        <Spark x={388 + 13 * burst} y={323 - 13 * burst} scale={.85} color="#fff6ce" />
        <Spark x={149 - 11 * burst} y={451 - 12 * burst} scale={.62} color="#fff6ce" />
        <Spark x={385 + 9 * burst} y={397 + 9 * burst} scale={.43} color="#fff6ce" />
      </g>}
    </g>
  </>;
}

const cues = [
  {startMs: 1350, endMs: 1910, text: 'One tap,', emphasis: true},
  {startMs: 1910, endMs: 3750, text: 'and I’m on with my day.'},
];

export function CheckInScene() {
  const time = useSeconds();
  const pickup = ramp(time, .29, 1.21);
  const sip = ramp(time, 3.73, 4.47);
  const detail = time >= 1.28 && time < 3.3;
  const phoneX = 335 + 21 * pickup;
  const phoneY = 647 - 114 * pickup;
  return <Canvas background="#f7dfbb">
    {detail ? <CheckInCloseup time={time} /> : <Camera x={273} y={460}
      scale={time < 1.28 ? 1 + .055 * ramp(time, 0, 1.18) : 1.13 - .07 * ramp(time, 3.3, 4.95)}>
      <MomInterior time={time} />
      <Character x={251} y={393 + 2 * Math.sin(time * 2.5)} scale={1.4} tilt={-6 + 9 * pickup}
        eyes={blink(time, time < 2 ? .78 : 4.18)} look={4 * pickup} talking={mouth(time, 1.35, 3.69)}>
        <path d="M-99 130q-25 55 5 70 18 10 50 6l10-21-47-11 9-38" fill="#a34337" />
        <path d="M-47 184q17-12 44 4c11 8 3 21-10 21l-36-4Z" fill={skin} />
        <path d="M94 130q20 36 12 59-5 17-26 8l-13-30 12-21Z" fill={rust} />
      </Character>
      <Table />
      <Mug x={118 - 4 * sip} y={626 - 6 * sip} scale={1.15} steam={Math.sin(time * 4) * 7} />
      <path d="M58 653h120m-108 13h97" stroke="#ffda98" strokeWidth="2" opacity=".48" strokeLinecap="round" />
      <path d={`M376 590Q${401 - 12 * pickup} ${632 - 35 * pickup} ${phoneX + 24} ${phoneY + 10}`}
        fill="none" stroke={rust} strokeWidth="34" strokeLinecap="round" />
      <ellipse cx={phoneX} cy="654" rx="45" ry="8" fill="#663c36" opacity={.25 * (1 - pickup)} />
      <g transform={`translate(${phoneX} ${phoneY}) scale(1 ${.32 + .68 * pickup})`}>
        <Phone x={0} y={0} scale={.32} angle={-71 + 82 * pickup} back />
      </g>
      <path transform={`translate(${phoneX + 20} ${phoneY + 4})`}
        d="M16 0q-2 18-18 16l-12-7q-7-6-2-10l11 2q-7-12 1-15 9-3 20 14Z" fill={skin} />
      {time > 3.3 && <Sticker x={394} y={307} width={151} time={time} at={3.42} rotation={8} fill="#ecf7d7">
        <Check x={-54} y={-1} radius={12} />
        <SimpleText x={12} y={6} size={19} color="#365448">Checked in</SimpleText>
      </Sticker>}
    </Camera>}
    <CaptionLine cues={cues} time={time} />
  </Canvas>;
}
