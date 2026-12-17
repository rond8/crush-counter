import React from 'react';
import {AbsoluteFill, Series} from 'remotion';
import {Hook, Concept, DashboardScene} from './scenes/Part1';
import {Feelings, MatchScene} from './scenes/Part2';
import {Social, Play, Clubs, CTA} from './scenes/Part3';

// 30fps. Total = 3300 frames (110s).
export const Tour = () => {
  return (
    <AbsoluteFill style={{backgroundColor: '#160C22'}}>
      <Series>
        <Series.Sequence durationInFrames={360} name="Hook">
          <Hook />
        </Series.Sequence>
        <Series.Sequence durationInFrames={360} name="Concept">
          <Concept />
        </Series.Sequence>
        <Series.Sequence durationInFrames={360} name="Dashboard">
          <DashboardScene />
        </Series.Sequence>
        <Series.Sequence durationInFrames={600} name="Feelings">
          <Feelings />
        </Series.Sequence>
        <Series.Sequence durationInFrames={300} name="Match">
          <MatchScene />
        </Series.Sequence>
        <Series.Sequence durationInFrames={360} name="Social">
          <Social />
        </Series.Sequence>
        <Series.Sequence durationInFrames={360} name="Play">
          <Play />
        </Series.Sequence>
        <Series.Sequence durationInFrames={300} name="Clubs">
          <Clubs />
        </Series.Sequence>
        <Series.Sequence durationInFrames={300} name="CTA">
          <CTA />
        </Series.Sequence>
      </Series>
    </AbsoluteFill>
  );
};
