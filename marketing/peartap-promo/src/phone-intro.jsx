import React from 'react';
import {AbsoluteFill, Composition, Easing, Img, interpolate, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';

const FPS = 30;
const DURATION = 30;
const navy = '#122e59';
const cobalt = '#135bd1';
const ink = '#193859';
const screenBlue = '#e2f1fb';
const icon = staticFile('check-in-reel/app-icon.png');
const still = (name) => staticFile('product-film/intro/' + name + '.png');
const box = (left, top, width, height) => ({position: 'absolute', left, top, width, height});
const ease = (t, a, b) => interpolate(t, [a, b], [0, 1], {
  extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(.2, .78, .22, 1),
});

const beats = {
  daily: 1.92, tap: 5.08, circle: 5.91, reminders: 9.88, again: 11.88,
  jo: 13.86, secret: 16.56, recipient: 19.91, note: 21.27, timing: 23.39, end: 25.73,
};

// A shared camera path makes successive views feel like one device in motion.
const camera = [
  [0, 305, 608, .91, -13, -42, 12],
  [.63, 277, 591, 1.05, -8, -18, 5],
  [1.65, 276, 587, 1.06, -6, -13, 4],
  [2.26, 267, 594, 1.15, -3, -3, 0],
  [3.55, 267, 594, 1.15, -3, -3, 0],
  [4.16, 267, 624, 1.28, 0, 0, 0],
  [5.57, 267, 624, 1.28, 0, 0, 0],
  [beats.circle, 380, 590, .97, 12, 44, 5],
  [6.37, 268, 593, 1.10, -5, -8, 2],
  [8.04, 268, 593, 1.10, -5, -8, 2],
  [8.43, 262, 598, 1.15, -2, 3, 2],
  [9.53, 262, 598, 1.15, -2, 3, 2],
  [beats.reminders, 242, 615, 1, -11, -37, 9],
  [10.34, 255, 606, 1, -9, -22, 6],
  [11.72, 255, 606, 1, -9, -22, 6],
  [12.1, 253, 611, .98, -7, -12, 3],
  [13.58, 253, 611, .98, -7, -12, 3],
  [beats.jo, 220, 620, .94, -12, -24, 7],
  [14.46, 98, 657, .71, -22, -34, 12],
];

function pose(t) {
  const i = camera.findIndex(([at]) => at > t);
  const previous = i < 0 ? camera.at(-1) : camera[i - 1];
  const next = i < 0 ? previous : camera[i];
  const amount = i < 0 ? 1 : ease(t, previous[0], next[0]);
  const [x, y, scale, tilt, turn, pitch] = previous.slice(1)
    .map((value, index) => value + amount * (next[index + 1] - value));
  return {x, y, scale, tilt, turn, pitch};
}

const phoneWidth = 274;
const phoneHeight = 574;
const corner = 43;
const depth = 32;
const halfDepth = depth / 2;

const outline = [
  [phoneWidth - corner, corner], [phoneWidth - corner, phoneHeight - corner],
  [corner, phoneHeight - corner], [corner, corner],
].flatMap(([x, y], quadrant) => Array.from({length: 7}, (_, step) => {
  const angle = (-90 + quadrant * 90 + step * 15) * Math.PI / 180;
  return [x + corner * Math.cos(angle), y + corner * Math.sin(angle)];
}));

function TitaniumRail() {
  return outline.map(([x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length];
    const length = Math.hypot(nextX - x, nextY - y);
    const angle = Math.atan2(nextY - y, nextX - x) * 180 / Math.PI;
    const side = length > 300;
    const seam = side ? 'linear-gradient(90deg,transparent 13%,#27292d9c 13.2%,#27292d9c 13.9%,transparent 14.1%,transparent 91%,#323439a6 91.2%,#323439a6 91.9%,transparent 92.1%),' : '';
    return <div key={i} style={{
      ...box((x + nextX - length) / 2 - .13, (y + nextY - depth) / 2, length + .26, depth + .3),
      transform: `translateZ(-${halfDepth}px) rotateZ(${angle}deg) rotateX(-90deg)`,
      background: seam + 'repeating-linear-gradient(0deg,#ffffff09 0 .35px,transparent .35px 1.1px), linear-gradient(0deg,#474647 0%,#868680 10%,#b4b0a5 32%,#bcb8ae 53%,#9d9b92 81%,#e0ddd4 92%,#63615c 100%)',
      filter: i >= 14 ? 'brightness(.86)' : undefined,
    }}/>;
  });
}

function SideButton({side, top, height}) {
  const left = side === 'left';
  return <div style={{
    ...box(left ? -10.5 : phoneWidth - 6.5, top, 17, height), borderRadius: 6,
    transform: `translateZ(-${halfDepth}px) rotateY(${left ? -90 : 90}deg)`,
    background: 'linear-gradient(90deg,#706f69,#cecbc0 24%,#b5b1a6 61%,#797973)',
    border: '1px solid #63635d', boxSizing: 'border-box',
    boxShadow: '0 0 0 1px #141c2755, inset 0 1px 1px #e9e5d8bb',
  }}/>;
}

function Phone({children, x = 270, y = 589, scale = 1, tilt = 0, turn = 0, pitch = 0, opacity = 1}) {
  const t = useCurrentFrame() / FPS;
  const reflection = 14 + turn * .94 + pitch * .2 + Math.sin(t * 1.4) * 3;
  return <div style={{...box(x - phoneWidth / 2, y - phoneHeight / 2, phoneWidth, phoneHeight), opacity}}>
    <div style={{
      ...box(0, 0, phoneWidth, phoneHeight), transformStyle: 'preserve-3d',
      transform: `perspective(1280px) rotateZ(${tilt}deg) rotateX(${pitch}deg) rotateY(${turn}deg) scale(${scale})`,
    }}>
      <div style={{...box(0, 0, phoneWidth, phoneHeight), borderRadius: corner,
        transform: `translateZ(-${depth}px)`, background: '#8a8880',
        boxShadow: '3px 34px 41px #071d4263, 10px 14px 22px #09224749'}}/>
      <TitaniumRail/>
      <SideButton side="left" top={92} height={21}/>
      <SideButton side="left" top={129} height={40}/>
      <SideButton side="left" top={178} height={40}/>
      <SideButton side="right" top={151} height={67}/>
      <div style={{
        ...box(0, 0, phoneWidth, phoneHeight), borderRadius: corner, transform: 'translateZ(.6px)',
        background: 'linear-gradient(107deg,#777871 1%,#dedbd1 5%,#a4a196 14%,#d3cec1 40%,#82827b 72%,#bdb9ae 95%,#706e68)',
        boxShadow: 'inset 1px 1px 1px #fff8e8ab, inset -1px -1px 2px #343731ba',
      }}>
        <div style={{...box(6, 4, 262, 566), borderRadius: 38, background: '#11151b',
          boxShadow: '0 0 0 1px #d5d2c7a3, inset 0 0 0 1px #353a3f'}}>
          <div style={{...box(11, 6, 240, 554), borderRadius: 30, overflow: 'hidden', background: screenBlue}}>
            {children}
            <div style={{...box(17, 7), color: '#1b2334', fontSize: 9, fontWeight: 700}}>9:41</div>
            <div style={{...box(189, 10, 13, 7), display: 'flex', alignItems: 'end', gap: 1.2}}>
              {[2, 3.5, 5, 6.5].map(height => <div key={height} style={{width: 2, height,
                borderRadius: 1, background: '#1b2334'}}/>)}
            </div>
            <div style={{...box(205, 10, 12, 6), border: '1px solid #1b2334af',
              borderRadius: 2, padding: 1, boxSizing: 'border-box'}}>
              <div style={{width: 7, height: 2, background: '#1b2334', borderRadius: .5}}/>
            </div>
            <div style={{...box(86, 6, 68, 17), background: '#090b10', borderRadius: 12,
              boxShadow: '0 0 0 1px #171c24aa'}}>
              <div style={{...box(52, 6, 5, 5), borderRadius: '50%',
                background: 'radial-gradient(circle at 40% 36%,#566599,#161d39 47%,#090b14 77%)'}}/>
            </div>
            <div style={{...box(83, 546, 74, 3), background: '#171b23c9', borderRadius: 3}}/>
            <div style={{...box(0, 0, 240, 554), pointerEvents: 'none',
              background: `linear-gradient(123deg,transparent ${reflection - 16}%,#fff4da16 ${reflection}%,#f2f8ff05 ${reflection + 14}%,transparent ${reflection + 23}%)`,
              boxShadow: 'inset 2px 1px 2px #f5fcff42, inset -1px -1px 2px #0c1e2e31'}}/>
          </div>
        </div>
      </div>
    </div>
  </div>;
}

function Capture({name}) {
  return <>
    <Img src={still(name)} style={{width: '100%', height: '100%', objectFit: 'fill', display: 'block'}}/>
    <div style={{...box(0, 0, 240, 18), background: '#e5f3fd'}}/>
    <div style={{...box(0, 533, 240, 21), background: name === 'recipient' ? '#e5f3fd' : '#fdfdfd'}}/>
  </>;
}

function Heading({lines, t, start = 0, dark = false}) {
  return <div style={{...box(36, 112, 468), color: dark ? '#fff' : navy,
    fontSize: 59, lineHeight: .99, letterSpacing: -3.6, fontWeight: 760}}>
    {lines.map((line, i) => {
      const fraction = start === 0 ? 1 : ease(t, start + i * .033, start + .25 + i * .033);
      return <div key={line} style={{overflow: 'hidden', padding: '0 3px 5px 0'}}>
        <div style={{transform: `translateY(${(1 - fraction) * 110}%)`}}>{line}</div>
      </div>;
    })}
  </div>;
}

function Chip({children, x, y, t, start = 0, color = navy, bg = '#fff'}) {
  const amount = ease(t, start, start + .32);
  return <div style={{
    ...box(x, y), borderRadius: 14, background: bg, color, padding: '11px 15px',
    boxShadow: '0 10px 23px #122e5937', fontSize: 20, fontWeight: 700,
    transform: `translateY(${(1 - amount) * 18}px) scale(${.91 + amount * .09})`, opacity: amount,
  }}>{children}</div>;
}

function Home({t}) {
  const pressed = ease(t, beats.tap - .12, beats.tap) - ease(t, beats.tap, beats.tap + .14);
  const pulse = ease(t, beats.tap, beats.tap + .53);
  const device = pose(t);
  return <>
    <Heading t={t} start={t < beats.daily ? 0 : beats.daily}
      lines={t < beats.daily ? ['Who’s your', 'check-in person?'] : ['One tap.', 'I’m okay.']}/>
    <Phone {...device} scale={device.scale - .042 * pressed}>
      <Capture name={t < beats.tap ? 'home-ready' : 'home'}/>
      {pulse > 0 && pulse < 1 && <div style={{...box(38, 160, 164, 164),
        boxSizing: 'border-box', border: '3px solid #46b682', borderRadius: '50%',
        opacity: 1 - pulse, transform: `scale(${.91 + pulse * .43})`}}/>}
      {pulse > 0 && pulse < .98 && <div style={{...box(38, 160, 164, 164),
        boxSizing: 'border-box', border: '1px solid #46b682', borderRadius: '50%',
        opacity: (1 - pulse) * .65, transform: `scale(${1 + pulse * .72})`}}/>}
    </Phone>
    {t >= beats.tap && <Chip t={t} start={beats.tap} x={315} y={649} color="#176842" bg="#e5fbef">✓ Checked in</Chip>}
  </>;
}

function Circle({t}) {
  const linked = ease(t, beats.circle + 1.78, beats.circle + 2.41);
  return <>
    <Heading t={t} start={beats.circle} lines={['Your people.', 'Your choice.']}/>
    <Phone {...pose(t)}>
      <Capture name="circle"/>
      <div style={{...box(12, 180, 216, 104), boxSizing: 'border-box', borderRadius: 14,
        border: '2px solid #2277e8', boxShadow: '0 0 0 4px #83bbff48', opacity: linked}}/>
    </Phone>
    <Chip t={t} start={beats.circle + 2.36} x={308} y={584} color="#09717b" bg="#e2f8fa">Jo joined your Circle</Chip>
  </>;
}

const reminders = [
  {time: beats.reminders, heading: ['Missed a', 'check-in?'], to: 'To Maya', detail: 'First reminder', message: 'Time to check in.'},
  {time: beats.again, heading: ['A second', 'reminder.'], to: 'To Maya', detail: 'After the grace period', message: 'Still time to check in.'},
  {time: beats.jo, heading: ['Still overdue?', 'Ask Jo.'], to: 'To Jo', detail: 'After both reminder windows', message: 'Please check on Maya.'},
];
function Handoff({t}) {
  const notice = reminders[t >= beats.jo ? 2 : t >= beats.again ? 1 : 0];
  const toJo = t >= beats.jo;
  const move = ease(t, notice.time, notice.time + .39);
  const exchange = ease(t, beats.jo, beats.jo + .47);
  const handoff = ease(t, beats.jo + .04, beats.jo + .54);
  return <>
    <AbsoluteFill style={{background: 'linear-gradient(141deg,#173d77,#0b2246)'}}/>
    <div style={{...box(-70, 333, 680, 310), borderRadius: '50%', border: '1px solid #abd7ff49',
      transform: `rotate(${-12 + exchange * 22}deg)`}}/>
    <Heading t={t} start={notice.time} dark lines={notice.heading}/>
    <Phone {...pose(t)} opacity={1 - exchange * .69}>
      <Capture name="home-ready"/>
    </Phone>
    {toJo && <Phone x={279 + (1 - exchange) * 211} y={592} scale={.95 + exchange * .08}
      tilt={17 - exchange * 9} turn={34 - exchange * 45} pitch={13 - exchange * 10}>
      <div style={{...box(0, 0, 240, 554), background: 'linear-gradient(155deg,#dbeaf8,#739dc6)'}}>
        <div style={{...box(25, 58, 190), color: '#244a6a', textAlign: 'center', fontSize: 33, fontWeight: 650}}>Jo’s phone</div>
      </div>
    </Phone>}
    {handoff > 0 && handoff < 1 && <div style={{
      ...box(42 + handoff * 267, 575, 172, 2), opacity: Math.sin(Math.PI * handoff) * .65,
      background: 'linear-gradient(90deg,transparent,#cbeaff)', transform: 'rotate(-12deg)',
    }}/>}
    <div key={notice.time} style={{
      ...box(63 + (1 - move) * (toJo ? -142 : 85), 490 + (1 - move) * 24, 414),
      opacity: move, padding: '17px 20px', boxSizing: 'border-box', background: '#fff',
      borderRadius: 20, boxShadow: '0 17px 32px #071b4f58', color: ink,
      transform: `rotate(${(1 - move) * (toJo ? -8 : 5)}deg)`,
    }}>
      <div style={{display: 'flex', gap: 11, alignItems: 'center', fontWeight: 700, color: cobalt, fontSize: 17}}>
        <Img src={icon} style={{width: 28, height: 28, borderRadius: 7}}/> PearTap · {notice.to}
      </div>
      <div style={{fontSize: 30, fontWeight: 730, letterSpacing: -1, marginTop: 10}}>{notice.message}</div>
      <div style={{fontSize: 17, marginTop: 5, color: '#516780'}}>{notice.detail}</div>
    </div>
    <Chip t={t} start={beats.jo + .24} x={44} y={755} bg="#e8f3ff">No location tracking</Chip>
  </>;
}

function MessageScreen({timing}) {
  return <div style={{padding: '34px 15px', color: ink, fontSize: 13}}>
    <div style={{fontWeight: 700, color: navy}}>New secret message</div>
    <div style={{fontSize: 26, lineHeight: 1.1, letterSpacing: -.9, fontWeight: 750, margin: '34px 0 19px'}}>
      {timing ? 'Delivery timing' : 'To Ben'}
    </div>
    {timing ? <>
      <div style={{borderRadius: 12, background: '#fff', padding: '13px 11px', marginBottom: 10, fontWeight: 600}}>○ &nbsp; After my full check-in plan</div>
      <div style={{borderRadius: 12, background: '#cbe3fd', padding: '13px 11px', fontWeight: 700, color: navy}}>◉ &nbsp; After my full plan + 48 hours</div>
      <div style={{fontSize: 12, lineHeight: 1.3, marginTop: 14}}>Delivery follows your check-in plan.</div>
    </> : <div style={{borderRadius: 14, background: '#fff', padding: 13, fontSize: 17, lineHeight: 1.45}}>
      Ben, there’s a letter for you in my blue notebook.<br/><br/>Love, Mum.
    </div>}
  </div>;
}
function Secret({t}) {
  const entered = ease(t, beats.secret, beats.secret + .47);
  const isTiming = t >= beats.timing;
  const focus = ease(t, beats.timing, beats.timing + .39);
  const photo = ease(t, beats.secret, beats.secret + .28);
  const recipientTurn = ease(t, beats.recipient - .19, beats.recipient) - ease(t, beats.recipient, beats.recipient + .28);
  const noteTurn = ease(t, beats.note - .17, beats.note) - ease(t, beats.note, beats.note + .27);
  const copy = t < beats.note ? ['For Ben, if I’m', 'no longer here.'] :
    isTiming ? ['Choose when', 'it can send.'] : ['A Secret', 'Message.'];
  const titleCue = t < beats.note ? beats.secret : isTiming ? beats.timing : beats.note;
  return <>
    <div style={{...box(0, 300, 540, 530), opacity: photo * .52 * (1 - focus), overflow: 'hidden',
      maskImage: 'linear-gradient(180deg,transparent,#000 20%,#000 78%,transparent)'}}>
      <Img src={staticFile('product-film/ben-letter.jpg')} style={{width: '100%', height: '100%', objectFit: 'cover', objectPosition: '53% 63%'}}/>
    </div>
    <Heading t={t} start={titleCue} lines={copy}/>
    <Phone x={272 + (1 - entered) * 167} y={594 + recipientTurn * 10} scale={1.04 + .11 * focus}
      tilt={-4 + 4 * focus + 5 * noteTurn} turn={-40 * (1 - entered) + 23 * recipientTurn - 18 * noteTurn}
      pitch={12 * (1 - entered) + 6 * noteTurn}>
      {t < beats.recipient ? <Capture name="messages"/> :
        t < beats.note ? <>
          <Capture name="recipient"/>
          <div style={{...box(25, 164, 166, 16), background: '#fafafa', color: ink,
            fontSize: 12, fontWeight: 650, opacity: ease(t, beats.recipient + .1, beats.recipient + .36)}}>Ben</div>
        </> : <MessageScreen timing={isTiming}/>}
    </Phone>
    {isTiming && <Chip t={t} start={beats.timing + .18} x={297} y={631} color={cobalt}>+ 48 hours</Chip>}
  </>;
}

function End({t}) {
  const pull = ease(t, beats.end, beats.end + .6);
  return <>
    <AbsoluteFill style={{background: 'linear-gradient(137deg,#1954a0,#0c2450 79%)'}}/>
    <div style={{...box(-230, 280, 1000, 520), borderRadius: '50%',
      border: '1px solid #a6d5ff6b', transform: 'rotate(-23deg)'}}/>
    <div style={{...box(37, 125, 435), color: '#fff'}}>
      <Img src={icon} style={{width: 69, borderRadius: 17}}/>
      <div style={{fontSize: 76, letterSpacing: -4.6, fontWeight: 740, marginTop: 14}}>PearTap.</div>
      <div style={{fontSize: 28, lineHeight: 1.1, color: '#dbedff', marginTop: 13}}>A daily check-in for people<br/>who live alone.</div>
    </div>
    <Phone x={316 + (1 - pull) * 150} y={722} scale={.94} tilt={-12 - (1 - pull) * 7}
      turn={-26 - (1 - pull) * 26} pitch={8 + (1 - pull) * 8}>
      <Capture name="home"/>
    </Phone>
  </>;
}

function Film() {
  const t = useCurrentFrame() / FPS;
  const scene = t < beats.circle ? <Home t={t}/> : t < beats.reminders ? <Circle t={t}/> :
    t < beats.secret ? <Handoff t={t}/> : t < beats.end ? <Secret t={t}/> : <End t={t}/>;
  return <AbsoluteFill>
    <div style={{width: 540, height: 960, overflow: 'hidden', position: 'relative', transformOrigin: '0 0',
      transform: 'scale(2)', background: 'linear-gradient(117deg,#f6fbff 11%,#e8f4fe 62%,#9abfe8)',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif'}}>
      <div style={{...box(-160, 324, 860, 480), transform: 'rotate(-23deg)',
        background: 'linear-gradient(0deg,transparent 9%,#b2cee742 37%,#ffffff89 60%,transparent 91%)'}}/>
      <div style={{...box(0, 650, 540, 310),
        background: 'radial-gradient(ellipse at 55% 95%,#4d82bd40,transparent 70%)'}}/>
      {scene}
    </div>
    <Audio src={staticFile('product-film/intro/alice-intro.m4a')}/>
  </AbsoluteFill>;
}

registerRoot(() => <Composition id="PearTapPhoneIntro" component={Film}
  width={1080} height={1920} fps={FPS} durationInFrames={DURATION * FPS}/>);
