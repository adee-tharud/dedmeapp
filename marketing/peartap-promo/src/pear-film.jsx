import React from 'react';
import {AbsoluteFill, Composition, Img, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';
import {Phone} from './device';
import {Art, Screen, slides, blue, navy, teal, green, at, row, icon} from './pear-scenes';

const cuts = [0,4,8,12,16,22,27,32,36,42,49,56,60];
const order = [0,2,1,3,4,5,6,7,8,9,10,11];
const copy = [...slides];
copy[1] = ['One tap.', '“I’m okay.”', 'Jo can see when Maya last checked in.'];
copy[2] = ['Choose your', 'caregiver.', 'Maya invites her sister Jo. Jo accepts.'];
copy[3] = ['Leave a', 'Secret Message.', 'Maya chooses her son Ben to receive it.'];
copy[5] = ['Message active.', 'Still private.', 'Maya’s note stays encrypted until her check-in plan allows delivery.'];
copy[6] = ['Miss a check-in?', 'Two reminders.', 'Maya has time to respond after each one.'];
copy[7] = ['Still overdue?', 'Jo gets an alert.', 'A 36-hour welfare check begins.'];
copy[8] = ['Jo checks', 'on Maya.', 'If Maya checks in or Jo confirms she’s safe, the pending send is cancelled.'];
copy[9] = ['When does', 'the note send?', 'Either event allows delivery. You can add a 48-hour wait to both.'];
copy[10] = ['For Ben.', 'From Mum.', 'Only Ben gets the email. Jo can’t read the note through her caregiver account.'];

const clamp = x => Math.max(0,Math.min(1,x));
const rise = (t,start=0,length=.65) => 1-Math.pow(1-clamp((t-start)/length),4);
const smooth = x => (1-Math.cos(Math.PI*clamp(x)))/2;

function Stage({time,scene}) {
  const dark = smooth((time-15.5)/.85)-smooth((time-21.6)/.8)+smooth((time-48.5)/.85);
  const sea = [1,2,7,8].includes(scene);
  return <AbsoluteFill style={{background:'linear-gradient(115deg,#fcfeff,#e6f3ff 63%,#91c4ff)'}}>
    <AbsoluteFill style={{background:'linear-gradient(110deg,#fff,#dbf5ff 64%,#80e4db)',opacity:sea?.8:0}}/>
    <AbsoluteFill style={{background:'linear-gradient(125deg,#091f51,#103f9a 59%,#1b79f0)',opacity:dark}}/>
    <div style={{...at(368+60*Math.sin(time*.65),-100,1080,960),background:'radial-gradient(ellipse,#fff9,transparent 68%)',opacity:.7-.45*dark}}/>
    {[470,392,313,236].map((r,index)=>{
      const size=r*(1+.055*Math.sin(time*1.5+index*.65));
      return <div key={r} style={{...at(860-size+20*Math.cos(time*.8),338-size,size*2,size*2),
        borderRadius:'50%',border:'1.4px solid #ffffff88',boxShadow:'0 18px 65px #164f9114',
        background:'linear-gradient(115deg,#ffffff26,#ffffff02)',transform:`rotate(${time*12}deg)`}}>
        <div style={{...at(size-4,-4,8,8),background:'#fff',borderRadius:8,boxShadow:'0 0 18px white'}}/>
      </div>;
    })}
  </AbsoluteFill>;
}

function Product({scene,t,exit}) {
  const artwork = React.Children.toArray(Art({i:scene}).props.children);
  const items = [4,6,9,10].includes(scene) ? [Art({i:scene})] : artwork;
  return items.map((item,index)=>{
    const {page,x=865,y=345,scale=1,angle=0} = item.props;
    if(page){
      const companion=scene===1 && page==='watch';
      const enter=rise(t,companion?1.15:index*.09,.95);
      const focus=scene===1 && page==='done' ? 1-smooth((t-1.1)/.85) : 0;
      const press=scene===1 && page==='done' ? rise(t,.76,.24)-rise(t,1,.25) : 0;
      const tilt=angle+Math.sin(t*.88)*1.8;
      const pulse=rise(t,1,.85);
      const showTap=scene===1 && page==='done';
      const yaw = Math.sign(angle) * Math.min(24, Math.abs(angle) * 2.5);
      const turn = yaw + 5 * Math.sin(t * 1.1) - (1 - enter) * 50 + exit * 35;
      return <Phone key={page} faceDensity={page === 'note' ? 4 : 3} x={x+focus*140+(1-enter)*195+exit*125}
        y={y+Math.sin(t*1.3)*5+(1-enter)*63+focus*32} scale={scale*(.84+.16*enter+.35*focus-.055*press+.008*t)}
        tilt={tilt+(1-enter)*13-12*exit} turn={turn}
        pitch={3+12*(1-enter)-5*exit} opacity={enter*(1-exit)}>
        <AbsoluteFill style={{padding:'42px 14px',fontSize:11,background:'#e8f4fe',color:navy}}>
          <Screen page={showTap&&t<1?'home':page} time={t}/>
          {showTap&&<div style={{...at(114,241,42,42),background:'#1a66dd52',borderRadius:'50%',
            border:'2px solid white',opacity:rise(t,.48,.4)*(1-pulse),transform:`scale(${1+4*pulse})`}}/>}
          {showTap&&<div style={{...at(42,168,156,156),borderRadius:'50%',border:'3px solid '+green,
            opacity:t<1?0:1-pulse,transform:`scale(${1+.5*pulse})`}}/>}
        </AbsoluteFill>
      </Phone>;
    }
    const delay = [1.35,2.02,1.45,2.1,0,1.42,0,.83,.9,0,.1,0][scene];
    const pop=rise(t,delay,.65);
    if(scene===6||scene===9){
      const children=React.Children.toArray(item.props.children);
      const times=scene===6?[.1,1.4,2.9]:[.15,1.55,2.05];
      return React.cloneElement(item,{key:scene},children.map((child,j)=>{
        const value=rise(t,times[j],.62);
        return React.cloneElement(child,{style:{...child.props.style,opacity:value*(1-exit),
          transform:`translateY(${(1-value)*52-exit*45}px) scale(${.93+.07*value})`}});
      }));
    }
    const inbox=scene===10;
    return <AbsoluteFill key={index} style={{opacity:pop*(1-exit),transformOrigin:'852px 340px',
      transform:`perspective(1300px) translateY(${(1-pop)*72-exit*45}px) rotateX(${(1-pop)*-23}deg) scale(${.87+.13*pop+(inbox?.011*t:0)})`}}>
      {item}
    </AbsoluteFill>;
  });
}

function Film(){
  const time=useCurrentFrame()/30;
  const index=cuts.findLastIndex(start=>start<=time);
  const i=order[index];
  const t=time-cuts[index];
  const last=i===11;
  const exit=last?0:smooth((time-cuts[index+1]+.32)/.32);
  const dark=[4,10,11].includes(i);
  const accent=dark?'#a4e5ff':[1,2,7,8].includes(i)?teal:blue;
  const [first,second,detail]=copy[i];
  const mark=last?rise(t,0,.7):1;
  return <AbsoluteFill style={{background:navy}}>
    <div style={{...at(0,0,1200,675),transform:'scale(1.6)',transformOrigin:'top left',overflow:'hidden',
      fontFamily:'"Helvetica Neue",Arial,sans-serif',color:dark?'white':navy}}>
      <Stage scene={i} time={time}/>
      <div style={{...row,...at(78,last?163:59),fontWeight:750,fontSize:26,letterSpacing:-1,
        opacity:mark,transformOrigin:'left center',transform:`scale(${.7+.3*mark})`}}>
        <Img src={icon} style={{width:last?94:45,borderRadius:last?22:12}}/>{!last&&'PearTap'}
      </div>
      <div style={{...at(78,last?270:213,550),opacity:1-exit,transform:`translateX(${-50*exit}px)`}}>
        {[first,second].filter(Boolean).map((line,j)=>{
          const progress=i===0&&j===0?1:rise(t,.04+j*.18,.58);
          return <div key={line} style={{overflow:'hidden',paddingBottom:8,marginBottom:-8}}>
            <div style={{fontSize:last?102:[5,6,7,9].includes(i)?59:69,lineHeight:1.06,fontWeight:750,
              color:j?accent:undefined,letterSpacing:'-.052em',transform:`translateY(${110*(1-progress)}%)`}}>{line}</div>
          </div>;
        })}
        <div style={{fontSize:last?35:27,whiteSpace:'pre-line',width:466,lineHeight:1.32,letterSpacing:'-.02em',
          marginTop:25,color:dark?'#eaf6ff':'#405878',opacity:rise(t,.46,.52),
          transform:`translateY(${18*(1-rise(t,.46,.52))}px)`}}>{detail}</div>
      </div>
      <Product scene={i} t={t} exit={exit}/>
      {[16,22,27,36,49,56].map(cut=>{
        const sweep=(time-cut+.36)/.75;
        if(sweep<0||sweep>1)return null;
        return <div key={cut} style={{...at(-630+2100*sweep,-200,510,1100),transform:'rotate(24deg)',
          background:'linear-gradient(90deg,transparent,#f0faff73,transparent)'}}/>;
      })}
    </div>
    <Audio src={staticFile('pear-score.wav')}/>
  </AbsoluteFill>;
}
registerRoot(()=><Composition id="PearTapFilm" component={Film} width={1920} height={1080} fps={30} durationInFrames={1800}/>);
