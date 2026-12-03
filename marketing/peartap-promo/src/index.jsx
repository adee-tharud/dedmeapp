import React from 'react';
import {Audio} from '@remotion/media';
import {AbsoluteFill, Composition, Folder, Series, registerRoot, staticFile, useVideoConfig} from 'remotion';
import {CheckInScene} from './check-in';
import {EndCard} from './end-card';
import {GardenScene} from './garden';
import {LovedOneScene} from './loved-one';
import {SecretScene} from './secret';

function PearTapPromo() {
  const {fps} = useVideoConfig();
  return <AbsoluteFill>
    <Series>
      <Series.Sequence name="One tap" durationInFrames={5 * fps} premountFor={fps}><CheckInScene /></Series.Sequence>
      <Series.Sequence name="Mom’s check-in" durationInFrames={5 * fps} premountFor={fps}><LovedOneScene /></Series.Sequence>
      <Series.Sequence name="In the garden" durationInFrames={5 * fps} premountFor={fps}><GardenScene /></Series.Sequence>
      <Series.Sequence name="Secret Message" durationInFrames={6 * fps} premountFor={fps}><SecretScene /></Series.Sequence>
      <Series.Sequence name="PearTap end card" durationInFrames={3 * fps} premountFor={fps}><EndCard /></Series.Sequence>
    </Series>
    <Audio src={staticFile('promo-mix.wav')} />
  </AbsoluteFill>;
}

registerRoot(() => <>
  <Composition id="PearTapPromo" component={PearTapPromo} width={1080} height={1920} fps={30} durationInFrames={720} />
  <Folder name="Scenes">
    <Composition id="OneTap" component={CheckInScene} width={1080} height={1920} fps={30} durationInFrames={150} />
    <Composition id="LovedOne" component={LovedOneScene} width={1080} height={1920} fps={30} durationInFrames={150} />
    <Composition id="Garden" component={GardenScene} width={1080} height={1920} fps={30} durationInFrames={150} />
    <Composition id="SecretMessage" component={SecretScene} width={1080} height={1920} fps={30} durationInFrames={180} />
    <Composition id="EndCard" component={EndCard} width={1080} height={1920} fps={30} durationInFrames={90} />
  </Folder>
</>);
