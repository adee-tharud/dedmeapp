import React from 'react';
import {Audio} from '@remotion/media';
import {AbsoluteFill, Composition, Easing, Img, Series, interpolate, registerRoot, staticFile, useCurrentFrame} from 'remotion';

const FPS = 30;
const durations = [4.6, 4.5, 3.3, 6.8, 2.5, 3.8];
const navy = '#142a50';
const cobalt = '#1256db';
const cream = '#fff7e8';
const white = '#fff';
const sky = '#e8f4fe';
const green = '#217853';
const asset = (name) => staticFile('check-in-reel/' + name);
const box = (left, top, width, height) => ({position: 'absolute', left, top, width, height});

function ease(value, start, end) {
  return interpolate(value, [start, end], [0, 1], {
    extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic),
  });
}

function enter(time, delay = 0, travel = 28) {
  const progress = ease(time, delay, delay + .55);
  return {opacity: progress, transform: 'translateY(' + (1 - progress) * travel + 'px)'};
}

function Brand({large = false, color = white}) {
  return <div style={{display: 'flex', alignItems: 'center', gap: large ? 30 : 16, color, fontWeight: 800,
    letterSpacing: large ? -7 : -2, fontSize: large ? 120 : 50}}>
    <Img src={asset('app-icon.png')} style={{width: large ? 126 : 58, height: large ? 126 : 58,
      borderRadius: large ? 31 : 15, border: '2px solid #ffffff35'}} />
    PearTap
  </div>;
}

function Icon({name, color = 'currentColor', size = 58}) {
  const paths = {
    heart: 'M20 33 6 20A8 8 0 0 1 20 11 8 8 0 0 1 34 20Z',
    check: 'm8 20 8 8 16-16',
    bell: 'M8 27h24l-3-5v-7a9 9 0 0 0-18 0v7Zm9 4a3 3 0 0 0 6 0',
    person: 'M8 32v-4a7 7 0 0 1 7-7h10a7 7 0 0 1 7 7v4M20 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z',
    clock: 'M20 6a14 14 0 1 0 0 28 14 14 0 0 0 0-28Zm0 6v9l6 4',
  };
  return <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <path d={paths[name]} stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}

function Photo({name, time, origin = '68% 48%', drift = 0.045, shade}) {
  return <AbsoluteFill>
    <Img src={asset(name + '.jpg')} style={{width: '100%', height: '100%', objectFit: 'cover',
      transformOrigin: origin, transform: 'scale(' + (1.015 + drift * Math.min(time / 4.5, 1)) + ')'}} />
    {shade && <AbsoluteFill style={{background: shade}}/>}
  </AbsoluteFill>;
}

function Headline({children, top = 202, color = navy, time, size = 100}) {
  return <div style={{...box(77, top, 920), color, fontSize: size, fontWeight: 800, letterSpacing: -.062 * size,
    lineHeight: .98, whiteSpace: 'pre-line', ...enter(time, .02)}}>{children}</div>;
}

function Phone({children, style, background = sky}) {
  return <div style={{borderRadius: 55, padding: 13, background: '#101a2a', boxShadow: '0 38px 85px #0a19384f, inset 0 0 0 2px #dceaff50',
    ...style}}>
    <div style={{height: '100%', borderRadius: 43, overflow: 'hidden', background, position: 'relative'}}>
      <div style={{...box(0, 19, '100%'), display: 'flex', justifyContent: 'space-between', boxSizing: 'border-box',
        padding: '0 26px', color: navy, fontSize: 19, fontWeight: 750}}>
        <span>9:41</span><span>••• ▰</span>
      </div>
      {children}
    </div>
  </div>;
}

function AppFooter({items, color = cobalt}) {
  return <div style={{position: 'absolute', bottom: 0, height: 74, left: 0, right: 0, display: 'flex', alignItems: 'center',
    justifyContent: 'space-around', background: white, borderTop: '1px solid #dbe8f1', fontSize: 15, color: '#66758d', fontWeight: 700}}>
    {items.map((item, index) => <span key={item} style={{color: index ? undefined : color}}>{item}</span>)}
  </div>;
}

