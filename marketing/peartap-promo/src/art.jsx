import React from 'react';

export const ink = '#272c39';
export const blue = '#2362cf';
export const white = '#fffaf0';
export const skin = '#cd8c69';
export const rust = '#b64937';
export const type = '"Avenir Next", "Trebuchet MS", sans-serif';

export function Spark({x, y, scale = 1, color = '#f4bf50'}) {
  return <path transform={`translate(${x} ${y}) scale(${scale})`}
    d="M0-19Q4-3 17 0Q4 3 0 19Q-3 4-17 0Q-3-3 0-19Z" fill={color} />;
}

export function Check({x = 0, y = 0, radius = 24, fill = '#d7f0d5', color = '#2e6c50'}) {
  return <g transform={`translate(${x} ${y}) scale(${radius / 24})`}>
    <circle r="24" fill={fill} />
    <path d="m-10 0 7 7 13-15" fill="none" stroke={color} strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
  </g>;
}

export function Mug({x, y, color = '#eeb244', steam = 0, scale = 1}) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <ellipse cx="1" cy="24" rx="40" ry="7" fill="#563531" opacity=".17" />
    <path d="M23-13h12c14 0 16 23-13 26" fill="none" stroke={color} strokeWidth="8" />
    <path d="M-28-21h53l-4 33Q20 24 0 24q-23 0-24-12Z" fill={color} />
    <path d="M-20-13l3 23q1 6 6 8" fill="none" stroke={white} opacity=".28" strokeWidth="4" strokeLinecap="round" />
    <ellipse cx="-1" cy="-21" rx="26" ry="6" fill="#75483d" />
    <path d={`M-7-35c${18 + steam} -11 -13 -15 1 -26m15 21c-7-9 14-14 5-23`}
      fill="none" stroke={white} strokeWidth="4" strokeLinecap="round" opacity=".73" />
  </g>;
}

export function Plant({x, y, scale = 1, sway = 0, pot = '#e4a554'}) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    <g transform={`rotate(${sway})`}>
      <path d="M0 0Q-6-41 12-97M0-13Q-18-45-42-55M0-22Q14-60 42-64"
        fill="none" stroke="#3e6d59" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M8-71Q-4-97 22-117Q29-89 8-71Z" fill="#527b5e" />
      <path d="M4-42Q11-68 48-70Q40-48 4-42Z" fill="#527b5e" />
      <path d="M-18-37Q-48-36-59-62Q-32-65-18-37Z" fill="#7d9b66" />
      <path d="M0-53Q-26-65-24-88Q0-83 0-53Z" fill="#91a96d" />
      <path d="M12-22Q22-45 52-42Q40-23 12-22Z" fill="#8da470" />
    </g>
    <path d="M-24-6H24L18 33Q0 40-18 33Z" fill={pot} />
    <path d="M-26-6H26v9h-52Z" fill={white} opacity=".3" />
    <path d="M-12 12v12M-1 12v15m11-15v12" stroke={ink} opacity=".12" strokeWidth="2.5" strokeLinecap="round" />
  </g>;
}

