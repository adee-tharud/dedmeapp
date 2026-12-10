import React from 'react';
import {AbsoluteFill, Audio, Composition, registerRoot, staticFile} from 'remotion';
import {Character, Mug, Phone, Plant, Check, Spark, rust, skin, type} from './art';
import {AppWordmark, CheckInCloseup} from './check-in';
import {DaughterInterior, SimpleText, Table} from './interiors';
import {Camera, Canvas, blink, mouth, ramp, useSeconds} from './motion';
import {Lea} from './lea';

const cues = [
  [.29, 1.28, 'Keys. Phone.'], [1.29, 3.55, 'Now where did I put', 'my glasses?'],
  [4.12, 5.59, 'Oh, while I remember…'], [5.60, 7.12, 'my morning check-in.'],
  [7.25, 8.60, 'One tap on PearTap'], [8.60, 9.75, 'and I’m done.'],
  [10.27,11.80,'I picked my friend Lea.'], [12.15,13.34,'She can see I checked in'],
  [13.34,14.65,'at nine oh five.'], [16.12,18.27,'PearTap doesn’t track','my location.'],
  [18.45,20.03,'Now, those glasses…'], [20.12,20.68,'Oh.'], [20.68,21.97,'I’m wearing them.'],
];
function Subtitles({t}) {
  const cue=cues.find(([start,end])=>t>=start && t<end);
  if (!cue) return null;
  const lines=cue.slice(2);
  return <g transform="translate(270 760)" fill="#ffedbb" fontFamily={type} fontWeight="850" fontSize="32" textAnchor="middle" stroke="#332e34" strokeWidth="6" paintOrder="stroke" strokeLinejoin="round">
    {lines.map((line,i)=><text y={i*40} key={line}>{line}</text>)}
  </g>;
}

function Doorway({t}) {
  return <>
    <rect width="540" height="960" fill="#f3d9b3"/>
    <path d="M0 557H540V960H0Z" fill="#ddb18c"/>
    <path d="M0 549h540v14H0Z" fill="#fce5c3"/>
    <path d="M0 874h540v86H0Z" fill="#af7857"/>
    <rect x="279" y="90" width="285" height="793" rx="5" fill="#af795a"/>
    <rect x="289" y="101" width="270" height="782" fill="#bd8b60"/>
    <rect x="297" y="109" width="250" height="766" fill="#678c88"/>
    <path d="M318 143h203v270H318Z" fill="#ecd6aa"/>
    <path d="M327 152h185v250H327Z" fill="#c3dccc"/>
    <circle cx="473" cy="209" r="38" fill="#fff0bc"/>
    <path d="M327 335q65-65 126-13 33-22 59-17v97H327Z" fill="#94b190"/>
    <path d="M327 370q55-43 126-18 35-18 59-8v58H327Z" fill="#769686"/>
    <path d="M416 150v254m-90-124h186" stroke="#f2dfba" strokeWidth="8"/>
    <rect x="323" y="454" width="187" height="365" rx="4" fill="none" stroke="#497575" strokeWidth="5"/>
    <circle cx="493" cy="498" r="12" fill="#d7b36e"/><path d="M488 497h-25" stroke="#efd197" strokeWidth="6" strokeLinecap="round"/>
    <path d="M0 191h118v11H0Z" fill="#ad7556"/>
    <Plant x={59} y={169} scale={.7} pot="#bb6c4f" sway={2*Math.sin(t*1.8)}/>
    <path d="M-12 665h145v21H-12Z" fill="#925e45"/><path d="M8 681h10v177H8Zm104 0h10v177h-10Z" fill="#ac7151"/>
    <ellipse cx="74" cy="659" rx="46" ry="9" fill="#c07a59"/><path d="M29 657h92q-4 15-45 15t-47-15" fill="#62878b"/><ellipse cx="75" cy="656" rx="46" ry="8" fill="#bdd2ca"/>
    <g transform={`rotate(${10*Math.sin(t*28)*Math.exp(-t*4)} 71 650)`}>
      <ellipse cx="67" cy="645" rx="8" ry="5" fill="none" stroke="#9b723f" strokeWidth="3"/>
      <path d="m72 648 20 7 3-4m-8 2 2-4" stroke="#bd985c" strokeWidth="4" fill="none"/>
    </g>
  </>;
}

