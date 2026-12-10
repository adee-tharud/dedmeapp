import React from 'react';
import {AbsoluteFill,Composition,Img,registerRoot,staticFile,useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';
import {Jo,Daily,Type,Pic,box,icon,mix,smooth,ink,blue,cream,muted,sans} from './product-film-scenes';

const deep='#102e5d',ice='#e9f4ff',green='#216a49';
const clamp=v=>Math.min(1,Math.max(0,v));
function springIn(t,start,d=.41){
  const p=clamp((t-start)/d);
  return 1-(1-p)**3*Math.cos(p*Math.PI*1.2);
}
function Title({t,at,lines,x=32,y=100,size=58,color=ink,instant=false}){
  return <div style={{...box(x,y,540-x-16),color,fontSize:size,fontWeight:730,letterSpacing:-size*.056,lineHeight:1}}>
    {lines.map((line,i)=><div key={line} style={{overflow:'hidden',paddingBottom:4}}><div style={{transform:'translateY('+((instant?0:1-springIn(t,at+i*.045))*110)+'%)'}}>{line}</div></div>)}
  </div>;
}
function Frame({children,style}){
  return <div style={{...box(34,310,472,425),background:'#fffdfa',borderRadius:29,overflow:'hidden',boxShadow:'0 16px 40px -19px #182e4e65',...style}}>{children}</div>;
}
function Still({name,t=0}){
  return <div style={{...box(0,0,'100%','100%'),overflow:'hidden'}}><Pic name={name} style={{objectPosition:name==='jo'?'50% 30%':'center',transform:'scale('+mix(1.02,1.09,clamp(t/8))+')'}}/></div>;
}
function Hook({t}){
  const k=smooth(t,3.44,3.78);
  return <><Still name="jo" t={t}/><div style={{...box(0,0,'100%','100%'),clipPath:'polygon(0 0,'+(k*134-34)+'% 0,'+(k*134)+'% 100%,0 100%)'}}><Still name="ben-letter" t={t-3.55}/></div>
  <div style={{...box(0,0,'100%','100%'),background:'linear-gradient(transparent 39%,#0a172957 58%,#091a32ec 94%)'}}/>
  {t<3.52?<Title instant={t<.91} t={t} at={.91} x={31} y={617} size={57} color={cream} lines={t<.91?['If I miss','a check-in…']:['I want my','sister Jo to call.']}/>:<Title t={t} at={3.52} x={31} y={608} size={57} color={cream} lines={['If I’m gone,','there’s Ben.']}/>}</>;
}
function Routine({t}){
  if(t<10.83)return <><Title t={t} at={7.1} lines={['My circle.','My choice.']}/><Jo t={2.9+(t-7.1)*1.09}/></>;
  const privacy=t>=14.4;
  const demoTime=t<13.34?mix(7.2,11.1,clamp((t-10.83)/2.51)):11.1+(t-13.34);
  return <><Title t={t} at={privacy?14.4:10.83} lines={privacy?['No location','tracking.']:['Nine o’clock.','One tap.']}/><Daily t={demoTime}/></>;
}
const notices=[
  {at:18.84,head:['First,','remind me.'],text:'Time to check in.',sub:'First reminder',to:'Maya'},
  {at:21.45,head:['A second','reminder.'],text:'Still time to check in.',sub:'After my grace period',to:'Maya'},
  {at:24.04,head:['Then,','ask Jo.'],text:'Please check on Maya.',sub:'Still overdue after both windows',to:'Jo'},
];
function Notices({t}){
  const n=notices.filter(item=>t>=item.at).at(-1)||notices[0],i=notices.indexOf(n),j=i===2;
  const e=springIn(t,n.at);
  return <><AbsoluteFill style={{background:j?ice:deep}}/><Title t={t} at={n.at} lines={n.head} color={j?ink:cream} size={75}/>
  <Frame style={{top:375,height:261,transform:'translateX('+((1-e)*(j?420:-220))+'px) rotate('+((1-e)*(j?5:-4))+'deg)'}}>
  <Img src={icon} style={{...box(23,25,48,48),borderRadius:12}}/><Type x={81} y={35} size={25}>PearTap</Type>
  <Type x={24} y={99} size={22} color={blue}>To {n.to}</Type><Type x={24} y={140} size={34}>{n.text}</Type><Type x={25} y={205} size={19}>{n.sub}</Type></Frame>
  <div style={{...box(70,710,400,3),background:'#91abcd'}}>{notices.map((a,k)=><div key={a.at} style={{...box(k*200-18,-18,36,36),display:'grid',placeItems:'center',borderRadius:'50%',fontWeight:750,color:ink,background:k<=i?'#c9eaff':'#7692ae'}}>{a.to[0]}</div>)}</div></>;
}
function Legacy({t}){
  const reveal=smooth(t,28.34,28.83), lift=springIn(t,32.91,.50);
  return <><Still name="ben-letter" t={t-26.47}/><div style={{...box(0,0,'100%','100%'),background:'linear-gradient(#10203e4a,transparent 38%,#08162d94)'}}/>
  <div style={{...box(0,0,'100%','100%'),background:deep,opacity:reveal*.76}}/>
  <Title t={t} at={26.47} lines={['For Ben.']} color={cream} size={79}/>
  {t>=28.34&&<Title t={t} at={28.34} y={230} size={43} lines={['If I’m no longer here','to say it myself.']} color={cream}/>}
  <Frame style={{top:540,height:173,transform:'translateY('+((1-lift)*520)+'px) rotate('+((1-lift)*8)+'deg)'}}><Type x={24} y={22} size={17} color={blue}>Secret Message · Draft</Type><Type x={24} y={62} size={37}>To Ben</Type><Type x={24} y={123} size={18}>My son</Type></Frame></>;
}
function Letter({t}){
  const e=springIn(t,35.85,.46);
  const phrases=[
    [35.88,'Ben,'],[36.65,'there’s a letter inside\nmy blue notebook.'],[39.11,'Whenever you wish you\ncould call me, open it.'],[41.93,'Love, Mum.']
  ];
  return <><Still name="ben-letter" t={t-35.85}/><div style={{...box(0,0,'100%','100%'),background:'#15234245'}}/>
  <Frame style={{top:174,height:605,borderRadius:6,background:'#fff8e8',transform:'translateY('+((1-e)*260)+'px) rotate('+mix(6,-1.7,e)+'deg)'}}>
  <Type x={32} y={31} size={17} color={blue}>Secret Message · To Ben</Type><div style={{...box(31,75,401,1),background:'#d8c9ae'}}/>
  {phrases.map(([a,s],i)=><Type key={s} x={34} y={[112,178,302,457][i]} w={413} size={i===3?43:35} weight={400} style={{fontFamily:'Georgia, serif',lineHeight:1.17,letterSpacing:-1.2,fontStyle:i===3?'italic':'normal',opacity:smooth(t,a,a+.24),transform:'translateY('+((1-springIn(t,a))*10)+'px)'}}>{s}</Type>)}
  </Frame></>;
}
function Plan({t}){
  const delay=t>=50.1;
  const active=smooth(t,51.66,51.93);
  const e=springIn(t,43.45);
  return <><Title t={t} at={delay?50.1:43.45} lines={delay?['An extra','two days.']:['I choose','the timing.']}/>
  <Frame style={{top:330,height:422,transform:'translateX('+((1-e)*340)+'px)'}}>
    <Type x={25} y={29} size={18} color={blue}>Secret Message · For Ben</Type>
    <Type x={25} y={75} size={31}>{delay?'Delivery timing':'My check-in plan'}</Type>
    {delay?['After my full check-in plan','After my full plan + 48 hours'].map((s,i)=><div key={s} style={{...box(23,145+i*76,425,63),borderRadius:16,background:i?'#daebff':'#f1f4f6',padding:'18px 14px',boxSizing:'border-box',fontSize:22,fontWeight:560}}>{i?'◉':'○'}　{s}</div>):
    <><Type x={25} y={150} size={19} color={muted}>Delivery can proceed when</Type>
    <Type x={25} y={192} w={416} size={27}>Jo reports an emergency</Type>
    <Type x={26} y={241} size={18} color={muted}>or</Type>
    <Type x={25} y={281} w={416} size={26}>Her response window expires.</Type></>}
    <Type x={25} y={339} size={22} color={green} style={{opacity:active}}>✓　Message active</Type>
  </Frame></>;
}
function End({t}){
  return <><AbsoluteFill style={{background:'linear-gradient(127deg,#1b5492,#10274f 76%)'}}/>
    <Img src={icon} style={{...box(33,149,96,96),borderRadius:24,transform:'scale('+mix(.72,1,springIn(t,52.67))+')'}}/>
    <Title t={t} at={52.69} y={301} size={82} lines={['PearTap.']} color={cream}/>
    <Title t={t} at={53.74} y={465} size={49} lines={['Who would','you choose?']} color={cream}/>
    <Type x={35} y={725} w={459} size={22} color="#d1e6fd">A daily check-in for people who live alone.</Type></>;
}
function Film(){
  const t=useCurrentFrame()/30;
  return <AbsoluteFill><div style={{width:540,height:960,position:'relative',overflow:'hidden',transform:'scale(2)',transformOrigin:'0 0',fontFamily:sans,background:'linear-gradient(110deg,#f6fbfe,#e7f2fb 67%,#aec9e1)',color:ink}}>
    {t<7.1?<Hook t={t}/>:t<18.84?<Routine t={t}/>:t<26.47?<Notices t={t}/>:t<35.85?<Legacy t={t}/>:t<43.45?<Letter t={t}/>:t<52.67?<Plan t={t}/>:<End t={t}/>}
  </div><Audio src={staticFile('product-film/maya-mix.m4a')}/></AbsoluteFill>;
}
registerRoot(()=> <Composition id="MayasPlan" component={Film} width={1080} height={1920} fps={30} durationInFrames={1692}/>);
