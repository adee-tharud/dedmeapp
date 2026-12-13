import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import {Phone} from './device';

const blue = '#145edc';
const navy = '#133565';
const teal = '#00838c';
const green = '#138849';
const icon = staticFile('check-in-reel/app-icon.png');
const at = (left,top,width,height) => ({position:'absolute',left,top,width,height});
const row = {display:'flex',alignItems:'center',gap:12};
const white = {background:'white',borderRadius:15,padding:14,marginTop:14};
const title = {fontSize:21,fontWeight:750,letterSpacing:-.8,lineHeight:1.1};
const muted = {color:'#526783',fontSize:11,lineHeight:1.4};
const paths = {
  check:'M5 12l5 5L20 7',
  clock:'M12 6v6l4 2 M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  mail:'M2 5h20v14H2z M2 6l10 8L22 6',
  lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
  heart:'M12 21C-9 7 7-2 12 7 17-2 33 7 12 21Z',
  home:'M3 11l9-8 9 8v10h-7v-7h-4v7H3z',
  eye:'M1 12Q12-4 23 12Q12 28 1 12 M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  people:'M3 21v-2a6 5 0 0 1 12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M16 4q7 3 0 7 M17 14q5 1 5 7',
  bell:'M4 18h16l-2-4v-4a6 6 0 0 0-12 0v4z M10 21h4',
  settings:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
};
function Glyph({name,size=20}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}
function Badge({name,color=blue,size=44}) {
  return <div style={{...row,justifyContent:'center',width:size,height:size,borderRadius:'50%',background:color+'14',color}}>
    <Glyph name={name} size={size*.55}/>
  </div>;
}
function Contact({name,detail,initial}) {
  return <div style={{...white,...row,padding:11}}>
    <b style={{padding:'12px 14px',fontSize:16,borderRadius:12,background:'#dcefff',color:blue}}>{initial}</b>
    <div><b style={{fontSize:13}}>{name}</b><div style={muted}>{detail}</div></div>
  </div>;
}
function Tabs({active}) {
  const tabs = active==='Watching'?{Watching:'eye',Alerts:'bell',Settings:'settings'}:{Home:'home',Messages:'heart',Circle:'people',Settings:'settings'};
  return <div style={{...at(0,494,240,60),display:'flex',justifyContent:'space-around',background:'white',paddingTop:10}}>
    {Object.entries(tabs).map(([label,name])=><div key={label} style={{textAlign:'center',fontSize:8,color:label===active?blue:'#8a9cb4'}}>
      <Glyph name={name} size={15}/><div>{label}</div></div>)}
  </div>;
}
function Screen({page, time=100}) {
  const checked=page==='done';
  const tone=checked?green:blue;
  if(checked||page==='home') return <>
    <b style={{fontSize:15}}>PearTap</b>
    <div style={{...title,marginTop:30}}>A little moment<br/>for yourself.</div>
    <p style={muted}>Maya, how are you today?</p>
    <div style={{...row,flexDirection:'column',justifyContent:'center',gap:3,width:156,height:156,margin:'18px auto',
      background:'white',border:'14px solid '+(checked?'#d6fae7':'#cce6ff'),borderRadius:'50%',color:tone}}>
      <div style={{...row,border:'2px solid',borderRadius:30,padding:2}}><Glyph name="check" size={16}/></div>
      <b style={{fontSize:17}}>I’m okay</b>{checked?'Checked in':'Tap to check in'}
    </div>
    <center><b>One tap. Then back to your day.</b><div style={{...muted,fontSize:9}}>No alert is sent when you check in.</div></center>
    <div style={{...white,...row,justifyContent:'space-between',fontSize:10}}>
      <div>Your rhythm<br/><b>Every day</b></div><div>Reminder<br/><b>10:00</b></div><b style={{color:blue}}>Edit</b>
    </div><Tabs active="Home"/>
  </>;
  if(page==='watch') return <>
    <div style={{...title,marginTop:16}}>A quiet kind<br/>of care.</div>
    <p style={muted}>You don’t need to check in for them. Just be here when it matters.</p>
    <Contact initial="M" name="Maya" detail="Sister · Last check-in 9:40 AM"/>
    <div style={{...white,color:teal,fontWeight:700}}>＋　 Add another person</div><Tabs active="Watching"/>
  </>;
  if(page==='circle') return <>
    <b style={{fontSize:8,letterSpacing:1,color:blue}}>THE PEOPLE WHO MATTER</b>
    <div style={{...title,marginTop:24}}>Your trusted<br/>circle.</div>
    <p style={muted}>A familiar person, there when you need them.</p>
    <Contact initial="J" name="Jo" detail="Sister · App linked"/>
    <p style={{color:blue,fontWeight:700}}>1 of 2 caregivers</p>
    <p style={muted}>You can add up to 2 caregivers.</p>
    <center style={white}>＋　 Invite someone</center><Tabs active="Circle"/>
  </>;
  if(page==='welfare') return <center>
    <Badge name="bell" color="#b66a14" size={52}/>
    <div style={{...title,marginTop:14}}>Welfare Check</div>
    <p style={muted}>Maya has not checked in and may need help.</p>
    <div style={{...white,...muted,textAlign:'left'}}>Please try to contact Maya directly by phone, message, or in person.<br/><br/>Once you know her status, confirm below.</div>
    <p style={{color:'#975410',fontWeight:700}}>35h 59m remaining</p>
    <div style={{...white,color:green,fontSize:14,fontWeight:700}}>They’re okay</div>
    <div style={{...white,background:'#b83844',color:'white',fontSize:14,fontWeight:700}}>They need help</div>
  </center>;
  if(page==='ready') return <center>
    <b>Secure messages</b>
    <div style={{margin:'66px 0 26px'}}><Badge name="mail" size={74}/></div>
    <div style={title}>Your message<br/>is ready</div>
    <p style={muted}>One less thing to worry about.</p>
    <div style={white}><b>Private until it’s needed</b><p style={muted}>Your plan includes a welfare check before your message can be released.</p></div>
    <p style={muted}>You can change or deactivate it anytime before it sends.</p>
  </center>;
  if(page==='messages') return <>
    <b style={{fontSize:8,letterSpacing:1,color:blue}}>FOR WHAT MATTERS</b>
    <div style={{...title,marginTop:26}}>Words, kept<br/>for the right time.</div>
    <p style={muted}>Private messages and instructions for the people you choose.</p>
    <Contact initial="B" name="For Ben" detail="Active · Updated today"/>
    <div style={{...white,color:blue}}>Want to leave another note?　<b>＋ Add</b></div><Tabs active="Messages"/>
  </>;
  return <>
    <center><b>New secret message</b></center>
    <div style={{...title,marginTop:34}}>{{to:'Who is it for?',note:'Write your message'}[page]}</div>
    {page==='to'&&<><p style={muted}>You can store up to 2 secret messages.</p>
      {['Name','Email','Phone (Optional)'].map((field,i)=><div key={field} style={{marginTop:15}}><b>{field}</b>
        <div style={{...white,marginTop:6,borderRadius:9}}>{['Ben','ben@example.com','Add a phone number'][i].slice(0, i===2 ? Infinity : Math.max(0,Math.floor((time-.45-i*.6)*17)))}</div></div>)}</>}
    {page==='note'&&<><p>Your message</p><div style={{...white,fontSize:16,lineHeight:1.4,minHeight:188}}>
      <span style={{whiteSpace:'pre-line'}}>{'Ben,\nI kept every postcard you sent me. They’re in the blue box.\n\nLove, Mum'.slice(0,Math.floor(time*23))}</span></div></>}
    <center style={{...at(15,450,210),padding:13,background:blue,color:'white',borderRadius:32,fontWeight:700}}>Continue</center>
    <center style={{...at(0,505,240),color:blue}}>Save as draft</center>
  </>;
}

