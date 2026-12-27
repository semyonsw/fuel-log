/**
 * Every area's table merged into one. Add an area here after creating
 * `strings/<area>.ts`; keys are prefixed with the area so they never collide.
 */

import { ai } from './ai';
import { app } from './app';
import { autostart } from './autostart';
import { chat } from './chat';
import { common } from './common';
import { components } from './components';
import { estimate } from './estimate';
import { form } from './form';
import { lib } from './lib';
import { odometer } from './odometer';
import { places } from './places';
import { services } from './services';
import { stats } from './stats';
import { summary } from './summary';
import { welcome } from './welcome';

const AREAS = [
  common,
  welcome,
  components,
  services,
  summary,
  lib,
  app,
  form,
  ai,
  chat,
  stats,
  odometer,
  estimate,
  places,
  autostart,
] as const;

type Merge<T extends readonly object[]> = T extends readonly [
  infer H extends object,
  ...infer R extends readonly object[],
]
  ? H & Merge<R>
  : unknown;

export const STRINGS = Object.assign({}, ...AREAS) as Merge<typeof AREAS>;
