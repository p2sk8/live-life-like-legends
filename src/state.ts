// Shared mutable game state and the player animation context.
import { V } from './util';

// Cross-module mutable state. ES module bindings are read-only to importers, so state that
// several modules reassign lives on this object instead.
export const game = {
  selected: null, // part id
  selBone: null, // bone index
  swimming: false, // any play mode
  mode: null, // 'swim' | 'land'
  inMenu: false,
  edDirty: true, // editor legs need rebuilding
  time: 0,
};
// animation context for the player's creature, passed to every part's userData.anim
export const ctx = {t:0, ph:0, turn:0, dt:0, swim:0, land:false, air:false, look:new V()};