function Device({page,x=865,y=345,scale=1,angle=0}) {
  return <Phone x={x} y={y} tilt={angle} turn={angle*2} pitch={3} scale={scale}>
    <AbsoluteFill style={{padding:'42px 14px',fontSize:11,background:'#e8f4fe',color:navy}}><Screen page={page}/></AbsoluteFill>
  </Phone>;
}
function Callout({x,y,name,color,label,detail}) {
  return <div style={{...at(x,y),...row,padding:'16px 23px 16px 16px',borderRadius:23,background:'white',boxShadow:'0 15px 42px #102f6229',color:navy}}>
    <Badge name={name} color={color}/><div><b style={{fontSize:21,letterSpacing:-.6}}>{label}</b>
      {detail&&<div style={{fontSize:16,color:'#566980',marginTop:4}}>{detail}</div>}</div>
  </div>;
}
const slides=[
  ['Live alone?','Check in daily.', 'Pick a time that works for you.'],
  ['One tap.','“I’m okay.”','Maya checks in. Her sister Jo can see the time.'],
  ['Choose your', 'caregiver.', 'Maya invites Jo to her trusted circle. Jo accepts.'],
  ['Leave a','Secret Message.', 'Choose a recipient. Maya picks her son, Ben.'],
  ['Some words','are just for him.', 'Write a personal note or leave instructions.'],
  ['Message active.', 'Still private.', 'Maya chooses her full check-in plan. Her note stays encrypted in storage.'],
  ['Missed a tap?', 'Two reminders.', 'Maya gets time to check in after each reminder.'],
  ['Still overdue?', 'Jo gets an alert.', 'After the second wait, PearTap opens a 36-hour welfare check.'],
  ['Jo checks', 'on Maya.', 'If Maya checks in or Jo confirms she’s safe, PearTap cancels the pending send.'],
  ['When does', 'the note send?', 'Either event triggers delivery under Maya’s plan. The optional 48-hour wait delays both.'],
  ['For Ben.', 'From Mum.', 'PearTap emails the note only to Ben. Jo’s caregiver account can’t open it.'],
  ['PearTap', '', 'A little check-in.\nA lot of reassurance.'],
];
function Art({i}) {
  switch(i){
    case 0:return <><Device page="home" angle={8} scale={1.02}/><Callout x={629} y={451} name="clock" label="10:00 AM" detail="Every day"/></>;
    case 1:return <><Device page="watch" x={961} y={328} angle={5} scale={.91}/><Device page="done" x={713} y={370} angle={-5} scale={.95}/><Callout x={772} y={465} color={green} name="check" label="Checked in" detail="Maya · 9:40 AM"/></>;
    case 2:return <><Device page="circle" angle={6}/><Callout x={630} y={408} name="people" color={teal} label="Jo · Sister" detail="App linked"/></>;
    case 3:return <><Device page="to" angle={-5} scale={1.1} y={389}/><Callout x={598} y={420} name="mail" label="For Ben" detail="ben@example.com"/></>;
    case 4:return <Device page="note" scale={1.65} y={548} x={858} angle={2}/>;
    case 5:return <><Device page="ready" angle={5}/><Callout x={622} y={471} name="lock" label="For Ben · Active" detail="After my full check-in plan"/></>;
    case 6:return <div style={{...at(643,131,440),display:'grid',gap:21}}>
      {['Daily check-in due','First reminder','Second reminder'].map((label,index)=>
        <div key={label} style={{...white,...row,margin:0,padding:25,boxShadow:'0 14px 32px #17487e14'}}>
          <Badge name={index?'bell':'clock'} size={54}/>
          <div><b style={{fontSize:24}}>{label}</b>
            <div style={{fontSize:19,color:'#426082',marginTop:6}}>{['Maya · 10:00 AM','To Maya · Time to check in','To Maya · After the first wait'][index]}</div>
          </div>
        </div>)}
    </div>;
    case 7:return <><Device page="watch" angle={-5}/><Callout x={624} y={360} name="bell" color={teal} label="Jo · Welfare Check" detail="Please check on Maya."/></>;
    case 8:return <><Device page="welfare" scale={1.14} y={362}/><Callout x={576} y={171} name="clock" color={teal} label="36 hours" detail="To respond"/></>;
    case 9:return <div style={{...at(635,133,466),color:navy}}>
      <div style={{...white,...row,padding:28,gap:22}}>
        <Badge name="people" color={teal} size={58}/>
        <div style={{fontSize:24,width:310}}><b>Jo confirms an emergency</b><div style={{fontSize:20,marginTop:10}}>“They need help” → Confirm</div></div>
      </div>
      <center style={{fontSize:20,fontWeight:700,marginTop:22,color:blue}}>OR</center>
      <div style={{...white,...row,padding:28,gap:22}}>
        <Badge name="clock" size={58}/>
        <div style={{fontSize:24,width:310}}><b>36 hours pass</b><div style={{fontSize:20,marginTop:10}}>Maya’s safety is still unconfirmed.</div></div>
      </div>
    </div>;
    case 10:return <div style={{...at(656,141,423),...white,color:navy,padding:35,boxShadow:'0 22px 50px #071c5533'}}>
      <div style={{...row,fontSize:22}}><Badge name="mail"/><b>Ben’s inbox</b></div>
      <div style={{borderTop:'1px solid #d4e5f4',marginTop:22,paddingTop:22,fontSize:24,lineHeight:1.38}}>
        Ben,<br/>I kept every postcard you sent me. They’re in the blue box.<br/><br/>Love, Mum
      </div>
    </div>;
    case 11:return <><Device page="messages" angle={12} x={951} scale={.88}/><Device page="done" angle={-7} x={748} scale={.96}/></>;
  }
}

export {Art, Screen, Callout, Badge, slides, blue, navy, green, teal, at, row, icon};
