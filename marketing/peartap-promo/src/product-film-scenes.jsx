import React from 'react';
import {AbsoluteFill, Composition, Img, registerRoot, staticFile, useCurrentFrame} from 'remotion';
import {Audio} from '@remotion/media';

const ink='#13294a',blue='#165ec8',muted='#4c6481',cream='#fffdf8';
const icon=staticFile('check-in-reel/app-icon.png');
const image=name=>staticFile('product-film/'+name+'.jpg');
const box=(left,top,width,height)=>({position:'absolute',left,top,width,height});
const smooth=(t,a,b)=>{const u=Math.max(0,Math.min(1,(t-a)/(b-a)));return u*u*(3-2*u);};
const mix=(a,b,k)=>a+(b-a)*k;
const card={overflow:'hidden',borderRadius:32,boxShadow:'0 16px 42px -20px #112b4c64'};
const sans='-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';
function Type({x=0,y=0,w=450,size=28,weight=550,color=ink,children,style}){
 return <div style={{...box(x,y,w),fontSize:size,fontWeight:weight,lineHeight:1.06,letterSpacing:-size*.042,color,whiteSpace:'pre-line',...style}}>{children}</div>;
}
function Pic({name,style}){return <Img src={image(name)} style={{width:'100%',height:'100%',objectFit:'cover',...style}}/>;}
function Badge({children,style}){return <div style={{position:'absolute',borderRadius:15,padding:'11px 15px',background:cream,fontSize:19,fontWeight:650,boxShadow:'0 4px 20px #10233c18',...style}}>{children}</div>;}
function Jo({t}){
 const k=smooth(t,2.92,3.75),accepted=smooth(t,6.08,6.34);
 return <>
 <div style={{...box(36,326,468,428),...card,background:cream}}>
 <div style={{...box(mix(0,23,k),mix(0,27,k),mix(468,104,k),mix(428,104,k)),borderRadius:mix(0,55,k),overflow:'hidden'}}>
 <Pic name="jo" style={{objectPosition:'50% 21%',transform:'scale('+mix(1.02,1.35,k)+')',transformOrigin:'50% 25%'}}/></div>
 <div style={{...box(0,190,468,238),opacity:1-k,background:'linear-gradient(transparent,#112139c7)'}}/>
 <Type x={mix(24,150,k)} y={mix(311,42,k)} size={mix(50,36,k)} color={k<.55?'white':ink} weight={720}>Jo</Type>
 <Type x={mix(26,151,k)} y={mix(370,89,k)} size={22} color={k<.55?'white':muted}>My sister</Type>
 <div style={{...box(25,175,416),opacity:k,borderTop:'1px solid #d9e2ea',paddingTop:26}}>
 <div style={{fontSize:19,color:muted}}>My trusted contact</div>
 <div style={{marginTop:17,fontSize:33,fontWeight:600,letterSpacing:-1.4}}>Someone I choose.</div></div>
 <Badge style={{bottom:24,left:24,opacity:k,background:accepted>.5?'#d9f3e6':'#e5effd',color:accepted>.5?'#22684d':blue}}>{accepted>.5?'✓   Invitation accepted':'Invitation sent'}</Badge>
 </div></>;
}
function Daily({t}){
 const reveal=smooth(t,9.05,9.87), press=smooth(t,10.89,11.09)-smooth(t,11.1,11.36), done=t>=11.10;
 const shrink=smooth(t,11.88,12.65);
 return <div style={{...box(36,326,468,mix(428,348,shrink)),...card,background:'#fff'}}>
 <div style={{...box(0,0,468,428),opacity:1-reveal}}><Pic name="coffee"/><Badge style={{bottom:20,left:20}}>9:00 AM · Every day</Badge></div>
 <div style={{...box(0,0,468,428),opacity:reveal*(1-shrink),background:'#d7eafb'}}/>
 <div style={{...box(0,0,468,348),opacity:shrink}}><Type x={30} y={31} size={21} color={muted}>Jo’s view</Type><Type x={30} y={85} size={46} weight={680}>Maya</Type><div style={{...box(30,163,403,1),background:'#d6e1eb'}}/><Type x={107} y={210} size={19} color={muted}>Last check-in</Type><Type x={106} y={247} size={33}>Today, 9:00 AM</Type></div>
 <div style={{...box(mix(81,27,shrink),mix(62,201,shrink),306,306),transformOrigin:'0 0',transform:'scale('+mix(1-.045*press,.20,shrink)+')',borderRadius:'50%',background:done?'#d4eddf':'#bcdbf5',display:'grid',placeItems:'center',opacity:reveal}}>
 <div style={{width:255,height:255,borderRadius:'50%',background:'#fff',display:'grid',placeContent:'center',textAlign:'center',boxShadow:'0 6px 22px #14396012'}}>
 <div style={{color:done?'#237d59':blue,fontSize:mix(53,116,shrink)}}>{done?'✓':'♡'}</div>
 {shrink<.8&&<><b style={{fontSize:35}}>I’m okay</b><div style={{fontSize:18,color:muted,marginTop:5}}>{done?'Checked in':'Tap to check in'}</div></>}</div></div></div>;
}
function Reminders({t}){
 const rows=[['First reminder','To Maya',16.4],['Second reminder','After the grace period',19.5],['Check on Maya','To Jo · Still overdue',22.85]];
 return <div style={{...box(36,320,468,452),...card,background:cream}}>
 {rows.map(([title,sub,start],i)=>{const k=smooth(t,start,start+.42);return <div key={title} style={{...box(23,24+i*119,422,101),borderRadius:20,background:i===2?'#dceaff':'#f1f5f7',transform:'translateX('+(1-k)*42+'px)',opacity:k}}>
 <div style={{...box(16,25,49,49),borderRadius:15,background:i===2?blue:'#dce6ef',display:'grid',placeItems:'center',color:i===2?'white':ink,fontSize:22,fontWeight:700}}>{i===2?'J':'M'}</div>
 <Type x={81} y={18} size={28} w={325}>{title}</Type><Type x={82} y={55} size={19} color={muted} w={325}>{sub}</Type></div>;})}
 <Type x={26} y={392} size={19} color={blue} style={{opacity:smooth(t,23.30,23.65)}}>Jo can confirm Maya is okay or needs help.</Type></div>;
}
function Message({t}){
 const k=smooth(t,29.72,30.45),sel=t>=34.2;
 const body='Dad’s recipe is in the blue notebook. Give the onions ten more minutes.';
 const show=smooth(t,25.1,25.65);
 return <div style={{...box(36,305,468,474),...card,background:'#e0edf8'}}>
 <Pic name="notebook" style={{transform:'scale('+(1+.01*(t-25))+')'}}/>
 <div style={{...box(mix(17,0,k),mix(mix(281,215,show),0,k),mix(434,468,k),mix(246,474,k)),borderRadius:mix(20,32,k),background:cream,opacity:show}}>
 <Type x={25} y={22} size={17} color={muted}>Secret Message{ k<.5?' · Draft':''}</Type>
 <Type x={25} y={57} size={37} weight={690}>To Ben</Type>
 <Type x={25} y={114} size={26} w={378} style={{lineHeight:1.18,opacity:1-k}}>{body.slice(0,Math.max(0,Math.floor((t-25.50)*32)))}</Type>
 <div style={{...box(24,137,420,306),opacity:k}}>
 <Type size={26} y={0}>Delivery timing</Type>
 {['After my full check-in plan','After my full plan + 48 hours'].map((s,i)=><div key={s} style={{...box(0,58+76*i,420,65),borderRadius:16,background:sel===Boolean(i)?'#dceaff':'#eff2f5',display:'flex',alignItems:'center',gap:12,paddingLeft:15,boxSizing:'border-box',fontSize:21}}><span style={{color:blue}}>{sel===Boolean(i)?'◉':'○'}</span>{s}</div>)}
 <Type x={2} y={239} size={22} color={blue} style={{opacity:smooth(t,34.20,34.52)}}>✓   Timing saved</Type></div></div></div>;
}
const headlines=[[0,'If you missed\na check-in…'],[1.33,'Who would\nyou call?'],[3.06,'You choose.'],[7.13,'One tap at nine.'],[11.94,'No location\ntracking.'],[16.44,'First, a reminder.'],[19.58,'Then, another.'],[22.83,'Still overdue?'],[24.95,'A message for\none person.'],[29.81,'Your words.\nYour timing.'],[37.34,'Who’s your\ncheck-in person?']];
function Film(){
 const t=useCurrentFrame()/24;
 const [start,title]=headlines.filter(([s])=>t>=s).at(-1);
 const e=start===0?1:smooth(t,start,start+.22);
 return <AbsoluteFill><div style={{width:540,height:960,transform:'scale(2)',transformOrigin:'0 0',position:'relative',overflow:'hidden',fontFamily:sans,color:ink,background:'linear-gradient(108deg,#f6fafd 12%,#e7f1fa 70%,#abc5e0 100%)'}}>
 <Type x={36} y={111+(1-e)*10} w={478} size={58} weight={700} style={{opacity:.2+.8*e,letterSpacing:-3.4}}>{title}</Type>
 {t<7.13?<Jo t={t}/>:t<16.44?<Daily t={t}/>:t<24.95?<Reminders t={t}/>:t<37.34?<Message t={t}/>:<div style={{...box(36,325,468,402),...card,background:'linear-gradient(125deg,#1b508c,#132c53)',color:'white'}}>
 <Img src={icon} style={{...box(32,36,95,95),borderRadius:24,transform:'scale('+mix(.9,1,smooth(t,37.34,37.95))+')'}}/>
 <Type x={32} y={174} size={68} color="white" weight={680}>PearTap</Type>
 <Type x={34} y={282} size={29} w={400} color="#e6f2ff">A daily check-in for people who live alone.</Type></div>}
 </div><Audio src={staticFile('product-film/alice-final.wav')}/></AbsoluteFill>;
}
export {Daily, Message, Jo, Film as OriginalFilm, Type, Pic, icon, box, smooth, mix, ink, blue, cream, muted, sans};
