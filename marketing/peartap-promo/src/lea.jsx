import React from 'react';

export function Lea({tilt, eyes}) {
  return <>
    <g>
      <path d="M-110 203l9-63q4-33 39-44l42-13h39l47 15q32 10 37 45l10 60Z" fill="#337980" />
      <path d="M-109 203l8-60q4-32 33-42l-13 102Zm179-101q31 11 35 43l8 58H83Z" fill="#26636d" />
      <path d="M-38 92l21-8h36l20 9-10 110h-55Z" fill="#e8b45c" />
      <path d="M-17 64h35l5 32q-19 17-44 0Z" fill="#a76750" />
      <path d="M-17 71q17 10 36-1l2 12q-20 10-39 0Z" fill="#885447" />
      <path d="M-38 91l-12 30 14-4-3 14 13 64 4-92Zm77 0 12 30-15-4 3 15-11 65-4-95Z" fill="#529093" />
      <path d="M42 151h28v20q-12 9-28 0Z" fill="#2b6970" />
      <path d="M43 153h26" stroke="#7aadaa" strokeWidth="2" />
      </g>
    <g transform={`rotate(${tilt} 0 72)`}>
      <path d="M-66 22q-13-12-11-34-10-12-2-25-5-16 10-26 0-16 19-17 9-18 25-12 15-13 31-4 19-8 33 4 19-1 24 15 18 4 17 20 12 11 5 28 5 23-19 50Z" fill="#43444d" />
      <path d="M-57 17q-22-13-21 6 2 21 22 23m109-29q19-14 21 3 0 21-21 24" fill="#a76750" />
      <path d="M-62 7q1-51 59-53Q53-46 62 4l-2 25Q52 75 9 82q-42 7-63-34Z" fill="#a76750" />
      <path d="M-63 18q-10-16-4-44 10-38 60-45 49-5 71 35 9 17-1 46l-8-14q-15 1-20-14-11 6-23-5-12 6-23-2-7 11-18 9-7 14-23 12Z" fill="#43444d" />
      <path d="M-61-35q0-15 15-20m-1-5q7-13 22-11m7-2q15-8 25-1m10 2q13-1 20 10m9 1q11 2 16 14M-62-17q1-10 9-14" stroke="#a7a3a3" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M-45 6q10-7 21-3m41 1q13-6 24 1" stroke="#43444d" strokeWidth="4" strokeLinecap="round" fill="none" />
      <g transform={`translate(0 22) scale(1 ${eyes}) translate(0 -22)`}>
      <ellipse cx="-31" cy="22" rx="9" ry="5.6" fill="#fffaf0" />
      <ellipse cx="-32" cy="22" rx="3.6" ry="4.8" fill="#292b35" />
      </g>
      <g transform={`translate(0 22) scale(1 ${eyes}) translate(0 -22)`}>
      <ellipse cx="29" cy="22" rx="9" ry="5.6" fill="#fffaf0" />
      <ellipse cx="28" cy="22" rx="3.6" ry="4.8" fill="#292b35" />
      </g>
      <path d="M0 20q-1 10-5 16 3 5 11 2m-54-6-6 2m96-2 6 2" stroke="#834e43" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M-16 53q15 6 33-3-6 16-18 15-9 0-15-12Z" fill="#743d40" />
      <path d="M-11 55q12 4 23-1-10 8-23 1Z" fill="#fff0d6" />
      <ellipse cx="-66" cy="46" rx="5" ry="9" fill="none" stroke="#eec77d" strokeWidth="3.5" />
      <ellipse cx="67" cy="46" rx="5" ry="9" fill="none" stroke="#eec77d" strokeWidth="3.5" />
      </g>
  </>;
}
