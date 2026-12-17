import React from 'react';
import {Composition} from 'remotion';
import {Tour} from './Tour';
import {NovemberSquare, NovemberTeaser} from './teaser/NovemberTeaser';
import {NovemberPoster, NovemberPromo} from './promo/NovemberPromo';

export const RemotionRoot = () => {
  return (
    <>
      <Composition
        id="TourVideo"
        component={Tour}
        durationInFrames={3300}
        fps={30}
        width={1280}
        height={720}
      />
      <Composition
        id="NovemberTeaser"
        component={NovemberTeaser}
        durationInFrames={210}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="NovemberSquare"
        component={NovemberSquare}
        durationInFrames={210}
        fps={30}
        width={1080}
        height={1080}
      />
      <Composition
        id="NovemberPromo"
        component={NovemberPromo}
        durationInFrames={750}
        fps={30}
        width={1080}
        height={1920}
      />
      <Composition
        id="NovemberPoster"
        component={NovemberPoster}
        durationInFrames={1}
        fps={30}
        width={1080}
        height={1080}
      />
    </>
  );
};
