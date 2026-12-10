import React from 'react';
import {AbsoluteFill, Composition, Img, Sequence, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';

const navy='#142949', blue='#1a5fd5', pale='#eaf3fb', muted='#526c86';
const font='-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
const icon=staticFile('check-in-reel/app-icon.png');
const photo=name=>staticFile('product-film/'+name+'.jpg');
const pos=(left,top,width,height)=>({position:'absolute',left,top,width,height});
const ease=(time,start,span=.55)=>1-Math.pow(1-Math.min(1,Math.max(0,(time-start)/span)),3);
const enter=(t,start=0,dist=24)=>({opacity:ease(t,start),transform:'translateY('+((1-ease(t,start))*dist)+'px)'});
const txt=(size,weight=600)=>({fontSize:size,fontWeight:weight,letterSpacing:-size*.045,lineHeight:1.08});
const center={display:'grid',placeItems:'center'};
const chip={borderRadius:18,background:'#fff',boxShadow:'0 4px 24px #132b491a',padding:'12px 16px',fontSize:19,fontWeight:650};
function Text({x=24,y,w=390,size=28,color=navy,children,weight=650,style}){
 return <div style={{...pos(x,y,w),...txt(size,weight),color,...style}}>{children}</div>;
}
function Picture({name,t,y='50%'}){
 return <Img src={photo(name)} style={{width:'100%',height:'100%',objectFit:'cover',objectPosition:'50% '+y,transform:'scale('+(1.035+.008*t)+')'}}/>;
}
function Card({children,t,top=300,height=435,bg='#fff',tilt=-1}){
 const e=ease(t,0,.6);
 return <div style={{...pos(38,top,464,height),borderRadius:36,overflow:'hidden',background:bg,boxShadow:'0 22px 36px -18px #25456b58, inset 0 0 0 1px #ffffff88',transform:'translateY('+((1-e)*30)+'px) rotate('+(tilt*(1-e))+'deg) scale('+(1-.024*(1-e))+')'}}>{children}</div>;
}
function Label({t,at=0,text,sub}){
 return <div style={{position:'absolute',left:18,bottom:18,...chip,...enter(t,at,12)}}>{text}{sub&&<div style={{fontSize:14,marginTop:4,color:muted}}>{sub}</div>}</div>;
}
function Avatar({size=58}){
 return <Img src={photo('jo')} style={{width:size,height:size,borderRadius:'50%',objectFit:'cover',objectPosition:'50% 22%'}}/>;
}
function Contact({t,invite=false}){
 return <Card t={t}><Picture name="jo" t={t} y="29%"/>
 <div style={{...pos(0,185,464,250),background:'linear-gradient(transparent,#081a2fbc)'}}/>
 <Text x={28} y={314} size={54} color="white">Jo.</Text><Text x={30} y={376} size={23} color="white">My sister</Text>
 {invite&&<div style={{position:'absolute',right:18,top:20,...chip,color:t>2.7?'#176149':navy,...enter(t,.2)}}>{t>2.7?'✓  Invitation accepted':'Invitation sent'}</div>}</Card>;
}
function CheckIn({t}){
 const app=ease(t,2.15,.5), checked=t>4.23;
 return <Card t={t} bg="#d9ebfc"><Picture name="coffee" t={t}/><Label t={t} text="9:00 AM" sub="My daily check-in"/>
 <div style={{...pos(0,0,464,435),...center,background:'radial-gradient(circle,#effaff,#c8e3fa)',opacity:app,transform:'scale('+(1.06-.06*app)+')'}}>
 <div style={{...center,width:265,height:265,borderRadius:'50%',background:checked?'#e0f4e7':'#d2e6fc',boxShadow:'0 0 0 17px #ffffff60'}}>
 <div style={{width:218,height:218,borderRadius:'50%',background:'white',...center,boxShadow:'0 9px 23px #13385a12',transform:'scale('+(1-.05*Math.max(0,1-Math.abs(t-4.18)/.16))+')'}}>
 <div style={{textAlign:'center'}}><div style={{fontSize:53,color:checked?'#26845a':blue}}>{checked?'✓':'♡'}</div><b style={txt(34)}>I’m okay</b><div style={{fontSize:17,color:muted,marginTop:5}}>{checked?'Checked in':'Tap to check in'}</div></div></div></div>
 {checked&&<Label t={t} at={4.23} text="✓  Checked in · 9:00 AM"/>}</div></Card>;
}
function Status({t}){
 return <Card t={t} height={324} top={326} bg="#fff"><Text y={30} size={19} color={muted}>Jo’s view</Text>
 <div style={{...pos(28,82,400),display:'flex',gap:18,alignItems:'center'}}><div style={{...center,width:70,height:70,borderRadius:24,background:'#dfedff',fontSize:33,color:blue}}>M</div><b style={txt(36)}>Maya</b></div>
 <div style={{...pos(28,188,406,1),background:'#dbe5ed'}}/><Text y={218} size={18} color={muted}>Last check-in</Text>
 <Text y={248} size={38} style={enter(t,.2)}>Today, 9:00 AM</Text></Card>;
}
function Reminders({t}){
 const step=t<2.9?0:t<6?1:2;
 return <Card t={t} top={339} height={335} bg={step===2?'#fff':'#dfedfb'}>
 <div style={{...pos(30,36,398),display:'flex',gap:15,alignItems:'center'}}><Img src={icon} style={{width:54,height:54,borderRadius:14}}/><b style={txt(25)}>PearTap</b></div>
 <div key={step} style={enter(t,[0,2.9,6][step])}><Text x={31} y={129} size={18} color={muted}>{['To Maya · Check-in due','To Maya · After the grace period','To Jo · Still overdue'][step]}</Text>
 <Text x={31} y={173} size={35}>{['Time to check in.','Your second reminder.','Please check on Maya.'][step]}</Text>
 <Text x={31} y={249} size={20} color={step===2?blue:muted}>{['Open your daily check-in','Your contact has not been alerted','Confirm she’s okay or needs help'][step]}</Text></div></Card>;
}
function Note({t}){
 const body='Dad’s recipe is in the blue notebook. Give the onions ten more minutes.';
 return <Card t={t} height={461}><Picture name="notebook" t={t}/><div style={{...pos(18,218,428,224),borderRadius:24,background:'#fffef8',...enter(t,.7,55)}}>
 <Text y={22} size={16} color={muted}>Secret Message · Draft</Text><Text y={54} size={30}>To Ben</Text>
 <Text y={102} w={376} size={25} weight={450} style={{lineHeight:1.22}}>{body.slice(0,Math.floor(Math.max(0,t-1.15)*25))}</Text></div></Card>;
}
function Timing({t}){
 const selected=t>3.7;
 return <Card t={t} top={310} height={397}><Text y={29} size={18} color={muted}>Secret Message · For Ben</Text>
 <Text y={74} size={35}>Delivery timing</Text>
 {['After my full check-in plan','After my full plan + 48 hours'].map((s,i)=><div key={s} style={{...pos(25,149+i*79,414,66),borderRadius:17,background:(selected===Boolean(i))?'#e4efff':'#f3f6f8',display:'flex',alignItems:'center',gap:13,paddingLeft:17,boxSizing:'border-box',fontSize:22,fontWeight:590,letterSpacing:-.6}}><span style={{color:blue}}>{selected===Boolean(i)?'◉':'○'}</span>{s}</div>)}
 <Text y={327} size={22} color={blue} style={enter(t,4.6)}>✓  Timing saved</Text></Card>;
}
const starts=[0,5,10,16,21,30,38.45,46];
function Slide({i}){
 const t=useCurrentFrame()/24;
 const h=['If you missed a check-in,\nwho would you call?','You choose.','One tap at nine.','No location\ntracking.',t<2.9?'First, a reminder.':t<6?'Then, another.':'Still overdue?','A message for\none person.','Your words.\nYour timing.','Who’s your\ncheck-in person?'][i];
 return <div style={{width:540,height:960,position:'absolute',transformOrigin:'0 0',transform:'scale(2)',fontFamily:font,color:navy,background:'linear-gradient(110deg,#f8fbfe 3%,#eaf3fb 69%,#b5cde6 100%)'}}>
 <div style={{...pos(39,100,467),whiteSpace:'pre-line',...txt(i===0?47:58,720),letterSpacing:i===0?-2.8:-3.4,...(i?enter(t,0,11):{})}}>{h}</div>
 {i===0&&<Contact t={t}/>} {i===1&&<Contact t={t} invite/>} {i===2&&<CheckIn t={t}/>} {i===3&&<Status t={t}/>}
 {i===4&&<Reminders t={t}/>} {i===5&&<Note t={t}/>} {i===6&&<Timing t={t}/>}
 {i===7&&<Card t={t} top={325} height={350} bg="#173872"><div style={{...pos(36,38,94,94),...enter(t,.12)}}><Img src={icon} style={{width:'100%',borderRadius:23}}/></div>
 <Text x={34} y={155} size={63} color="white">PearTap</Text><Text x={37} y={246} w={370} size={25} weight={450} color="#e8f4fe">A daily check-in for people<br/>who live alone.</Text></Card>}
 </div>;
}
function Film(){return <AbsoluteFill>{starts.map((s,i)=><Sequence key={s} from={Math.round(s*24)} durationInFrames={Math.round((starts[i+1]??50)*24)-Math.round(s*24)}><Slide i={i}/></Sequence>)}<Audio src={staticFile('product-film/alice-mix.wav')}/></AbsoluteFill>;}
registerRoot(()=> <Composition id="PearTapProductFilm" component={Film} width={1080} height={1920} fps={24} durationInFrames={1200}/>);
