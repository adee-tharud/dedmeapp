import React from 'react';
import {AbsoluteFill, Composition, Img, registerRoot, useCurrentFrame} from 'remotion';
import {Art, slides, blue, navy, teal, at, row, icon} from './pear-scenes';

function Slide(){
  const i=useCurrentFrame();
  const [headline,accent,detail]=slides[i];
  const dark=[4,10,11].includes(i);
  const color=[1,2,7,8].includes(i)?teal:blue;
  return <AbsoluteFill style={{background:'#fff'}}>
    <div style={{...at(0,0,1200,675),transform:'scale(1.6)',transformOrigin:'top left',overflow:'hidden',
      fontFamily:'"Helvetica Neue",Arial,sans-serif',color:dark?'white':navy,
      background:dark?'linear-gradient(122deg,#0b2659,#104fc0 70%,#3889fb)':
        'linear-gradient(120deg,#fcfeff 5%,#eaf5ff 55%,'+(color===teal?'#a6eae9':'#a5cdff')+')'}}>
      {[440,365,292,228].map(r=><div key={r} style={{...at(866-r,337-r,r*2,r*2),borderRadius:'50%',
        border:'1.5px solid #ffffff99',background:'linear-gradient(135deg,#ffffff30,#ffffff05)',boxShadow:'0 14px 60px #2057ac0b'}}/>)}
      <div style={{...row,...at(78,i===11?163:59),fontWeight:750,fontSize:26,letterSpacing:-1}}>
        <Img src={icon} style={{width:i===11?94:45,borderRadius:i===11?22:12}}/>{i!==11&&'PearTap'}
      </div>
      <div style={{...at(78,i===11?270:213,550)}}>
        <div style={{fontSize:i===11?102:[5,6,7,9].includes(i)?59:69,lineHeight:1.04,letterSpacing:'-.052em',fontWeight:750}}>
          {headline}<div style={{color:dark?'#9cdffa':color}}>{accent}</div>
        </div>
        <div style={{fontSize:i===11?35:27,whiteSpace:"pre-line",width:i===1?410:466,lineHeight:1.32,letterSpacing:'-.02em',marginTop:25,color:dark?'#eaf6ff':'#405878'}}>{detail}</div>
      </div>
      <Art i={i}/>
    </div>
  </AbsoluteFill>;
}
registerRoot(()=> <Composition id="Designs" width={1920} height={1080} durationInFrames={slides.length} fps={1} component={Slide}/>);
