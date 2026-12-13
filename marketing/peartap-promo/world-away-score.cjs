// Render with node world-away-score.cjs from this directory
const fs=require('node:fs');
const sr=48000, n=25*sr, pi=Math.PI, tau=2*pi;
const l=new Float64Array(n),r=new Float64Array(n);
let seed=1939;
function rand(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
function play(time,dur,pan,fn){
  const start=Math.round(time*sr), len=Math.round(dur*sr);
  for(let i=0;i<len && start+i<n;i++){
    const val=fn(i/sr,i/len)*Math.min(1,(len-i)/380);
    l[start+i]+=val*Math.sqrt(1-pan);r[start+i]+=val*Math.sqrt(1+pan)
  }
}
function piano(time,midi,vol,dur=3.2){
  const hz=440*2**((midi-69)/12),q=hz*tau;
  const pan=(midi-60)/95+rand()*.09;
  play(time,dur,pan,t=>{
    const x=q*t+.075*(1-Math.exp(-65*t)), envelope=(1-Math.exp(-220*t))*Math.exp(-(1.04+hz*.0012)*t);
    return vol*envelope*(.65*Math.sin(x)+.35*Math.sin(1.0017*x)+.34*Math.sin(2.0008*x)*Math.exp(-1.8*t)+.135*Math.sin(x*3.003)*Math.exp(-3.1*t)+.073*Math.sin(x*4.007)*Math.exp(-10*t)+.031*(rand()-.5)*Math.exp(-37*t))
  })
}
function chime(at,pitch,gain){
  play(at,1.62,.1,t=>gain*Math.exp(-3.8*t)*(1-Math.exp(-270*t))*(Math.sin(tau*pitch*t)+.18*Math.sin(tau*pitch*t*2.01)*Math.exp(-9*t)))
}
const harmony=[
 [0,50,57,64,66],[2,45,57,61,64],[4,47,54,62,66],[6,43,55,59,62],
 [8,50,57,62,66],[10,45,52,61,64],[12,43,50,59,62],[14,50,57,62,66],
 [16,47,54,62,66],[18,43,50,59,62],[20,45,52,59,64],[21,50,57,62,66],
 [23,38,57,62,66]
];
for (const [start,...keys] of harmony) {
 keys.forEach((key,i)=>piano(start+[0,.31,.53,.79][i],key,[.107,.071,.056,.052][i]));
 if(start<20)piano(start+1.5,keys[1]+12,.039)
}
for(const [time,midi] of [[.39,69],[1.04,73],[1.66,74],[2.5,69],[3.03,76],[3.54,73],[4.16,71],[5,69],[5.5,66],[6.21,67],[6.85,69],[7.31,64],[9,69],[9.5,73],[10,76],[10.73,73],[11.25,69],[12.13,67],[13.32,69],[13.76,73],[14,74],[14.8,78],[15.5,76],[16.15,74],[16.73,71],[17.47,69],[18,71],[18.75,74],[19.45,79],[20,76],[20.5,73],[21.12,74],[21.58,78],[22.18,81],[23,74]])piano(time,midi,.088+rand()*.015)
for(const [idx,a] of [l,r].entries()){
 for(const delay of [1291,2133,3131,4965,7058]){
   let state=0;
   const d=delay+idx*149;
   for(let i=d;i<n;i++){state=.66*state+.34*a[i-d];a[i]+=state*.128}
 }
}
function air(time,dur,gain,pan,alpha,beta,env){
 let a=0,b=0;
 play(time,dur,pan,(t,u)=>{
   a+=alpha*(rand()*2-1-a);b+=beta*(a-b);
   return gain*(a-b)*env(t,u)
 })
}
air(.01,13.9,.023,-.26,.045,.009,(t,u)=>Math.min(1,30*t,8*(1-u)));
function click(at,f,amp){
 air(at,.044,amp,.12,.57,.18,t=>Math.exp(-140*t));
 play(at,.063,.05,t=>amp*.67*Math.sin(tau*f*t)*Math.exp(-110*t))
}
[.04,.16,.253,.393,4.56,4.67].forEach(t=>click(t,215+rand()*102,.06))
for(const [at,words] of [[0,'I wonder what Mom’s doing…'],[4,'Let me see if she’s checked in.']]){
  words.split('').forEach((letter,i)=>{if(letter!==' ')click(at+(10+2*i)/30,615+rand()*240,.019+rand()*.007)})
}
click(7.706,387,.086);chime(8.33,739.99,.078);chime(8.54,1108.73,.053);
for(const at of [2.85,3.85,6.84,10.86,13.53,17.82,20.58]){
 const long=at===13.53||at===20.58;
 air(at,long?.72:.32,.046,.1,.079,.023,(t,u)=>Math.sin(u*pi)**2)
}
// A soft exhale, followed by the change from room tone to the garden.
air(11.38,1.54,.149,-.02,.125,.048,(t,u)=>Math.sin(pi*u)**1.25*(1.38-u));
air(11.52,1.35,.033,.05,.32,.075,(t,u)=>Math.sin(pi*u)**1.8)
air(13.44,7.87,.047,-.36,.047,.018,(t,u)=>Math.sin(pi*u)**.48);
air(14.19,3.72,.039,.47,.48,.29,(t,u)=>Math.sin(pi*u)**.45);
for(let i=0;i<127;i++){
 const f=670+rand()*1430;
 play(14.37+rand()*3.38,.073,.46,t=>.008*Math.sin(tau*f*t*(1+t*9))*Math.exp(-73*t))
}
for(const [at,f,d,p] of [[13.91,2210,.24,-.46],[14.21,2480,.14,-.46],[15.94,2040,.15,.4],[16.13,2380,.22,.4],[18.64,2320,.22,-.52],[18.93,2620,.16,-.52],[19.14,2460,.14,-.52]]){
 let phase=0;
 play(at,d,p,(t,u)=>{
   phase+=tau*(f+388*Math.sin(4.6*u)+53*Math.sin(35*u))/sr;
   return .017*Math.sin(phase)*Math.sin(pi*u)**2
 })
}
chime(21.19,587.33,.07);chime(21.48,880,.05);chime(22.19,1174.66,.033);
const buf=Buffer.alloc(44+n*4);
buf.write('RIFF');buf.writeUInt32LE(buf.length-8,4);buf.write('WAVEfmt ',8);buf.writeUInt32LE(16,16);buf.writeUInt16LE(1,20);buf.writeUInt16LE(2,22);buf.writeUInt32LE(sr,24);buf.writeUInt32LE(sr*4,28);buf.writeUInt16LE(4,32);buf.writeUInt16LE(16,34);buf.write('data',36);buf.writeUInt32LE(n*4,40);
let peak=0,power=0;
for(let i=0;i<n;i++){
 const vol=.914*Math.min(1,i/720,(n-i)/(sr*.94));
 for(let ch=0;ch<2;ch++){
   const v=vol*Math.tanh(2.12*(ch?r:l)[i]);peak=Math.max(peak,Math.abs(v));power+=v*v;
   buf.writeInt16LE(Math.round(32767*v),44+i*4+ch*2)
 }
}
console.log({peak,rms:Math.sqrt(power/(n*2))})
fs.writeFileSync('public/world-away.wav',buf)