function Arm({start,end,bend,sleeve,complexion=skin}) {
  const [x,y]=end, [cx,cy]=bend;
  const cuff=[cx+(x-cx)*.73,cy+(y-cy)*.73];
  return <g fill="none" strokeLinecap="round">
    <path d={`M${start} Q${bend} ${cuff}`} stroke={sleeve} strokeWidth="25"/>
    <path d={`M${cuff} L${end}`} stroke={complexion} strokeWidth="15"/>
  </g>;
}

function MayaAtDoor({t}) {
  const final=t>=16;
  const close=final?.12*ramp(t,19.48,20.36):.034*ramp(t,0,3.4);
  const nudge=ramp(t,19.6,20.28)*(1-ramp(t,20.95,21.75));
  const seeing=ramp(t,3.65,4.48)*(final?0:1);
  const moving=Math.sin(t*9)*5;
  const other=final?ramp(t,16.18,16.62):0;
  const handX=-56+13*nudge,handY=162+moving*(1-nudge)-132*nudge;
  const rightX=54+other*4,rightY=155-seeing*32+other*19;
  const talk=cues.some(([a,b])=>t>a&&t<b)?mouth(t,0,24):0;
  return <Camera x={266} y={418} scale={1+close}>
    <Doorway t={t}/>
    <g transform={`translate(258 ${421+1.7*Math.sin(t*2.5)}) scale(1.6)`}>
      <path d="M-77 192H77l-1 145H23L2 228l-9 109h-66Z" fill="#4f5b67"/>
      <Character x={0} y={0} tilt={-5+seeing*10+3*Math.sin(t*1.7)*(1-nudge)+nudge*3}
        eyes={Math.min(blink(t,1.5),blink(t,4.2),blink(t,18.75),blink(t,21.53))}
        look={-3+seeing*6+3*nudge} talking={talk} glassesLift={4*nudge}>
        <path d="M-83 154l36 3-3 29q-24 9-37-4Z" fill="#a74336" stroke="#d47b60" strokeWidth="2"/>
        <path d="m50 156 32-4 4 32q-19 12-34 0Z" fill="#a74336" stroke="#d47b60" strokeWidth="2"/>
      </Character>
      <Arm start={[90,133]} bend={[101,198]} end={[rightX,rightY]} sleeve="#9c4239"/>
      <Phone back x={rightX-5} y={rightY-13} scale={.156} angle={-9-seeing*6}/>
      <path d={`M${rightX+8} ${rightY+5} q-12-6-11-13 3-5 7 0l8 7`} stroke={skin} strokeWidth="6" fill="none" strokeLinecap="round"/>
      <Arm start={[-91,132]} bend={[-119,185-65*nudge]} end={[handX,handY]} sleeve="#aa493a"/>
      <ellipse cx={handX} cy={handY} rx="9" ry="10" fill={skin}/>
      <path d={`M${handX} ${handY}l${7+3*nudge} ${-5-6*nudge}`} stroke={skin} strokeWidth="7" strokeLinecap="round"/>
    </g>
  </Camera>;
}

function LeaAtHome({t}) {
  const down=ramp(t,10.05,10.98), sip=ramp(t,14.78,15.59);
  const mugX=199-11*down+56*sip, mugY=557+70*down-191*sip;
  return <Camera x={263} y={463} scale={1.02+.035*ramp(t,10,15.9)}>
    <DaughterInterior time={t}/>
    <g transform={`translate(265 ${386+1.2*Math.sin(t*2)}) scale(1.44)`}>
      <Lea tilt={2+4*down-7*sip} eyes={Math.min(blink(t,10.55),blink(t,15.78))}/>
    </g>
    <Table cool/>
    <path d={`M146 580 Q115 656 ${mugX-24} ${mugY+13}`} fill="none" stroke="#28646b" strokeWidth="35" strokeLinecap="round"/>
    <Mug x={mugX} y={mugY} scale={.86} color="#e9b750" steam={Math.sin(t*5)*4}/>
    <path d={`M${mugX-26} ${mugY+10}l9 -3m-9 -5 8 -2`} stroke="#a76750" strokeWidth="9" fill="none" strokeLinecap="round"/>
    <path d="M388 577q18 53-38 19" stroke="#28646b" strokeWidth="32" fill="none" strokeLinecap="round"/>
    <Phone back x={344} y={563} scale={.28} angle={8}/>
    <path d="M366 591q-10-1-17-12m16 3-11-10" stroke="#a76750" strokeWidth="10" fill="none" strokeLinecap="round"/>
  </Camera>;
}