function Opening() {
  const time = useCurrentFrame() / FPS;
  return <AbsoluteFill>
    <Photo name="intro" time={time}
      shade="linear-gradient(110deg, #111e1c9c 0%, #1625202e 38%, transparent 58%), linear-gradient(0deg, #07162e6b, transparent 26%)"/>
    <div style={{...box(77, 131, 470), ...enter(time)}}><Brand/></div>
    <Headline top={255} time={time} color={cream} size={117}>{'My place.\nMy pace.'}</Headline>
    <div style={{...box(79, 965, 292), boxSizing: 'border-box', padding: '19px 21px', display: 'flex', alignItems: 'center',
      gap: 13, background: '#fff8e8f5', borderRadius: 24, color: navy, boxShadow: '0 16px 44px #0003', ...enter(time, 2.25)}}>
      <Icon name="heart" size={35} color={cobalt}/>
      <div style={{fontSize: 27, fontWeight: 800}}>Daily check-in</div>
    </div>
  </AbsoluteFill>;
}

function CheckIn() {
  const time = useCurrentFrame() / FPS;
  const checked = time >= 2.58;
  const press = ease(time, 2.34, 2.54) - ease(time, 2.55, 2.82);
  const ring = ease(time, 2.49, 3.02);
  return <AbsoluteFill style={{background: 'radial-gradient(ellipse at 53% 61%, #fafeff 0%, #e6f5ff 38%, #badbff 100%)'}}>
    <Headline time={time} size={111}>{'One tap a day.'}</Headline>
    <div style={{...box(83, 331, 840), color: '#33577e', fontSize: 45, fontWeight: 600, ...enter(time, .14)}}>
      Check in on your schedule.
    </div>
    <Phone style={{...box(301, 452, 452, 954), ...enter(time, .13, 66)}} background={sky}>
      <div style={{...box(29, 74, 360), color: navy}}>
        <div style={{fontSize: 25, fontWeight: 850}}>PearTap</div>
        <div style={{fontSize: 38, fontWeight: 850, marginTop: 30, letterSpacing: -1.7, lineHeight: 1.06}}>A little moment<br/>for yourself.</div>
        <div style={{fontSize: 18, color: '#587091', marginTop: 12}}>How are you today?</div>
      </div>
      <div style={{...box(69, 290, 288, 288), borderRadius: '50%', display: 'grid', placeItems: 'center',
        background: checked ? '#d2f4df' : '#cae5ff', boxShadow: checked ? 'inset 0 0 0 11px #e0f8eb' : 'inset 0 0 0 11px #d9ecff'}}>
        <div style={{width: 228, height: 228, borderRadius: '50%', background: white, display: 'grid', placeContent: 'center',
          placeItems: 'center', color: checked ? green : navy, border: '1px solid #ffffffad',
          boxShadow: '0 14px 30px #2462bf20', transform: 'scale(' + (1 - .09 * press) + ')'}}>
          <Icon name={checked ? 'check' : 'heart'} color={checked ? green : cobalt} size={63}/>
          <strong style={{fontSize: 35, letterSpacing: -1.2, marginTop: 3}}>I’m okay</strong>
          <span style={{fontWeight: 700, fontSize: 18, marginTop: 5}}>{checked ? 'Checked in' : 'Tap to check in'}</span>
        </div>
        {time >= 2.49 && time <= 3.02 && <div style={{...box(16, 16, 256, 256), borderRadius: '50%', border: '3px solid #40af7b',
          transform: 'scale(' + (0.85 + .44 * ring) + ')', opacity: 1 - ring}}/>}
      </div>
      <div style={{...box(33, 626, 360), color: navy, textAlign: 'center', fontWeight: 740, fontSize: 20}}>
        One tap. Then back to your day.
      </div>
      <div style={{...box(24, 704, 378), borderRadius: 21, background: white, padding: '17px 20px', boxSizing: 'border-box',
        display: 'flex', justifyContent: 'space-between', color: navy, fontSize: 20}}>
        <span>Your rhythm<br/><strong>Every day</strong></span><span>Reminder<br/><strong>9:00 AM</strong></span>
      </div>
      <AppFooter items={['Home', 'Messages', 'Circle', 'Settings']}/>
    </Phone>
  </AbsoluteFill>;
}