export function Character({x, y, scale = 1, person = 'mom', tilt = 0, eyes = 1, talking = 0, look = 0, glassesLift = 0,
  children}) {
  const mom = person === 'mom';
  const complexion = mom ? skin : '#bb795c';
  const shade = mom ? '#a75d49' : '#965743';
  const hair = mom ? '#e9e2d7' : '#41303a';
  const line = mom ? '#a29a9c' : '#84605d';
  const shirt = mom ? rust : '#287978';
  const shirtShade = mom ? '#913d36' : '#235c64';

  return <g transform={`translate(${x} ${y}) scale(${scale})`}>
    {!mom && <path d="M-73-41Q-98 4-81 65q8 39-20 73H83q-19-23 1-84Q95 5 65-43Z" fill={hair} />}
    <path d="M-111 203l9-66q5-33 35-39l48-15h38l50 15q31 8 36 44l10 61Z" fill={shirt} />
    <path d="M-110 203l8-60q1-38 40-49l-11 109ZM70 95q34 11 36 48l9 60H82Z" fill={shirtShade} />
    <path d="m-36 95 16-10h42l17 10-15 108h-41Z" fill={mom ? '#f7e4c7' : '#e8c68e'} />
    <path d="m-24 104 24 17 27-17" fill="none" stroke={mom ? '#d7a986' : '#cfa46c'} strokeWidth="3" />
    <path d="M-16 67h32l7 31Q2 114-21 99Z" fill={complexion} />
    <path d="M-16 69h32l4 17q-18 7-39 1Z" fill={shade} opacity=".38" />
    {mom && <>
      <path d="M-58 108l17 95m102-95-18 95" stroke="#dc7660" opacity=".65" strokeWidth="2" fill="none" />
      <circle cx="-46" cy="140" r="3" fill="#f7c891"/><circle cx="-41" cy="164" r="3" fill="#f7c891" />
      <circle cx="-36" cy="187" r="3" fill="#f7c891" />
    </>}
    {children}
    <g transform={`rotate(${tilt} 0 77)`}>
      {mom ? <>
        <ellipse cx="-42" cy="-63" rx="36" ry="27" fill="#cbc1bb" transform="rotate(-19 -42 -63)" />
        <path d="M-72-58q24-29 56-15M-71-48q27-24 54-16" stroke="#a99fa3" strokeWidth="2" fill="none" strokeLinecap="round" />
      </> : <circle cx="42" cy="-62" r="33" fill={hair} />}
      <path d="M-65 17q-16-23-11-51 8-40 55-46 53-9 83 24 24 26 7 76Z" fill={hair} />
      <path d="M-56 19q-20-16-22 1-1 26 24 24m110-25q20-16 22 1 1 26-24 24" fill={complexion} />
      <path d="M-63 11q0-54 62-56 59 2 64 54l-4 26Q49 81 4 84q-45 1-62-45Z" fill={complexion} />
      {mom ? <path d="M-62 20q-12-25 4-54 14-32 51-29 44-6 63 25 15 20 8 50l-10-11q1-27-19-40Q8-9-51-9Z" fill={hair} />
        : <path d="M-61 18q-24-33 2-64 29-31 72-24 43 5 51 45l4 34-16-11q-37-7-62-38Q-20-6-57-5Z" fill={hair} />}
      <path d={mom ? 'M-55-20q28-3 53-22m-42 9q23-5 41-18m18 17q11-9 16-17' : 'M-44-25q21-7 31-25m37 11Q41-22 54-21'}
        stroke={line} strokeWidth="2.5" fill="none" strokeLinecap="round" opacity=".72" />
      <path d="M-43 7q10-6 22-2m41 0q12-4 22 2" stroke={mom ? '#685957' : hair}
        strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <g transform={`translate(${look} 0)`}>
        {eyes < .28 ? <path d="M-39 23q8 5 16 0m46 0q9 5 16 0" stroke={ink} strokeWidth="2.6"
          fill="none" strokeLinecap="round" /> : <>
          <ellipse cx="-30" cy="22" rx="9.5" ry={6 * eyes} fill={white} />
          <ellipse cx="30" cy="22" rx="9.5" ry={6 * eyes} fill={white} />
          <ellipse cx="-28" cy="22" rx="4.1" ry={5 * eyes} fill={ink} />
          <ellipse cx="32" cy="22" rx="4.1" ry={5 * eyes} fill={ink} />
        </>}
      </g>
      <path d="M2 21q-1 10-5 16 5 4 11 1" stroke={shade} strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <ellipse cx="-42" cy="42" rx="10" ry="4.2" fill="#a74646" opacity=".29" />
      <ellipse cx="42" cy="42" rx="10" ry="4.2" fill="#a74646" opacity=".29" />
      {mom && <>
        <g transform={`translate(0 ${-glassesLift})`}>
        <path d="M-63 16l15 3m94 0 17-3M-12 21q12-7 24 0" stroke="#673e44" strokeWidth="2.8" fill="none" />
        <rect x="-49" y="12" width="37" height="24" rx="10" fill="none" stroke="#673e44" strokeWidth="3.1" />
        <rect x="12" y="12" width="37" height="24" rx="10" fill="none" stroke="#673e44" strokeWidth="3.1" />
        </g>
        <path d="m-56 42 6 3m101 0 5-3m-65 25q9 3 18 0" stroke={shade} strokeWidth="1.4" fill="none" strokeLinecap="round" />
      </>}
      {talking > .22 ? <><ellipse cx="2" cy="55" rx={8 + talking * 4} ry={4 + talking * 7} fill="#65333d" />
        <path d="M-6 53q8-3 17 0" stroke={white} strokeWidth="2.2" strokeLinecap="round" fill="none" /></>
        : <path d="M-10 54q13 12 27-1" stroke="#70363d" strokeWidth="3" strokeLinecap="round" fill="none" />}
      <circle cx="-66" cy="41" r={mom ? 5.5 : 4} fill="#f9cc6b" />
      <circle cx="66" cy="41" r={mom ? 5.5 : 4} fill="#f9cc6b" />
    </g>
  </g>;
}

export function Phone({x, y, scale = 1, angle = 0, children, back = false}) {
  return <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
    <rect x="-98" y="-167" width="206" height="348" rx="37" fill={ink} opacity=".15" />
    <rect x="-103" y="-175" width="206" height="348" rx="37" fill="#17243d" />
    <rect x="-98" y="-170" width="196" height="338" rx="32" fill={back ? '#737ea2' : '#53617a'} />
    <rect x="-93" y="-165" width="186" height="328" rx="29" fill={back ? '#8aa2bf' : '#f9fbff'} />
    {back ? <>
      <rect x="-77" y="-147" width="56" height="55" rx="14" fill="#556b90" />
      <circle cx="-60" cy="-131" r="9" fill="#24314c" />
      <circle cx="-40" cy="-111" r="9" fill="#24314c" />
      <circle cx="-37" cy="-132" r="4" fill="#e0eadc" />
    </> : <>
      <rect x="-30" y="-155" width="60" height="12" rx="6" fill="#24314c" />
      <rect x="-24" y="148" width="48" height="4" rx="2" fill="#8b9cb3" />
      {children}
    </>}
  </g>;
}

export function Rose({x, y, scale = 1, color = '#cd625b', tilt = 0}) {
  return <g transform={`translate(${x} ${y}) rotate(${tilt}) scale(${scale})`}>
    <path d="M1 4q-9 32-1 71" stroke="#426c56" strokeWidth="3" fill="none" />
    <path d="M-4 40q-22 0-29-17Q-12 21-4 40Zm1 16q16-21 33-18Q24 56-3 56Z" fill="#688e61" />
    <path d="M0 3q-17 8-23-7-8-16 8-18 2-14 18-8 16-5 18 8 16 4 10 18Q22 13 0 3Z" fill={color} />
    <path d="M-16-13q7 7 16 3 6-8 16-3M-9-22q12-4 19 1M-15-4q17 8 34 1" stroke="#713f50" opacity=".42" strokeWidth="2" fill="none" strokeLinecap="round" />
  </g>;
}