function Watching({t}) {
  return <>
    <rect width="540" height="960" fill="#709b9f"/>
    <circle cx="270" cy="439" r="255" fill="#91b6b2"/><circle cx="270" cy="439" r="224" fill="none" stroke="#bfd4c6" strokeWidth="2"/>
    <g transform={`translate(270 447) rotate(${-4+2*ramp(t,11.89,12.43)}) scale(1.48)`}>
      <path d="M-151 277q30-114 64-150l50 41-52 109Z" fill="#337980"/>
      <path d="M-110 190q8-52 51-79l36 22q-22 33-54 72Z" fill="#a76750"/>
      <Phone x={0} y={0}>
        <AppWordmark y={-112}/>
        <SimpleText x={-75} y={-65} size={22} align="start" color="#1b3958">Watching</SimpleText>
        <rect x="-80" y="-43" width="160" height="126" rx="14" fill="#eaf3ed"/>
        <circle cx="-53" cy="-13" r="14" fill="#f0d4b5"/>
        <SimpleText x={-53} y={-8} size={14} color="#704534">M</SimpleText>
        <SimpleText x={-31} y={-7} size={19} align="start">Maya</SimpleText>
        <path d="M-67 12H67" stroke="#c7ddce"/>
        <SimpleText x={-64} y={34} size={12} weight={600} align="start" color="#4b695e">Latest check-in</SimpleText>
        <SimpleText x={-64} y={62} size={23} align="start" color="#285541">9:05 AM</SimpleText>
        <Check x={54} y={53} radius={11}/>
      </Phone>
      <path d="M-97 129q-9-19-4-38l9-19q4-7 10-3 5 3 2 12l-4 15q8-8 13-1 4 7-4 17l-9 15Z" fill="#a76750"/>
    </g>
  </>;
}

function End({t}) {
  const p=ramp(t,22,22.28);
  return <>
    <rect width="540" height="960" fill="#214c71"/><circle cx="494" cy="36" r="272" fill="#254f75"/>
    <circle cx="-30" cy="920" r="260" fill="#1e476b"/>
    <g opacity={p} transform={`translate(0 ${6*(1-p)})`}>
      <rect x="230" y="326" width="80" height="80" rx="22" fill="#fcf0d9"/>
      <image href={staticFile('pear-mark.svg')} x="244" y="340" width="52" height="52"/>
      <SimpleText x={270} y={485} size={68} color="#fff5df">PearTap</SimpleText>
      <SimpleText x={270} y={546} size={29} color="#f9df9b">One tap.</SimpleText>
      <SimpleText x={270} y={585} size={29} color="#f9df9b">No location tracking.</SimpleText>
      <Spark x={341} y={335} scale={.42} color="#efc977"/>
    </g>
  </>;
}

function Film() {
  const t=useSeconds();
  let scene;
  if(t>=22) scene=<End t={t}/>;
  else if(t<6.37 || t>=16) scene=<MayaAtDoor t={t}/>;
  else if(t<10) scene=<CheckInCloseup time={t-6.13}/>;
  else if(t>=11.9 && t<14.77) scene=<Watching t={t}/>;
  else scene=<LeaAtHome t={t}/>;
  return <AbsoluteFill><Canvas background="#efd7b9">{scene}<Subtitles t={t}/></Canvas>
    <Audio src={staticFile('glasses-mix.wav')}/>
  </AbsoluteFill>;
}
registerRoot(()=> <Composition id="TheGlasses" component={Film} width={1080} height={1920} fps={30} durationInFrames={720}/>);