function TrustedContact() {
  const time = useCurrentFrame() / FPS;
  return <AbsoluteFill>
    <Photo name="daughter" time={time} origin="67% 46%"
      shade="linear-gradient(0deg, #2d191c5e, transparent 36%), linear-gradient(180deg,#fff0d25c,transparent 32%)"/>
    <Headline time={time} size={93} top={167}>{'Someone in\nyour corner.'}</Headline>
    <Phone style={{...box(77, 457, 460, 824), ...enter(time, .17, 46)}} background="#f4fbfc">
      <div style={{...box(28, 76, 365), color: navy}}>
        <div style={{fontSize: 49, fontWeight: 850, lineHeight: .99, letterSpacing: -2.6}}>A quiet kind<br/>of care.</div>
        <div style={{fontSize: 23, color: '#4c647c', marginTop: 14, lineHeight: 1.3}}>
          You don’t need to check in for them. Just be here when it matters.
        </div>
      </div>
      <div style={{...box(21, 319, 392, 196), borderRadius: 26, background: white, boxSizing: 'border-box', padding: '23px 21px',
        boxShadow: '0 10px 34px #2048571c', border: '1px solid #dcecef', color: navy}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 15}}>
          <span style={{display: 'grid', placeItems: 'center', width: 58, height: 58, borderRadius: '50%',
            background: '#dbedff', color: cobalt, fontWeight: 800, fontSize: 30}}>M</span>
          <span style={{fontWeight: 800, fontSize: 30}}>Maya<br/><small style={{fontWeight: 600, color: '#597088', fontSize: 18}}>Parent</small></span>
        </div>
        <div style={{marginTop: 22, borderRadius: 10, padding: '10px 8px', color: '#147784', background: '#dff6f7',
          fontSize: 21, fontWeight: 800, ...enter(time, .65, 8)}}>Last check-in: Today, 9:05 AM</div>
      </div>
      <AppFooter items={['Watching', 'Alerts', 'Settings']} color="#007c86"/>
    </Phone>
  </AbsoluteFill>;
}

const steps = [
  {icon: 'clock', title: 'You miss a check-in', detail: 'You’re past your scheduled time.', delay: .08, tint: '#e0eeff', color: cobalt},
  {icon: 'bell', title: 'PearTap reminds you', detail: 'You have time to check in.', delay: .65, tint: '#e0eeff', color: cobalt},
  {icon: 'person', title: 'Your contact is asked to check on you', detail: 'If you stay overdue after the reminder windows.', delay: 3.42, tint: '#dbf5eb', color: green},
];

function Reminders() {
  const time = useCurrentFrame() / FPS;
  return <AbsoluteFill style={{background: 'radial-gradient(ellipse at top left, #f8fcff 0%, #e4f2ff 68%, #d2e9ff 100%)'}}>
    <Headline time={time} top={180} size={110}>{'Reminders\ncome first.'}</Headline>
    {steps.map(({icon, title, detail, delay, tint, color}, index) => <div key={icon} style={{
      ...box(77, 500 + index * 292, 926, 243), display: 'flex', alignItems: 'center', boxSizing: 'border-box',
      padding: '29px 38px', gap: 31, background: white, borderRadius: 41, border: '1px solid #d2e5f7',
      boxShadow: '0 18px 55px #193f6b10', ...enter(time, delay, 36),
    }}>
      <div style={{display: 'grid', placeItems: 'center', flex: '0 0 115px', height: 115, borderRadius: 34, background: tint}}>
        <Icon name={icon} color={color} size={68}/>
      </div>
      <div>
        <div style={{color: navy, fontWeight: 850, letterSpacing: -1.7, fontSize: 51, lineHeight: 1.01}}>{title}</div>
        <div style={{color: '#466484', fontWeight: 600, fontSize: 33, marginTop: 13, lineHeight: 1.15}}>{detail}</div>
      </div>
    </div>)}
  </AbsoluteFill>;
}

