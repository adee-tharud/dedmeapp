import React from 'react';
import {Composition, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {Character, Check, Mug, Phone, Plant, Rose, Spark, ink, rust, skin, white} from './art';
import {Audio} from '@remotion/media';
import {Camera, blink, pop, ramp, Canvas} from './motion';
import {SimpleText, PhoneBackdrop} from './interiors';
import {GardenBackground, FlowerBorder} from './garden';

const appIcon = staticFile('check-in-reel/app-icon.png');
const teal = '#207979';
const cuff = '#175b61';
const complexion = '#bf7d5e';
const hair = '#392e3b';
const gold = '#ffdf86';

function Son({x,y,scale=1,expression='working',tilt=0,eyes=1,gaze=5,joy=null}) {
  const smiling = expression==='smile' || expression==='relief';
  const relaxed = expression==='relief';
  const worried = expression==='worried';
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <path d="M-117 219l9-85q2-27 35-38l55-14h36l54 14q34 9 38 43l11 80" fill={teal}/>
    <path d="M-116 219l9-85q2-24 31-35l-8 120m201 0-8-85q-4-24-29-34l6 119" fill={cuff}/>
    <path d="M-29 89L0 127l29-38L0 88Z" fill="#eac08a"/>
    <path d="M-18 57h36v37q-17 21-36 0Z" fill={complexion}/>
    <path d="M-18 66h36v20q-33 1-36-12Z" fill="#945043"/>
    <path d="M-19 82l-19 7 10 35 23-12Zm38 0 19 7-11 35-24-12Z" fill="#55a29a"/>
    <path d="M0 124v89M35 144h35v25l-18 10-17-10Z" fill="none" stroke={cuff} strokeWidth="2"/>
    {[136,160,184].map(cy=><circle key={cy} cx="5" cy={cy} r="2.6" fill="#a6d2b8"/>)}
    <g transform={`rotate(${tilt} 0 76)`}>
      <path d="M-62 15Q-87-61-22-68q77-15 88 34 7 24-3 53Z" fill={hair}/>
      <path d="M-54 16Q-82-7-76 23q4 21 22 18m108-25Q82-7 76 23q-4 21-22 18" fill={complexion}/>
      <path d="M-61-8Q-60-56 0-57 60-55 61-6L56 40Q46 80 3 82q-43-1-58-41Z" fill={complexion}/>
      <path d="M-60 24Q-68-7-65-37q-18-18-7-36 15 9 41-6 44-26 65 0 43 3 28 83l-4 18-7-36q-18-6-23-26Q9-14-49-21Z" fill={hair}/>
      <path d="M-57-39q40 9 65-20M-48-49q20 4 39-9m49 1q3 17 14 23" fill="none" stroke="#674855" strokeWidth="3" strokeLinecap="round"/>
      <path d={worried?'M-42 6q11 0 20-7m43 0q8 7 20 7':'M-43 4q11-6 22-1m42 0q10-5 21 1'} stroke={hair} strokeWidth="4" strokeLinecap="round" fill="none"/>
      {[-29,29].map(cx=>relaxed || eyes<.25
        ? <path key={cx} d={`M${cx-9} 21q9 7 18 0`} stroke={ink} strokeWidth="3" strokeLinecap="round" fill="none"/>
        : <g key={cx}><ellipse cx={cx} cy="21" rx="10.5" ry={7*eyes} fill={white}/><ellipse cx={cx+(smiling?0:gaze)} cy={smiling?21:21+2*eyes} rx="4.4" ry={5*eyes} fill={ink}/></g>)}
      <path d="M0 20l-4 16q3 5 11 1" fill="none" stroke="#904d3f" strokeWidth="2.5" strokeLinecap="round"/>
      {[-42,42].map(cx=><ellipse key={cx} cx={cx} cy="41" rx="10" ry="4" fill="#ad5044" opacity=".45"/>)}
      <path d={joy!==null?`M${-9-5*joy} ${57-6*joy}q${10+5*joy} ${-6+22*joy} ${19+11*joy} ${-joy}`:smiling?'M-14 51q15 16 30-1':worried?'M-9 57q10-6 19 0':'M-9 54q9 3 19-1'} stroke="#682f34" fill="none" strokeLinecap="round" strokeWidth="3"/>
    </g>
  </g>;
}

function Photo({x,y,scale}) {
  return <g transform={`translate(${x} ${y}) rotate(-6) scale(${scale})`}>
    <rect x="-56" y="-69" width="127" height="158" rx="5" fill="#5d423b" opacity=".23"/>
    <rect x="-64" y="-80" width="128" height="161" rx="6" fill="#914e39"/>
    <rect x="-59" y="-75" width="118" height="151" rx="3" fill="#fff2cf"/>
    <svg x="-51" y="-66" width="102" height="120" viewBox="0 0 102 120" overflow="hidden">
      <rect width="102" height="120" fill="#f9c580"/><circle cx="32" cy="25" r="19" fill="#ffdf93"/>
      <path d="M0 85q60-55 102 4v32H0Z" fill="#9ba873"/>
      <Son x={72} y={49} scale={.365} expression="smile" tilt={-9}/>
      <Character x={32} y={64} scale={.34} tilt={8}/>
    </svg>
    <path d="M-51-66h58L-51 23Z" fill="#fff" opacity=".10"/>
    <path d="M0 69q-13-9-5-11 3-1 5 3 4-6 8-1 2 4-8 9" fill={rust}/>
  </g>;
}

function Skyline(){
  return <>
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#789bbd"/><stop offset=".67" stopColor="#c5dfe1"/><stop offset="1" stopColor="#f7d499"/>
      </linearGradient>
    </defs>
    <rect width="540" height="960" fill="#aac8ce"/>
    <rect width="540" height="520" fill="url(#sky)"/>
    <circle cx="414" cy="180" r="61" fill="#ffdf9a"/>
    <path d="M-30 190h162q-8-24-46-20-23-40-67-7-34-1-49 27M373 236h190q-35-32-73-20-47-20-71 8-31-5-46 12" fill="#fff6df" opacity=".68"/>
    <path d="M0 339h46v-62h33v35h34v-21h53v-52h52v108h127v-82h37v57h53v-39h43v-43h77v260H0Z" fill="#8aabba"/>
    {[[-18,355,65],[48,326,50],[99,383,60],[337,369,76],[448,318,72],[518,354,46]].map(([x,y,w])=>
      <g key={x}><rect x={x} y={y} width={w} height="210" fill="#61829b"/>
        {[0,1,2,3,4,5].map(j=><path key={j} d={`M${x+10} ${y+14+j*22}h${w-20}`} stroke={j%3?'#9cb6c1':'#ffdc90'} strokeWidth="8" strokeDasharray="8 7"/>)}</g>)}
    <path d="M65 300l17-46 17 46h5v191H60V300Zm17-46v-35" fill="#486880" stroke="#486880" strokeWidth="3"/>
    <circle cx="82" cy="329" r="16" fill="#ffedb9"/>
    <path d="M82 317v12l9-5" stroke="#536579" strokeWidth="2.5" fill="none"/>
    <path d="M63 362h38M63 371h38M63 381h38" stroke="#9fb5b9" strokeWidth="3"/>
    <path d="M0 108H540M131 0v511M467 0v511" stroke="#eaf0e5" strokeWidth="10"/>
    <path d="M0 493H540V514H0Z" fill="#486580"/>
    <path d="M0 490H540" stroke="#edf0da" strokeWidth="7"/>
    <Plant x={489} y={459} scale={.97} pot="#bd6849"/>
    <rect x="88" y="411" width="277" height="270" rx="57" fill="#435873"/>
    <rect x="102" y="425" width="249" height="232" rx="49" fill="#5e7790"/>
  </>;
}

function Desk({lift=false,relief=false,t=0}){
  return <>
    <path d="M0 628H540V960H0Z" fill="#d29a75"/>
    <path d="M0 645H540M16 818h271m61 24h184M0 897h337m-127 13h220" stroke="#f5bf91" strokeWidth="3" opacity=".61"/>
    <ellipse cx="126" cy="706" rx="198" ry="21" fill="#654533" opacity=".2"/>
    <path d="M-22 668h280l65 37H0Z" fill="#b3c4ce"/>
    <path d="M-19 701l-24-162q-2-14 13-14h216q15 0 19 14l32 162Z" fill="#566780"/>
    <path d="M-35 531h224q8 0 10 12l31 154H-11" fill="#7e94aa"/>
    <path d="M-5 702H323q-3 11-18 11H-5" fill="#435572"/>
    <circle cx="96" cy="616" r="16" fill="#e8eee5"/>
    <Mug steam={11*Math.sin(4*t)} x={460} y={727} color="#eeb24a" scale={1.14}/>
    <Photo x={445} y={589} scale={.84}/>
    {!lift && <g transform="translate(322 759) scale(1 .64)"><Phone x={0} y={0} scale={.45} angle={66} back/></g>}
    {relief && <path d="M340 346q31-4 47-26m-34 44q19 6 37 3" stroke={white} strokeWidth="5" fill="none" strokeLinecap="round"/>}
  </>;
}

function Thought({checking,t=2.6}) {
  const lines = checking
    ? ['Let me see if she’s', 'checked in.']
    : ['I wonder what', 'Mom’s doing…'];
  const width = checking ? 382 : 338;
  const frame=Math.round(t*30);
  return <g transform="translate(287 119) rotate(-3)">
    <g fill={white} stroke="#243951" strokeWidth="3.5">
      <circle cx="26" cy="101" r={6.5*ramp(t,.04,.16)}/>
      <ellipse cx="48" cy="77" rx={15*ramp(t,.11,.24)} ry={11*ramp(t,.11,.24)}/>
    </g>
    <g opacity={ramp(t,.15,.28)} transform={`translate(28 52) scale(${pop(t,.15)}) translate(-28 -52)`}>
    <g fill={white} stroke="#243951" strokeWidth="3.5">
      <rect x={-width/2+3} y="-47" width={width} height="106" rx="47" fill="#243951"/>
      <rect x={-width/2} y="-53" width={width} height="106" rx="47"/>

    </g>
    {lines.map((line,index)=><SimpleText key={line} x={0} y={index*38-8} size={32}
      weight={850} color="#203c55">{Array.from(line,(letter,j)=>{
        const pos=j+(index?lines[0].length+1:0);
        return <tspan key={j} opacity={frame>=10+2*pos?1:0}>{letter===' '?'\u00a0':letter}</tspan>;
      })}</SimpleText>)}
    </g>
  </g>;
}

const ease=(t,a,b)=>{
  const x=Math.min(1,Math.max(0,(t-a)/(b-a)));
  return x*x*(3-2*x);
};

function Office({shot,t=2.5}) {
  const relief=shot===5;
  const lift=shot===2||relief;
  const reach=ease(t,.06,.60);
  const raise=ease(t,.61,1.82);
  const release=ease(t,.32,1.67);
  const smile=ease(t,.18,.91);
  const breathe=Math.sin(2.7*t);
  const gaze=ease(t,.32,.58);
  const px=relief?303-26*release:322+46*raise+22*Math.sin(raise*Math.PI);
  const py=relief?477+63*release:759-302*raise+2*raise*breathe;
  const hx=relief?px:px-106*(1-reach);
  const hy=relief?py:py-156*(1-reach)-29*Math.sin(Math.PI*reach)-23*(1-raise);
  const tilt=relief?5-11*release:lift?3+6*raise:8*gaze-3;
  const framing=relief?'translate(-151 -157) scale(1.78)':lift?'translate(-93 -79) scale(1.28)':'translate(0 0)';
  return <g transform={framing}>
    <Skyline/>
    <Son x={222} y={349+2*breathe+(relief?11*release:0)} scale={1.48}
      expression={relief?(t<.6?'worried':t<2.22?'relief':'smile'):lift?'worried':'working'}
      joy={relief?smile:null} tilt={tilt+1.45*breathe} gaze={lift?4:-4+9*gaze}
      eyes={relief?(1-ease(t,.47,.6)+ease(t,2.22,2.38)):blink(t,lift?1.28:.36)*blink(t,2.53)}/>
    <path d={lift?'M112 545Q63 621 151 638':'M112 545Q63 621 151 638M325 541Q389 640 274 646'} stroke={teal} fill="none" strokeWidth="56" strokeLinecap="round"/>
    <Desk lift={lift} t={t}/>
    {lift?<g>
      <path d={`M328 552Q${410-36*release*(relief?1:0)} ${680-40*raise} ${hx+21} ${hy+53}`} fill="none" stroke={cuff} strokeWidth="47" strokeLinecap="round"/>
      <path transform={`translate(${hx-368} ${hy-457})`} d="M372 528q-13-50 12-69 24-6 27 21l-5 50Z" fill={complexion}/>
      <g transform={`translate(${px} ${py}) scale(1 ${relief?1:.64+.36*raise})`}>
        <Phone x={0} y={0} scale={relief?.388:.45-.062*raise} angle={relief?6+6*release:66-56*raise} back/>
      </g>
      <g transform={`translate(${hx-368} ${hy-457})`}>
        <path d="M402 464q19-7 12 30-6 20-26 26l-34-25q-7-13 5-13l20 8-14-11q-5-12 7-10l17 9Z" fill={complexion}/>
        <path d="M375 487l13 8m-22 1 15 9" fill="none" stroke="#8e5141" strokeWidth="2.5" strokeLinecap="round"/>
      </g>
    </g>:<path transform={`translate(0 ${(1-gaze)*4*Math.sin(35*t)})`} d="M243 632q30-7 45 9l-5 18-53-3-4-11Z" fill={complexion}/>}
    {relief&&<path transform={`translate(${29*release} ${-20*release})`}
      opacity={ease(t,.51,.83)*(1-ease(t,1.16,1.83))} d="M315 385q27 5 46-12m-42 29q18 10 35 9" stroke={white} strokeWidth="4" fill="none" strokeLinecap="round"/>}
  </g>;
}

function DeskInsert({t=0}){
  return <>
    <g transform="translate(-1040 -1300) scale(3)"><Skyline/></g>
    <path d="M0 546H540V960H0Z" fill="#d69b73"/>
    <path d="M0 620h190m194 58h158M11 899h427M55 919h100" stroke="#f8c091" strokeWidth="5" strokeLinecap="round"/>
    <ellipse cx="266" cy="622" rx="213" ry="21" fill="#694737" opacity=".19"/>
    <Photo x={272} y={390} scale={2.84}/>
    <g transform="translate(220 753) scale(1 .67)"><Phone x={0} y={0} angle={65} scale={.97} back/></g>
    <Mug steam={9*Math.sin(5*t)} x={533} y={703} scale={2.35}/>
    <Spark x={62} y={247} color="#fffbc7" scale={.86+.42*Math.sin(6*t)}/>
  </>;
}

function AppShot({checked,t=checked?3:.8}) {
  const finger=1-ease(t,.13,.72)+ease(t,.82,1.45);
  const tap=ease(t,.61,.75)-ease(t,.75,.97);
  const card=ramp(t,1,1.44);
  const tick=ramp(t,1.34,1.56)*pop(t,1.34);
  return <>
    <PhoneBackdrop/>
    <path d="M-37 753q131-43 210-170l51 37Q147 792-12 841Z" fill={teal}/>
    <path d="M129 633q40-95 100-117l50 59-96 94Z" fill={complexion}/>
    <Phone x={270} y={426} scale={1.43} angle={-7}>
      <g transform={`scale(${1-.1*tap})`}>
      <clipPath id="app-badge"><rect x={checked?-53:-37} y={checked?-123:-68} width={checked?20:74} height={checked?20:74} rx={checked?5:17}/></clipPath>
      <image href={appIcon} x={checked?-53:-37} y={checked?-123:-68} width={checked?20:74} height={checked?20:74} clipPath="url(#app-badge)"/>
      <SimpleText x={checked?12:0} y={checked?-105:36} size={checked?18:22} weight={900} color="#1b407a">PearTap</SimpleText></g>
      {!checked&&<circle cy="-30" r={34+37*ease(t,.69,1)} fill="none" stroke="#347dda" strokeWidth="2" opacity={tap}/>}
      {checked&&<g opacity={card} transform={`translate(0 ${(1-card)*25})`}>
        <path d="M-72-86h144" stroke="#e1e9f1" strokeWidth="2"/>
        <rect x="-79" y="-70" width="158" height="182" rx="21" fill="#e6f4e4"/>
        <svg x="-30" y="-58" width="60" height="60" viewBox="0 0 60 60">
          <circle cx="30" cy="30" r="30" fill="#ffd69c"/><Character x={30} y={26} scale={.29}/>
        </svg>
        <Check x={24} y={-9} radius={12*tick} fill="#237951" color="#fff"/>
        <SimpleText x={0} y={27} size={24} color="#213d56">Mom</SimpleText>
        <SimpleText x={0} y={54} size={17.5} color="#24714f">Checked in</SimpleText>
        <SimpleText x={0} y={78} size={13} color="#395c57" weight={700}>Today · 9:40 AM</SimpleText>
      </g>}
    </Phone>
    <path d="M153 617q-7-62 35-94c18-11 29 3 15 17l-21 20 17-8q16-2 9 16l-27 42Z" fill={complexion}/>
    <g transform={`translate(${(78+31*ease(t,.81,1.37))*finger-9*tap} ${122*finger-14*tap})`}>
      <path d="M568 717L431 513l-69 55 193 245Z" fill={teal}/>
      <path d="M433 528L329 424q-28-29-39-9-6 10 8 23l42 46-35-14q-21-2-15 16l19 15q-23-3-11 17l48 41q30 23 58 11Z" fill={complexion}/>
      <path d="M310 500l21 14m-32-85 27 30" stroke="#965340" strokeWidth="3" fill="none" strokeLinecap="round"/>
    </g>

    {checked&&<><Spark x={433} y={303} color={white} scale={tick*(.82+.34*Math.sin(t*6))}/><Spark x={106} y={570} color={white} scale={tick*(.84+.29*Math.cos(t*5))}/></>}
  </>;
}

function WateringCan({angle}) {
  return <g transform={`translate(258 620) rotate(${angle})`}>
    <path d="M-64-25C-149-32-125 52-66 39M-51-27C-50-131 43-126 52-26" stroke="#266968" strokeWidth="15" fill="none"/>
    <path d="M46 12l91-57 7 16-83 87Z" fill="#277978"/>
    <path d="M131-46l17-16 17 33-28 1Z" fill="#dfaa4f"/>
    <rect x="-76" y="-38" width="148" height="108" rx="22" fill="#388e88"/>
    <ellipse cy="-34" rx="69" ry="13" fill="#205e62"/>
    <path d="M-65-35q56 25 127 0M-50-12v57" fill="none" stroke="#7ac6b2" strokeWidth="5" strokeLinecap="round"/>
    <path d="M-42-86q5-25 28-18l17 4q15 1 6 16l-21 11q-13 6-17-8-12 5-13-5Z" fill={skin}/>
    <path d="M-91 19q4-19 34-14l23 10q8 8-3 12l-19-4q20 15 5 18l-28 1Z" fill={skin}/>
  </g>;
}

function Garden({close,t=2}) {
  const lift=ease(t,.03,1.45);
  const drift=Math.sin(t*2.2);
  const dx=-51*lift+4*drift, dy=92-69*lift+3*drift;
  const angle=6+10*ease(t,0,.84)+2*drift-8*ease(t,3.31,4);
  const rad=angle*Math.PI/180;
  const spoutX=258+155*Math.cos(rad)+45*Math.sin(rad);
  const spoutY=620+155*Math.sin(rad)-45*Math.cos(rad);
  return <g transform={close?'translate(-100 -192) scale(1.53)':'translate(0 0)'}>
    <GardenBackground time={t}/>
    {Array.from({length:18},(_,i)=><circle key={i} cx={28+i*137%505+13*Math.sin(i+1.1*t)} cy={110+i*97%460-13*t} r={1.3+i%3} fill="#fffad2" opacity={.31+.28*Math.cos(i+3*t)}/>)}
    <defs><radialGradient id="sun-glow" cx=".78" cy=".2" r=".64">
      <stop stopColor="#ffde87" stopOpacity=".38"/><stop offset="1" stopColor="#fff2bc" stopOpacity="0"/>
    </radialGradient></defs>
    <rect width="540" height="960" fill="url(#sun-glow)"/>
    <path d="M128 640H295L341 851H90Z" fill="#8c453c"/>
    <Character x={196} y={389+3*drift} tilt={close?4+10*lift+drift:7+3*drift} scale={1.38} look={4} eyes={close?1-ease(t,.8,1.15):blink(t,1.3)*blink(t,3.37)}/>
    {close?<g>
      <path d={`M302 546Q${348+dx*.36} ${616+dy*.62} ${376+dx} ${500+dy}`} stroke={rust} fill="none" strokeWidth="48" strokeLinecap="round"/>
      <g transform={`translate(${dx} ${dy})`}><path d="M380 468q-14 93 26 195" stroke="#397356" strokeWidth="5" fill="none"/>
      <Rose x={379} y={448} scale={1.28} tilt={-8}/>
      <path d="M357 507q0-21 18-23 22-11 27-1 3 9-13 14 15 17-16 22Z" fill={skin}/>
      </g>
      <Spark x={382} y={378} scale={lift*(.68+.27*drift)} color="#fff5b5"/>
      <Spark x={295} y={373} scale={lift*(.47-.21*drift)} color={white}/>
    </g>:<>
      <path d="M96 551Q74 633 179 621M301 540Q298 566 246 523" stroke={rust} fill="none" strokeWidth="48" strokeLinecap="round"/>
      <path d="M236 549q-24 17-50 13l-50-31-15 37 61 35 64-29Z" fill={rust}/>
      <WateringCan angle={angle}/>
      {[0,1,2].map(i=><path key={i} d={`M${spoutX+3*i} ${spoutY+5*i}q${31+10*i} 14 ${29+18*i} ${708+17*i-spoutY}`} fill="none" opacity={ease(t,.12,.45)*(1-ease(t,3.38,3.92))} stroke="#d6ffff" strokeWidth="4.3" strokeDasharray="4 12" strokeDashoffset={-(119+13*i)*t} strokeLinecap="round"/>)}
      <Rose x={450} y={709} scale={1.12} tilt={-5+4*drift}/>
      <Spark x={487} y={660} scale={.52+.31*Math.sin(8*t)} color={white}/>
    </>}
    <FlowerBorder time={t}/>
    {close&&<><Rose x={110} y={650} scale={1.3} color="#ffaf8e"/><Rose x={342} y={672} scale={1.32} color="#ec9574"/></>}
  </g>;
}

function Brand({t=2}){
  const logo=ramp(t,.05,.55)*pop(t,.14);
  const line=(at)=>({opacity:ease(t,at,at+.38),transform:`translate(0 ${19*(1-ramp(t,at,at+.55))})`});
  return <>
    <defs><radialGradient id="end" cy=".4" r=".75"><stop stopColor="#4786dd"/><stop offset=".6" stopColor="#2159b5"/><stop offset="1" stopColor="#113f90"/></radialGradient></defs>
    <rect width="540" height="960" fill="url(#end)"/>
    {[244,275].map(r=><circle key={r} cx="270" cy="416" r={r-70*(1-ramp(t,0,1.8))+6*Math.sin(t*2+r)} fill="none" stroke="#a4cdf9" strokeWidth="1.6" opacity=".42"/>)}
    <path d="M0 786q256-61 540 26v148H0Z" fill="#123e83" opacity=".43"/>
    <g opacity={ramp(t,.31,.74)}>
    <Spark scale={1+.26*Math.sin(4*t)} x={108} y={313} color={gold}/><Spark x={435} y={272} scale={.74+.28*Math.cos(t*4)} color={gold}/><Spark x={420} y={440} scale={.54} color="#cde5ff"/>
    </g>
    <Camera x={270} y={338} scale={logo}>
    <rect x="188" y="265" width="172" height="172" rx="44" fill="#103877" opacity=".35"/>
    <clipPath id="rounded-icon"><rect x="184" y="252" width="172" height="172" rx="44"/></clipPath>
    <image href={appIcon} x="184" y="252" width="172" height="172" clipPath="url(#rounded-icon)"/>
    </Camera>
    <g {...line(.34)}><SimpleText x={270} y={530} size={76} weight={900} color={white}>PearTap</SimpleText></g>
    <g {...line(.79)}><SimpleText x={270} y={609} size={37} weight={850} color={white}>Live alone,</SimpleText></g>
    <g {...line(1.16)}><SimpleText x={270} y={656} size={37} weight={850} color={gold}>never unnoticed.</SimpleText></g>
  </>;
}

function StoryFrame(){
  const frame=useCurrentFrame();
  return <Canvas background="#e8dbc6">
    {[0,2,5].includes(frame)&&<Office shot={frame}/>}
    {(frame===0||frame===2)&&<Thought checking={frame===2}/>}
    {frame===1&&<DeskInsert/>}
    {[3,4].includes(frame)&&<AppShot checked={frame===4}/>}
    {[6,7].includes(frame)&&<Garden close={frame===7}/>}
    {frame===8&&<Brand/>}
  </Canvas>;
}

function Film(){
  const frame=useCurrentFrame();
  const starts=[0,90,120,210,240,330,420,540,630];
  const shot=starts.filter(start=>frame>=start).length-1;
  const t=(frame-starts[shot])/30;
  const app=(frame-210)/30;
  return <>
    <Audio src={staticFile('world-away.wav')}/>
    <Canvas background="#e8dbc6">
      {[0,2,5].includes(shot)&&<Camera x={266} y={400} scale={shot===5?1+.048*(1-ease(t,0,3)):1+.042*t/3}>
        <Office shot={shot} t={t}/>
      </Camera>}
      {(shot===0||shot===2)&&<Thought checking={shot===2} t={t}/>}
      {shot===1&&<Camera x={274} y={380} scale={1+.095*t}><DeskInsert t={t}/></Camera>}
      {(shot===3||shot===4)&&<Camera x={270} y={425} scale={1+.13*ease(app,.7,3.8)}>
        <AppShot checked={shot===4} t={app}/>
      </Camera>}
      {(shot===6||shot===7)&&<Camera x={265} y={486} scale={1+t*.017}><Garden close={shot===7} t={t}/></Camera>}
      {shot===5&&<rect width="540" height="960" fill="#fff6c4" opacity={.57*ease(t,2.65,3)}/>}
      {shot===6&&<rect width="540" height="960" fill="#fff6c4" opacity={.57*(1-ease(t,0,.45))}/>}
      {shot===7&&<circle cx="385" cy="430" r={720*ease(t,2.6,3)} fill="#2863bf"/>}
      {shot===8&&<Brand t={t}/>}
    </Canvas>
  </>;
}

registerRoot(()=><>
  <Composition id="WorldAway" component={StoryFrame} width={1080} height={1920} fps={1} durationInFrames={9}/>
  <Composition id="WorldAwayFilm" component={Film} width={1080} height={1920} fps={30} durationInFrames={750}/>
</>);

