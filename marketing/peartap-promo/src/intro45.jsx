import React from 'react';
import {AbsoluteFill, Composition, Easing, Img, interpolate, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';
import {Phone, Capture} from './device';

const blue = '#1059d6';
const navy = '#102c56';
const icon = staticFile('check-in-reel/app-icon.png');
const box = (left, top, width, height) => ({position:'absolute', left, top, width, height});
const ease = (time, start, end) => interpolate(time, [start,end], [0,1], {
  easing:Easing.bezier(.2,.76,.2,1), extrapolateLeft:'clamp', extrapolateRight:'clamp',
});
const card = {background:'white', borderRadius:20, boxShadow:'0 15px 45px #17487e22'};
const scenes = [
  [0, 'home', 'Live alone?', 'Check in daily.', 'Choose a time. Each day, tap “I’m okay.”'],
  [5.5, 'circle', 'Who would', 'you trust?', 'Invite someone to check on you. Maya’s sister Jo accepts.'],
  [10, 'remind', 'Missed a tap?', 'You get time.', 'PearTap sends you two reminders, with time to respond.'],
  [14, 'jo', 'Still overdue?', 'Jo gets a request.', 'PearTap asks Jo to check on you.'],
  [18, 'recipient', 'Leave a', 'Secret Message.', 'Choose who should receive it. Maya picks her son, Ben.'],
  [23, 'write', 'Write it now.', 'Keep it private.', 'PearTap encrypts your note on your phone.'],
  [28, 'privacy', 'One message.', 'One recipient.', 'PearTap emails the note only to Ben. Jo can’t read it through her caregiver account.'],
  [34, 'timing', 'Choose when', 'it can be sent.', 'An active note can be sent if Jo reports an emergency or the 36-hour window ends without a safety confirmation.'],
  [41, 'end', 'PearTap', '', 'A daily check-in for people who live alone.'],
];

function Label({children, delay, t, green=false}) {
  const show = ease(t,delay,delay+.45);
  return <div style={{...card, ...box(600,418), padding:'16px 24px', color:green?'#08734e':blue,
    opacity:show, transform:`translateY(${30*(1-show)}px)`, fontSize:23,fontWeight:700}}>{children}</div>;
}

function Notice({to, text, show, top}) {
  return <div style={{...card,...box(574,top,410),padding:22,opacity:show,
    transform:`translateY(${(1-show)*32}px)`}}>
    <div style={{display:'flex',alignItems:'center',gap:12,color:blue,fontSize:19,fontWeight:650}}>
      <Img src={icon} style={{width:30,borderRadius:8}}/>PearTap · {to}
    </div>
    <div style={{marginTop:12,fontSize:25,fontWeight:650}}>{text}</div>
  </div>;
}

function Screen({step,t}) {
  if (step==='home') {
    const pulse = ease(t,3,3.8);
    return <>
      <Capture name={t<3?'home-ready':'home'}/>
      <div style={{...box(38,160,164,164),borderRadius:'50%',border:'3px solid #20aa77',
        opacity:t<3?0:1-pulse,transform:`scale(${.85+.6*pulse})`}}/>
      {t<3 && <div style={{...box(142,260,34,34),borderRadius:'50%',background:'#185cd55c',
        border:'3px solid white',opacity:ease(t,2.3,2.7)}}/>}
    </>;
  }
  if (step==='circle') return <Capture name="circle"/>;
  if (step==='recipient') return <>
    <Capture name="recipient"/>
    {['Ben','ben@example.com'].map((value,i)=><div key={value} style={{...box(24,160+i*67,170,21),
      background:'#fafafa',fontSize:12,fontWeight:600,opacity:ease(t,.7+i,.95+i)}}>
      {value.slice(0,Math.floor(Math.max(0,t-.7-i)*16))}
    </div>)}
  </>;
  if (step==='write' || step==='timing') {
    const note = 'Ben,\nThere’s a letter for you in my blue notebook.\n\nLove, Mum';
    return <div style={{padding:'42px 15px',fontWeight:650,fontSize:13}}>
      New secret message
      <div style={{fontSize:25,letterSpacing:-1,margin:'32px 0 16px'}}>{step==='write'?'To Ben':'Delivery timing'}</div>
      {step==='write'?<div style={{background:'white',borderRadius:14,padding:15,fontSize:18,lineHeight:1.38,
        whiteSpace:'pre-line',minHeight:225,fontWeight:500}}>{note.slice(0,Math.floor(t*25))}</div>:
        ['After my full check-in plan','After my full plan + 48 hours'].map((option,i)=>{
          const selected = i===Number(t>2.6);
          return <div key={option} style={{background:selected?'#cde4ff':'white',padding:'18px 10px',
            borderRadius:12,marginBottom:10,border:'1px solid '+(selected?blue:'white'),fontSize:12}}>
            {selected?'◉  ':'○  '}{option}</div>;
        })}
    </div>;
  }
  return <Capture name={step==='privacy'?'messages':'home'}/>;
}

function Film() {
  const time = useCurrentFrame()/30;
  const index = scenes.findLastIndex(([start])=>time>=start);
  const [start,step,line,accent,detail] = scenes[index];
  const t=time-start;
  const end=step==='end';
  const enter=ease(t,0,.65);
  const exit=end?0:ease(time,scenes[index+1][0]-.3,scenes[index+1][0]);
  const progress=enter-exit;
  const zoom=['home','recipient','circle','write','timing','privacy'].includes(step)?ease(t,.45,1.7):0;
  const press=step==='home'?ease(t,2.86,3)-ease(t,3,3.25):0;
  const turn=(index%2?1:-1)*(24*(1-progress)+(end?18:8)*(1-zoom));
  const left=853+60*(1-progress);
  return <AbsoluteFill>
    <div style={{...box(0,0,1200,675),overflow:'hidden',transformOrigin:'top left',transform:'scale(1.6)',
      background:end?'linear-gradient(115deg,#0b2d66,#165adb)':'linear-gradient(117deg,#fbfdff 5%,#e7f4ff 66%,#c7e4ff)',
      color:end?'white':navy,fontFamily:'"Helvetica Neue",Arial,sans-serif'}}>
      {[280,345,410].map(radius=><div key={radius} style={{...box(853-radius,337-radius,radius*2,radius*2),
        borderRadius:'50%',border:'1px solid #6ca6ec42',background:'#90c3ff12',
        transform:`scale(${1+.05*Math.sin(time*1.4+radius)})`}}/>)}
      <div style={{...box(88,end?150:65),display:'flex',alignItems:'center',gap:12,fontWeight:700,fontSize:24}}>
        <Img src={icon} style={{width:end?90:40,borderRadius:end?22:10}}/>{!end && 'PearTap'}
      </div>
      <div style={{...box(88,end?260:195,510),opacity:index===0?1:progress,
        transform:`translateY(${index===0?0:24*(1-enter)-15*exit}px)`}}>
        <div style={{fontSize:end?94:59,lineHeight:1.08,fontWeight:750,letterSpacing:end?-5:-2.9}}>
          {line}<div style={{color:blue}}>{accent}</div>
        </div>
        <div style={{fontSize:end?34:27,lineHeight:1.32,width:455,letterSpacing:-.55,marginTop:25,
          color:end?'#e5f3ff':'#385678',opacity:ease(t,.12,.52)}}>{detail}</div>
      </div>
      <div style={{opacity:1-exit}}>
        <Phone x={left} y={338+zoom*(step==='recipient'?207:148)} scale={.91+.61*zoom-.035*press}
          tilt={turn*.26} turn={turn} pitch={-turn*.22}>
          <Screen step={step} t={t}/>
        </Phone>
        {step==='home' && <Label green t={t} delay={3.1}>✓ Checked in</Label>}
        {step==='circle' && <Label green t={t} delay={1.8}>✓ Jo accepted</Label>}
        {step==='remind' && <>
          <Notice to="Maya" text="Time to check in." show={ease(t,.3,.75)} top={196}/>
          <Notice to="Maya" text="Still time to check in." show={ease(t,2,2.45)} top={340}/>
        </>}
        {step==='jo' && <Notice to="Jo" text="Please check on Maya." show={ease(t,.3,.75)} top={260}/>}
        {step==='privacy' && <Label t={t} delay={1.6}>Recipient · Ben only</Label>}
        {step==='timing' && <Label t={t} delay={2.7}>Wait an extra 48 hours</Label>}
      </div>
    </div>
    <Audio src={staticFile('intro45.wav')}/>
  </AbsoluteFill>;
}
registerRoot(()=><Composition id="PearTap45" component={Film} fps={30} durationInFrames={1350} width={1920} height={1080}/>);
