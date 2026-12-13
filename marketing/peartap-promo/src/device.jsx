import React from 'react';
import {Img, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';

const screenBlue = '#e2f1fb';
const still = (name) => staticFile('product-film/intro/' + name + '.png');
const box = (left, top, width, height) => ({position: 'absolute', left, top, width, height});

const phoneWidth = 274;
const phoneHeight = 574;
const corner = 48;
const depth = 32;
const halfDepth = depth / 2;

const outline = [
  [phoneWidth - corner, corner], [phoneWidth - corner, phoneHeight - corner],
  [corner, phoneHeight - corner], [corner, corner],
].flatMap(([x, y], quadrant) => Array.from({length: 13}, (_, step) => {
  const angle = (-90 + quadrant * 90 + step * 7.5) * Math.PI / 180;
  return [x + corner * Math.cos(angle), y + corner * Math.sin(angle)];
}));

function TitaniumRail({turn, pitch}) {
  // Reflect two vertical studio lights around the curved ends of the metal band.
  const strip = 45 + turn * .72 - pitch;

  return outline.map(([x, y], i) => {
    const [nextX, nextY] = outline[(i + 1) % outline.length];
    const length = Math.hypot(nextX - x, nextY - y);
    const angle = Math.atan2(nextY - y, nextX - x) * 180 / Math.PI;
    const side = length > 300;
    const seam = side ? 'linear-gradient(90deg,transparent 7%,#29303b 7% 7.6%,transparent 7.6% 92.4%,#29303b 92.4% 93%,transparent 93%),' : '';
    const light = angle > 0 ? strip : 100 - strip;
    const reflection = side
      ? `linear-gradient(90deg,#02051055,transparent 10%,#05091699 ${light-16}%,#fff9 ${light}%,transparent ${light+8}%,#10162480 85%,#fff6),`
      : '';
    const normal = (angle - turn * .7 + pitch) * Math.PI / 180;
    const brightness = .68 + .27 * Math.cos(normal + .7) + .62 * Math.pow(Math.cos(normal - .56), 12);
    return <div key={i} style={{
      ...box((x + nextX - length) / 2 - .13, (y + nextY - depth) / 2, length + .26, depth + .3),
      transform: `translateZ(-${halfDepth}px) rotateZ(${angle}deg) rotateX(-90deg)`,
      background: seam + reflection +
        'repeating-linear-gradient(0deg,#ffffff15 0 .35px,transparent .35px 1.1px), ' +
        'linear-gradient(0deg,#212834,#b1b6bf 4%,#5c626b 12%,#898e96 31%,#54575f 80%,#363943 90%,#f5f8ff 97%,#1a1c20)',
      filter: side ? undefined : `brightness(${brightness})`,
    }}/>;
  });
}

function SideButton({side, top, height}) {
  const left = side === 'left';
  const rotation = left ? -90 : 90;
  return <div style={{
    ...box(left ? -6 : phoneWidth - 6, top, 12, height), borderRadius: 6,
    transformStyle: 'preserve-3d',
    transform: `translateZ(-${halfDepth}px) rotateY(${rotation}deg) translateZ(.5px)`,
    background: '#101116', boxShadow: '0 0 0 .8px #0a0b10, 0 1px 1px #fff9',
  }}>
    {[.5, 1, 1.5, 2].map(z => <div key={z} style={{
      ...box(.45, .45, 11.1, height - .9), borderRadius: 6,
      transform: `translateZ(${z}px)`,
      background: z < 2 ? '#30343c' : 'linear-gradient(115deg,#f6f6f6,#696d77 15%,#a4a8b0 65%,#535760)',
      boxShadow: 'inset .8px .6px .7px #ffffffbf, inset -.7px -.8px .8px #161923',
    }}/>)}
  </div>;
}

function StatusBar() {
  return <>
    <div style={{...box(23, 9), color: '#090b10', fontSize: 10, fontWeight: 700, letterSpacing: -.3}}>9:41</div>
    <div style={{...box(175, 11, 12, 8), display: 'flex', alignItems: 'end', gap: .85}}>
      {[3, 4.6, 6.2, 7.8].map(height => <div key={height} style={{width: 2.2, height,
        borderRadius: .6, background: '#090b10'}}/>)}
    </div>
    <svg style={box(189, 10, 11, 10)} viewBox="0 0 20 16" fill="none" stroke="#090b10" strokeWidth="3.2">
      <path d="M1 5Q10 -2 19 5 M4 9Q10 4 16 9 M7 13Q10 10 13 13"/>
    </svg>
    <div style={{...box(202, 11.4, 15, 7.2), border: '.8px solid #0b0e1777',borderRadius: 2.1}}>
      <div style={{...box(.65,.65,11.2,4.3), background: '#0a0b0c', borderRadius: 1}}/>
      <div style={{...box(14.7,1.6,1,2.5), background:'#0b0e1799', borderRadius: 1}}/>
    </div>
    <div style={{...box(84, 5.5, 72, 20), background: '#020204', borderRadius: 12}}>
      <div style={{...box(57, 5.5, 9, 9), borderRadius: '50%',
        background: 'radial-gradient(circle at 67% 31%,#6a779b 0%,transparent 14%), radial-gradient(circle at 36% 68%,#423c72,transparent 30%),radial-gradient(circle,#030511 25%,#192641 43%,#070911 60%,#171920 68%,#000 72%)'}}/>
    </div>
  </>;
}

export function Phone({children, x = 270, y = 589, scale = 1, tilt = 0, turn = 0, pitch = 0, opacity = 1, faceDensity = 1}) {
  const t = useCurrentFrame() / useVideoConfig().fps;
  const reflection = 23 + turn * .72 - pitch + Math.sin(t * .82) * 3;
  const rimAngle = turn * 1.6 + tilt - pitch;
  const rim = `conic-gradient(from ${rimAngle}deg,#434652,#e5e8ef 5%,#fff 8%,#363d48 11%,#818690 19%,#2c303c 27%,#e4e8ee 35%,#fff 38%,#616674 40%,#232630 51%,#cccfd4 57%,#ffffff 59%,#343945 64%,#a9adb6 74%,#6b7280 81%,#fff 91%,#e0e5ed 94%,#434652)`;
  return <div style={{...box(x - phoneWidth / 2, y - phoneHeight / 2, phoneWidth, phoneHeight), opacity}}>
    <div style={{
      ...box(0, 0, phoneWidth, phoneHeight), transformStyle: 'preserve-3d',
      transform: `perspective(1280px) rotateZ(${tilt}deg) rotateX(${pitch}deg) rotateY(${turn}deg) scale(${scale})`,
    }}>
      <div style={{...box(0, 0, phoneWidth, phoneHeight), borderRadius: corner,
        transform: `translateZ(-${depth}px)`, background: '#333843',
        boxShadow: '8px 32px 38px #071d4245, 4px 10px 14px #09224742'}}/>
      <TitaniumRail turn={turn} pitch={pitch}/>
      <SideButton side="left" top={92} height={21}/>
      <SideButton side="left" top={129} height={40}/>
      <SideButton side="left" top={178} height={40}/>
      <SideButton side="right" top={151} height={67}/>
      <div style={{
        ...box(0, 0, phoneWidth, phoneHeight), borderRadius: corner,
        // Rasterize the face at higher density before the camera projects it onto the frame.
        zoom: faceDensity, transformOrigin: 'top left',
        transform: `translateZ(${.6 / faceDensity}px) scale(${1 / faceDensity})`,
        background: rim, boxShadow: '0 0 0 .45px #373a42, inset 0 0 0 .6px #ffffff7d',
      }}>
        <div style={{...box(2.6, 2.6, 268.8, 568.8), borderRadius: corner - 2.6, background: '#08090d',
          boxShadow: '0 0 0 .65px #101115, inset 0 0 0 .7px #858997'}}>
          <div style={{...box(7.4, 7.4, 254, 554), borderRadius: corner - 10, overflow: 'hidden', background: screenBlue}}>
            <div style={{...box(0,0,240,554),transformOrigin:'top left',transform:`scaleX(${254 / 240})`}}>
              {children}
              <StatusBar/>
              <div style={{...box(83, 546, 74, 3), background: '#171b23d9', borderRadius: 3}}/>
            </div>
          </div>
          <div style={{...box(0,0,268.8,568.8), borderRadius: corner - 2.6,
            background: `linear-gradient(${122-tilt*.65}deg, #fff2 0%, transparent ${reflection-19}%, #e6f4ff0a ${reflection-8}%, #ffffff26 ${reflection}%, #ffffff07 ${reflection+.32}%, transparent ${reflection+6}%, transparent 77%, #b3d3ff12 98%),linear-gradient(70deg, #ffffff13, transparent 16%, transparent 88%, #fff2)`,
            boxShadow: 'inset 1px 1.4px 1.2px #ffffff52, inset -1px -1.6px 1.3px #ffffff28'}}/>
          <div style={{...box(109,.45,51,1.6),borderRadius:2,background:'repeating-linear-gradient(90deg,#090a0c 0 1px,#292a2e 1px 1.4px)',boxShadow:'0 .35px .3px #ffffff55'}}/>
        </div>
      </div>
    </div>
  </div>;
}

export function Capture({name}) {
  return <>
    <Img src={still(name)} style={{width: '100%', height: '100%', objectFit: 'fill', display: 'block'}}/>
    <div style={{...box(0, 0, 240, 18), background: '#e5f3fd'}}/>
    <div style={{...box(0, 533, 240, 21), background: name === 'recipient' ? '#e5f3fd' : '#fdfdfd'}}/>
  </>;
}

