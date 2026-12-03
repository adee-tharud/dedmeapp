import React from 'react';
import {Character, Plant, Spark, ink, type} from './art';

export function FamilyPhoto({x, y, size = 1}) {
  return <g transform={`translate(${x} ${y}) rotate(-4) scale(${size})`}>
    <rect x="-55" y="-67" width="116" height="149" rx="6" fill="#674538" opacity=".2" />
    <rect x="-57" y="-73" width="114" height="149" rx="5" fill="#9c5e44" />
    <rect x="-50" y="-66" width="100" height="135" rx="2" fill="#fff0d0" />
    <svg x="-41" y="-54" width="82" height="104" viewBox="0 0 82 104" overflow="hidden">
      <rect width="82" height="104" fill="#f1bd76" />
      <circle cx="63" cy="21" r="20" fill="#ffe1a4" />
      <path d="M0 83q24-32 82-12v36H0Z" fill="#a29365" />
      <Character x={28} y={51} scale={.31} tilt={-8} />
      <Character person="daughter" x={58} y={49} scale={.3} tilt={10} />
    </svg>
    <path d="M-29-47h23L-38-6v-27Z" fill="#fff" opacity=".18" />
    <path d="M-12 60h24" stroke="#d7ad84" strokeWidth="2.4" strokeLinecap="round" />
  </g>;
}

export function MomInterior({time}) {
  return <>
    <rect width="540" height="960" fill="#f7dfbb" />
    <path d="M0 0h540v81H0Z" fill="#efc98f" opacity=".36" />
    <path d="M0 104h540M0 111h540" stroke="#fff2ce" strokeWidth="2" opacity=".66" />
    <path d="M365 146h184v241H365Z" fill="#bf8064" opacity=".25" />
    <rect x="350" y="129" width="214" height="245" rx="105" fill="#b57a56" />
    <path d="M364 359V236a93 93 0 0 1 186 0v123Z" fill="#c6ddd0" />
    <circle cx="476" cy="218" r="37" fill="#f8e1a1" />
    <path d="M364 292q55-48 100 1 32-47 86-26v92H364Z" fill="#9aab77" />
    <path d="M364 324q54-32 96 7 54-28 90-2v30H364Z" fill="#7f9a70" />
    <path d="M456 142v217m-91-92h183" stroke="#fcdfab" strokeWidth="8" />
    <path d="M337 359h224v12q0 7-10 7H348q-11 0-11-7Z" fill="#9e6144" />
    <path d="m368 380 175 0v273L259 543Z" fill="#fff1b6" opacity=".36" />
    <FamilyPhoto x={106} y={248} size={.77} />
    <path d="M0 548h540v412H0Z" fill="#bb7750" />
    <path d="M0 542h540v14H0Z" fill="#a26349" />
    <path d="M0 565h540" stroke="#e49f6d" strokeWidth="3" />
    {[13, 150, 287, 424].map(x => <rect key={x} x={x} y="574" width="105" height="256" rx="9" fill="none" stroke="#9d604a" strokeWidth="4" opacity=".42" />)}
    <path d="M0 442h132v10H0Z" fill="#976348" />
    <Plant x={35} y={414} pot="#b95d46" scale={.76} sway={Math.sin(time * 1.8) * 3} />
    <path d="M65 435v-10h49v10Zm13-10v-15h51v15Z" fill="#b16f64" />
    <path d="M66 430h47m-35-13h49" stroke="#f1cc9d" strokeWidth="3" />
    <path d="M386 671v-135q0-48 53-48 54 0 54 48v135Z" fill="#9b5d47" />
    <path d="M398 654V536q0-38 41-38 42 0 42 38v118Z" fill="#d7a377" />
    <path d="M407 523q33 17 65 0m-65 15q33 17 65 0m-65 15q33 17 65 0m-65 15q33 17 65 0"
      fill="none" stroke="#b07d5b" opacity=".5" strokeWidth="3" />
  </>;
}