function BackToDay() {
  const time = useCurrentFrame() / FPS;
  return <AbsoluteFill>
    <Photo name="garden" time={time} drift={.08}
      shade="linear-gradient(120deg,#1c2522a1 0%,#23271426 50%,transparent 66%)"/>
    <Headline time={time} color={cream} top={230} size={115}>{'Then back\nto your day.'}</Headline>
  </AbsoluteFill>;
}

function EndCard() {
  const time = useCurrentFrame() / FPS;
  return <AbsoluteFill style={{background: 'radial-gradient(ellipse at 50% 45%, #2872f1, #1355d8 60%, #1743a9)',
    color: white, overflow: 'hidden'}}>
    {[980, 1240, 1510].map((size) => <div key={size} style={{...box((1080-size)/2, (1550-size)/2, size, size),
      borderRadius: '50%', border: '2px solid #dbedff28', transform: 'scale(' + (.96 + time * .012) + ')'}}/>)}
    <div style={{...box(0, 532, 1080), display: 'flex', justifyContent: 'center', ...enter(time)}}><Brand large/></div>
    <div style={{...box(60, 802, 960), textAlign: 'center', fontSize: 121, letterSpacing: -8, fontWeight: 850,
      lineHeight: .98, color: cream, ...enter(time, .24)}}>One tap a day.</div>
    <div style={{...box(82, 981, 916), textAlign: 'center', fontSize: 46, lineHeight: 1.2,
      fontWeight: 600, ...enter(time, .45)}}>Daily check-ins for people<br/>who live on their own.</div>
    <div style={{...box(0, 1240, 1080), display: 'flex', justifyContent: 'center', ...enter(time, .8)}}>
      <div style={{background: white, color: '#173d9d', borderRadius: 70, padding: '21px 39px', fontWeight: 790, fontSize: 36}}>
        Follow for launch updates
      </div>
    </div>
  </AbsoluteFill>;
}

const captions = [
  [.23, 1.77, 'I like living on my own.'],
  [1.77, 4.26, 'And I like having someone\nin my corner.'],
  [4.72, 8.55, 'With PearTap, I tap once a day\nto say, “I’m okay.”'],
  [9.28, 11.98, 'My daughter can see\nmy last check-in in the app.'],
  [12.48, 15.39, 'If I miss a check-in,\nPearTap reminds me first.'],
  [15.39, 19.02, 'If I’m still overdue,\nit asks her to check on me.'],
];

function Captions() {
  const t = useCurrentFrame() / FPS;
  const cue = captions.find(([start, end]) => start <= t && t < end);
  return cue ? <div style={{...box(0, 1494, 1080), display: 'flex', justifyContent: 'center', pointerEvents: 'none'}}>
    <div style={{maxWidth: 860, background: '#15263cee', borderRadius: 22, padding: '18px 26px', color: white, fontSize: 42,
      lineHeight: 1.15, fontWeight: 650, textAlign: 'center', whiteSpace: 'pre-line'}}>{cue[2]}</div>
  </div> : null;
}

function Reel() {
  const scenes = [Opening, CheckIn, TrustedContact, Reminders, BackToDay, EndCard];
  return <AbsoluteFill style={{background: navy, fontFamily: 'Arial, Helvetica, sans-serif'}}>
    <Series>
      {scenes.map((Scene, index) => <Series.Sequence key={Scene.name} durationInFrames={Math.round(durations[index]*FPS)} premountFor={FPS}>
        <Scene/>
      </Series.Sequence>)}
    </Series>
    <Captions/>
    <Audio src={asset('mix.m4a')}/>
  </AbsoluteFill>;
}

registerRoot(() => <Composition id="CheckInReel" component={Reel} width={1080} height={1920} fps={FPS}
  durationInFrames={durations.reduce((sum, duration) => sum + Math.round(duration * FPS), 0)}/>);
