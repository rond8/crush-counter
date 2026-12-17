import React, {useEffect} from 'react';
import {continueRender, delayRender, staticFile} from 'remotion';

// Brand fonts, self-hosted so renders never depend on the network.
let fontsReady = false;

const FONT_CSS = `
@font-face {
  font-family: 'Fraunces';
  font-style: italic;
  font-weight: 700;
  src: url('${staticFile('fonts/fraunces-italic-700.ttf')}') format('truetype');
}
@font-face {
  font-family: 'Fraunces';
  font-style: normal;
  font-weight: 600;
  src: url('${staticFile('fonts/fraunces-600.ttf')}') format('truetype');
}
@font-face {
  font-family: 'Fraunces';
  font-style: normal;
  font-weight: 900;
  src: url('${staticFile('fonts/fraunces-900.ttf')}') format('truetype');
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 600;
  src: url('${staticFile('fonts/jakarta-600.ttf')}') format('truetype');
}
@font-face {
  font-family: 'Plus Jakarta Sans';
  font-style: normal;
  font-weight: 800;
  src: url('${staticFile('fonts/jakarta-800.ttf')}') format('truetype');
}
`;

export const useBrandFonts = () => {
  const [handle] = React.useState(() =>
    fontsReady ? null : delayRender('Loading Crush Counter brand fonts'),
  );

  useEffect(() => {
    if (fontsReady) return;
    const style = document.createElement('style');
    style.textContent = FONT_CSS;
    document.head.appendChild(style);

    Promise.all([
      document.fonts.load('italic 700 100px Fraunces'),
      document.fonts.load('600 100px Fraunces'),
      document.fonts.load('900 100px Fraunces'),
      document.fonts.load('600 100px "Plus Jakarta Sans"'),
      document.fonts.load('800 100px "Plus Jakarta Sans"'),
    ])
      .then(() => document.fonts.ready)
      .then(() => {
        fontsReady = true;
        if (handle !== null) continueRender(handle);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
};
