import React from 'react';
import {AbsoluteFill, Composition, Img, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';
import {Daily, Message, Jo, Type, Pic, icon, box, smooth, mix, ink, blue, cream, muted, sans} from './product-film-scenes';

const white = '#fffdf9';
const deep = '#102f66';
const paper = '#e9f4fc';
const clamp = x => Math.max(0,Math.min(1,x));
function snap(t,start,seconds=.39) {
  const u=clamp((t-start)/seconds);
  return 1-Math.pow(1-u,3)*Math.cos(u*Math.PI*1.15);
}
function Lines({t,at,lines,x=35,y=110,size=56,color=ink,instant=false}) {
  return <div style={{...box(x,y,540-x-18),fontSize:size,fontWeight:740,letterSpacing:-size*.059,lineHeight:.99,color}}>
    {lines.map((line,i)=>{
      const k=instant?1:snap(t,at+.043*i,.34);
      return <div key={line} style={{overflow:'hidden',padding:'0 4px 5px 0'}}>
        <div style={{transform:'translateY('+((1-k)*110)+'%)'}}>{line}</div>
      </div>;
    })}
  </div>;
}
function Opening({t}) {
  const pull=smooth(t,2.76,3.13);
  const bump=smooth(t,1.28,1.58);
  return <>
    {t<3.13 && <div style={{...box(mix(0,36,pull),mix(0,326,pull),mix(540,468,pull),mix(960,428,pull)),borderRadius:32*pull,overflow:'hidden'}}>
      <Pic name="jo" style={{objectPosition:'50% 31%',transform:'scale('+mix(1.11,1.02,bump)+')'}}/>
      <div style={{...box(0,0,'100%','100%'),background:'linear-gradient(0deg,#071b39ef 3%,#081932a3 30%,transparent 66%)'}}/>
      {t<1.32?<Lines instant t={t} at={0} lines={['If you missed','a check-in…']} x={32} y={625} size={62} color={white}/>:
      <div style={{opacity:1-pull}}><Lines t={t} at={1.32} lines={['Who would','you call?']} x={32} y={585} size={78} color={white}/></div>}
    </div>}
    {t>=2.96&&<div style={{opacity:smooth(t,2.96,3.13)}}><Lines t={t} at={2.96} lines={['You choose.']}/><Jo t={t}/></div>}
  </>;
}
function Hit({t,at,x,y}){
  const u=clamp((t-at)/.5);
  if(!u||u===1)return null;
  return <div style={{...box(x-46,y-46,92,92),boxSizing:'border-box',border:'3px solid #2277e8',borderRadius:'50%',opacity:(1-u)*.75,transform:'scale('+(.5+3.9*u)+')'}}/>;
}
function Morning({t}){
  const privacy=t>=11.94;
  const punch=smooth(t,10.96,11.09)-smooth(t,11.09,11.36);
  const settle=snap(t,7.13,.43);
  return <>
    <Lines t={t} at={privacy?11.94:7.13} lines={privacy?['No location','tracking.']:['One tap','at nine.']} size={65}/>
    <div style={{...box(0,0,540,960),transformOrigin:'270px 537px',transform:'translateX('+((1-settle)*155)+'px) scale('+(1-.055*punch)+') rotate('+((1-settle)*4)+'deg)'}}><Daily t={t}/></div>
    <Hit t={t} at={11.10} x={270} y={540}/>
  </>;
}
const alerts=[
  {at:16.44,title:['First, a','reminder.'],who:'To Maya',message:'Time to check in.',detail:'Daily check-in'},
  {at:19.58,title:['Then,','another.'],who:'To Maya',message:'Your second reminder.',detail:'After the grace period'},
  {at:22.83,title:['Still','overdue?'],who:'To Jo',message:'Please check on Maya.',detail:'Confirm she’s okay or needs help'},
];
function AlertScene({t}){
 const i=t<19.58?0:t<22.83?1:2;
 const a=alerts[i], k=snap(t,a.at,.38);
 const wipe=smooth(t,22.83,23.12);
 return <>
   <div style={{...box(0,0,540,960),background:deep}}/>
   <div style={{...box(0,0,540,960),background:paper,clipPath:'inset(0 '+(100*(1-wipe))+'% 0 0)'}}/>
   <Lines t={t} at={a.at} lines={a.title} color={i===2?ink:white} size={75}/>
   <div style={{...box(32,366,467,275),borderRadius:30,transform:'translateX('+((1-k)*(i===2?450:-260))+'px) rotate('+((1-k)*-6)+'deg)',background:cream,boxShadow:'0 20px 58px #07193433'}}>
     <Img src={icon} style={{...box(26,25,52,52),borderRadius:15}}/>
     <Type x={91} y={37} size={25}>PearTap</Type>
     <Type x={26} y={109} size={22} color={blue}>{a.who}</Type>
     <Type x={25} y={150} size={33}>{a.message}</Type>
     <Type x={26} y={219} size={20} color={muted}>{a.detail}</Type>
   </div>
   <div style={{...box(65,698,410,4),background:i===2?'#c3d4e5':'#45618d',borderRadius:4}}>
     <div style={{width:mix(0,100,smooth(t,16.44,23.02))+'%',height:4,background:i===2?blue:'#a6daff'}}/>
     {['M','M','J'].map((letter,n)=><div key={n} style={{...box(n*4*51.25-16,-15,34,34),display:'grid',placeItems:'center',fontSize:15,fontWeight:700,borderRadius:'50%',background:n<=i?'#cae9ff':'#466389',color:n<=i?ink:white}}>{letter}</div>)}
   </div>
 </>;
}
function Secret({t}){
 const enter=snap(t,24.95,.41);
 const timing=t>=29.81;
 return <>
   <Lines t={t} at={timing?29.81:24.95} lines={timing?['Your words.','Your timing.']:['For one','person.']} size={64}/>
   <div style={{...box(0,0,540,960),transformOrigin:'265px 570px',transform:'perspective(850px) translateY('+((1-enter)*120)+'px) rotateX('+((1-enter)*19)+'deg)'}}><Message t={t}/></div>
   {t>=33.98&&t<34.73&&<Hit t={t} at={34.2} x={89} y={609}/>}
 </>;
}
function Close({t}){
 const k=snap(t,37.34,.43);
 return <>
   <div style={{...box(0,0,540,960),background:'linear-gradient(140deg,#1a5498,#102b5b 80%)',clipPath:'circle('+mix(12,125,k)+'% at 50% 55%)'}}/>
   <Img src={icon} style={{...box(34,135,100,100),borderRadius:26,transform:'translateY('+((1-k)*85)+'px) rotate('+((1-k)*-15)+'deg)'}}/>
   <Lines t={t} at={37.52} lines={['PearTap.']} y={274} size={91} color={white}/>
   <Lines t={t} at={38.33} lines={['A daily check-in','for people who','live alone.']} y={446} size={49} color="#e5f2ff"/>
   <Type x={35} y={745} size={24} color="#cee7ff" style={{opacity:smooth(t,39.3,39.65)}}>Who’s your check-in person?</Type>
 </>;
}
function MotionFilm(){
 const t=useCurrentFrame()/30;
 return <AbsoluteFill><div style={{width:540,height:960,transform:'scale(2)',transformOrigin:'0 0',position:'relative',overflow:'hidden',fontFamily:sans,color:ink,background:'linear-gradient(110deg,#f7fbff,#e5f2fc 70%,#b3cde6)'}}>
 {t<7.13?<Opening t={t}/>:t<16.44?<Morning t={t}/>:t<24.95?<AlertScene t={t}/>:t<37.34?<Secret t={t}/>:<Close t={t}/>}
 </div><Audio src={staticFile('product-film/motion-mix.m4a')}/></AbsoluteFill>;
}
registerRoot(()=> <Composition id="PearTapMotion" component={MotionFilm} width={1080} height={1920} fps={30} durationInFrames={1245}/>);