export function DaughterInterior({time}) {
  return <>
    <rect width="540" height="960" fill="#d7e3cb" />
    <path d="M0 64h540M0 77h540" stroke="#f0f3d5" strokeWidth="3" />
    <rect x="-45" y="139" width="223" height="275" rx="8" fill="#b4c9ad" />
    <rect x="-45" y="129" width="214" height="267" rx="8" fill="#f5eed9" />
    <rect x="-34" y="141" width="192" height="244" fill="#b5d6d1" />
    <circle cx="94" cy="217" r="36" fill="#fbdf9b" />
    <path d="M-35 286q58-75 120 21 33-40 73-17v95H-35Z" fill="#8ba97b" />
    <path d="M-35 334q40-32 91-3 62-30 102 18v36H-35Z" fill="#77996c" />
    <path d="M62 139v246M-38 256h196" stroke="#f5eed9" strokeWidth="8" />
    <path d="M-10 389h191v15H-10Z" fill="#c79872" />
    <path d="M320 266h220v13H320Z" fill="#b28061" />
    <path d="M330 279h12v18h-12m170-18h13v18h-13" fill="#926d59" />
    <Plant x={469} y={232} scale={.97} sway={Math.sin(time * 2) * 3} />
    <FamilyPhoto x={370} y={204} size={.67} />
    <path d="M0 557h540v403H0Z" fill="#a6bd9b" />
    <path d="M0 553h540v11H0Z" fill="#8ea789" />
    {[43, 134, 225, 316, 407, 498].map(x => <path key={x} d={`M${x} 570v310`} stroke="#bfd2af" strokeWidth="3" />)}
    <path d="M155 698V528q0-46 45-46h49q45 0 45 46v170Z" fill="#a27457" />
    <path d="M167 690V531q0-35 36-35h44q36 0 36 35v159Z" fill="#d1a276" />
  </>;
}

export function Table({cool = false}) {
  return <g>
    <path d="M-33 668q154-29 313-28 169-1 294 25l-32 295H0Z" fill={cool ? '#c08462' : '#ad694b'} />
    <path d="M-32 660q164-24 310-23 164-1 289 22v39Q280 660-32 698Z" fill={cool ? '#e5b38b' : '#e3a774'} />
    <path d="M-30 699q302-37 598 0v19q-306-30-598 0Z" fill={cool ? '#a96e57' : '#92543f'} />
    <path d="M48 764q218-31 457 1m-439 77q214-22 414 0m-362-63q66-10 125-11m89 81q77 2 101 6"
      fill="none" stroke={cool ? '#e4a882' : '#d08d65'} strokeWidth="3" opacity=".5" strokeLinecap="round" />
  </g>;
}

export function PhoneBackdrop({purple = false}) {
  const dark = purple ? '#503b68' : '#b47944';
  return <>
    <rect width="540" height="960" fill={purple ? '#8c73a2' : '#e5a85a'} />
    <circle cx="270" cy="442" r="226" fill={purple ? '#bba1cd' : '#f2c680'} />
    <circle cx="270" cy="442" r="257" stroke={purple ? '#d4bade' : '#ffdb9e'} strokeWidth="2.5" opacity=".7" fill="none" />
    <path d="M-18 691Q262 741 566 665v295H-18Z" fill={purple ? '#785f91' : '#cd8c54'} opacity=".63" />
    <path d="M55 430l20 8m-16 15 17 1m386-52 20-8m-19 24 23-3" stroke={dark} strokeWidth="3.4"
      opacity=".48" fill="none" strokeLinecap="round" />
    <Spark x={86} y={319} scale={.91} color={purple ? '#f5db9d' : '#fff0c3'} />
    <Spark x={454} y={550} scale={.8} color={purple ? '#ebcbe9' : '#fff0c3'} />
    <Spark x={412} y={226} scale={.55} color={purple ? '#d9c7f0' : '#ffebb9'} />
  </>;
}

export function SimpleText({x, y, size, color = ink, weight = 800, align = 'middle', children}) {
  return <text x={x} y={y} fill={color} fontFamily={type} fontSize={size} fontWeight={weight} textAnchor={align}
    letterSpacing={size > 25 ? '-.5' : undefined}>{children}</text>;
}
