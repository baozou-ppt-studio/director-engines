import React from "react";
import {Composition} from "remotion";
import {ChatShort} from "./ChatShort";
import {ExplainShort} from "./ExplainShort";
import type {ShortProps} from "./common";

const meta = ({props}: {props: ShortProps}) => ({durationInFrames: Math.ceil(props.durationSec * 30), fps: 30});
const base = {width: 1080, height: 1920, fps: 30, durationInFrames: 900, calculateMetadata: meta as any,
  defaultProps: {id: "", title: "", durationSec: 30, fps: 30, music: {src: "", gain: 0}, lines: [], segments: [], sfx: [], chat: null} as ShortProps};
export const Root: React.FC = () => <>
  <Composition id="ChatShort" component={ChatShort as any} {...base} />
  <Composition id="ExplainShort" component={ExplainShort as any} {...base} />
</>;
