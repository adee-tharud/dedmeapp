import React from 'react';
import {staticFile} from 'remotion';
import {Spark, white} from './art';
import {SimpleText} from './interiors';
import {Canvas, pop, ramp, useSeconds} from './motion';

export function EndCard() {
  const time = useSeconds();
  const title = ramp(time, .20, .52);
  const line = ramp(time, .48, .82);
  return <Canvas background="#154ba5">
    <defs>
      <radialGradient id="blue-glow" cx=".48" cy=".37" r=".75">
        <stop stopColor="#4a86e0" /><stop offset=".52" stopColor="#225dbb" /><stop offset="1" stopColor="#154393" />
      </radialGradient>
    </defs>
    <rect width="540" height="960" fill="url(#blue-glow)" />
    <circle cx="270" cy="401" r="253" fill="none" stroke="#b4d4ff" strokeWidth="1.8" opacity=".39" />
    <circle cx="270" cy="401" r="280" fill="none" stroke="#b4d4ff" strokeWidth="1.3" opacity=".23" />
    <path d="M0 795q191-46 368-20 90 12 172 39v146H0Z" fill="#123f8a" opacity=".46" />
    <Spark x={108} y={338} scale={.89 * ramp(time, .18, .54)} color="#f6cf70" />
    <Spark x={436} y={275} scale={.68 * ramp(time, .46, .81)} color="#f8df95" />
    <Spark x={431} y={489} scale={.54 * ramp(time, .55, .9)} color="#bad9ff" />
    <g transform={`translate(270 ${346 + 12 * Math.sin(time * 1.45)}) scale(${pop(time, 0)})`}>
      <rect x="-81" y="-72" width="166" height="166" rx="42" fill="#143878" opacity=".33" />
      <rect x="-83" y="-83" width="166" height="166" rx="42" fill="#fef5df" />
      <rect x="-75" y="-75" width="150" height="150" rx="35" fill="none" stroke="#f2dba9" strokeWidth="1.7" />
      <image href={staticFile('pear-mark.svg')} x="-53" y="-53" width="106" height="106" />
    </g>
    <g opacity={title} transform={`translate(0 ${20 * (1 - title)})`}>
      <SimpleText x={270} y={558} size={77} weight={900} color={white}>PearTap</SimpleText>
    </g>
    <g opacity={line} transform={`translate(0 ${15 * (1 - line)})`}>
      <SimpleText x={270} y={635} size={32} weight={750} color="#fff7e5">A little check-in.</SimpleText>
      <SimpleText x={270} y={679} size={32} weight={850} color="#ffe096">A lot of peace of mind.</SimpleText>
    </g>
  </Canvas>;
}
