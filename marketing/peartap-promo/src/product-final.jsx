import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {OriginalFilm} from './product-film-scenes';
registerRoot(()=> <Composition id="PearTapFinal" component={OriginalFilm} width={1080} height={1920} fps={24} durationInFrames={996}/>);
