import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pickLight,
  startBrightness,
  positionToBrightness,
  createThrottle,
  classifyMove,
  canStartDrag,
  lightForControl,
} from '../area-dimmer-card.js';

const light = (state, modes = ['brightness'], attrs = {}) => ({
  state,
  attributes: { supported_color_modes: modes, ...attrs },
});

function makeHass({ entities = {}, devices = {}, states = {} }) {
  return { entities, devices, states };
}

test('pickLight finds the single dimmable light by entity area', () => {
  const hass = makeHass({
    entities: { 'light.a': { entity_id: 'light.a', area_id: 'cinema' } },
    states: { 'light.a': light('off') },
  });
  assert.equal(pickLight(hass, 'cinema'), 'light.a');
});

test('pickLight finds the single dimmable light by device area', () => {
  const hass = makeHass({
    entities: { 'light.a': { entity_id: 'light.a', area_id: null, device_id: 'd1' } },
    devices: { d1: { id: 'd1', area_id: 'cinema' } },
    states: { 'light.a': light('on') },
  });
  assert.equal(pickLight(hass, 'cinema'), 'light.a');
});

test('pickLight returns null for two dimmable lights', () => {
  const hass = makeHass({
    entities: {
      'light.a': { entity_id: 'light.a', area_id: 'cinema' },
      'light.b': { entity_id: 'light.b', area_id: 'cinema' },
    },
    states: { 'light.a': light('off'), 'light.b': light('off') },
  });
  assert.equal(pickLight(hass, 'cinema'), null);
});

test('pickLight ignores onoff-only lights', () => {
  const hass = makeHass({
    entities: {
      'light.a': { entity_id: 'light.a', area_id: 'cinema' },
      'light.b': { entity_id: 'light.b', area_id: 'cinema' },
    },
    states: { 'light.a': light('off', ['onoff']), 'light.b': light('off', ['color_temp']) },
  });
  assert.equal(pickLight(hass, 'cinema'), 'light.b');
});

test('pickLight ignores unavailable', () => {
  const hass = makeHass({
    entities: { 'light.a': { entity_id: 'light.a', area_id: 'cinema' } },
    states: { 'light.a': light('unavailable') },
  });
  assert.equal(pickLight(hass, 'cinema'), null);
});

test('pickLight: configured light wins', () => {
  const hass = makeHass({
    entities: {
      'light.a': { entity_id: 'light.a', area_id: 'cinema' },
      'light.b': { entity_id: 'light.b', area_id: 'cinema' },
    },
    states: { 'light.a': light('off'), 'light.b': light('off') },
  });
  assert.equal(pickLight(hass, 'cinema', 'light.b'), 'light.b');
});

test('pickLight ignores other areas and non-light entities', () => {
  const hass = makeHass({
    entities: {
      'light.a': { entity_id: 'light.a', area_id: 'kitchen' },
      'switch.c': { entity_id: 'switch.c', area_id: 'cinema' },
    },
    states: { 'light.a': light('off'), 'switch.c': { state: 'off', attributes: {} } },
  });
  assert.equal(pickLight(hass, 'cinema'), null);
});

test('startBrightness: off = 0', () => {
  assert.equal(startBrightness(light('off')), 0);
});

test('startBrightness: on with 128 = 50', () => {
  assert.equal(startBrightness(light('on', ['brightness'], { brightness: 128 })), 50);
});

test('startBrightness on without brightness = 100', () => {
  assert.equal(startBrightness(light('on', ['brightness'], { brightness: null })), 100);
});

test('positionToBrightness maps the finger across the card to 0-100, clamped', () => {
  assert.equal(positionToBrightness(100, 100, 400), 0);
  assert.equal(positionToBrightness(300, 100, 400), 50);
  assert.equal(positionToBrightness(500, 100, 400), 100);
  assert.equal(positionToBrightness(40, 100, 400), 0);
  assert.equal(positionToBrightness(620, 100, 400), 100);
  assert.equal(positionToBrightness(200, 100, 0), 0);
});

test('createThrottle limits calls and flushes the last value once', () => {
  let t = 1000;
  const sent = [];
  const th = createThrottle((v) => sent.push(v), 300, () => t);
  th.call(10);
  t += 100;
  th.call(20);
  assert.deepEqual(sent, [10]);
  th.flush();
  assert.deepEqual(sent, [10, 20]);
  th.flush();
  assert.deepEqual(sent, [10, 20]);
});

test('createThrottle sends again after the interval', () => {
  let t = 0;
  const sent = [];
  const th = createThrottle((v) => sent.push(v), 300, () => t);
  th.call(1);
  t = 400;
  th.call(2);
  assert.deepEqual(sent, [1, 2]);
});

test('pickLight: configured light that is unavailable gives no drag', () => {
  const hass = makeHass({
    entities: { 'light.a': { entity_id: 'light.a', area_id: 'cinema' } },
    states: { 'light.a': light('unavailable') },
  });
  assert.equal(pickLight(hass, 'cinema', 'light.a'), null);
});

test('pickLight: configured on/off-only light gives no drag', () => {
  const hass = makeHass({
    entities: { 'light.a': { entity_id: 'light.a', area_id: 'cinema' } },
    states: { 'light.a': light('off', ['onoff']) },
  });
  assert.equal(pickLight(hass, 'cinema', 'light.a'), null);
});

test('classifyMove: no button pressed abandons a pending drag (mouse hover)', () => {
  const d = { x: 100, y: 50, active: false };
  assert.equal(classifyMove(d, { clientX: 200, clientY: 50, buttons: 0 }, 8), 'abandon');
});

test('classifyMove: no button pressed ends an active drag', () => {
  const d = { x: 100, y: 50, active: true };
  assert.equal(classifyMove(d, { clientX: 120, clientY: 50, buttons: 0 }, 8), 'abandon');
});

test('classifyMove: vertical first abandons, small waits, horizontal starts, active drags', () => {
  const d = { x: 100, y: 50, active: false };
  assert.equal(classifyMove(d, { clientX: 102, clientY: 70, buttons: 1 }, 8), 'abandon');
  assert.equal(classifyMove(d, { clientX: 105, clientY: 52, buttons: 1 }, 8), 'wait');
  assert.equal(classifyMove(d, { clientX: 112, clientY: 52, buttons: 1 }, 8), 'start');
  assert.equal(classifyMove({ ...d, active: true }, { clientX: 101, clientY: 90, buttons: 1 }, 8), 'drag');
});

test('canStartDrag: not while a drag is in progress, not for a second finger', () => {
  assert.equal(canStartDrag(null, { isPrimary: true, button: 0 }), true);
  assert.equal(canStartDrag({ active: true }, { isPrimary: true, button: 0 }), false);
  assert.equal(canStartDrag(null, { isPrimary: false, button: 0 }), false);
  assert.equal(canStartDrag(null, { isPrimary: true, button: 2 }), false);
});

test('createThrottle sends a held value when the interval ends, without a further call', () => {
  let t = 0;
  const timers = [];
  const fakeTimers = {
    setTimeout: (fn, ms) => { timers.push({ fn, at: t + ms }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].fn = null; },
  };
  const sent = [];
  const th = createThrottle((v) => sent.push(v), 300, () => t, fakeTimers);
  th.call(10);
  t = 100;
  th.call(40);
  assert.deepEqual(sent, [10]);
  t = 300;
  for (const x of timers) if (x.fn && x.at <= t) x.fn();
  assert.deepEqual(sent, [10, 40]);
  th.flush();
  assert.deepEqual(sent, [10, 40]);
});

test('classifyMove: after a hold, small wobble waits and a real move drags', () => {
  const d = { x: 100, y: 50, active: true, held: true };
  assert.equal(classifyMove(d, { clientX: 104, clientY: 53, buttons: 1 }, 8), 'wait');
  assert.equal(classifyMove(d, { clientX: 112, clientY: 50, buttons: 1 }, 8), 'drag');
  assert.equal(classifyMove(d, { clientX: 100, clientY: 50, buttons: 0 }, 8), 'abandon');
});

const twoLights = () => makeHass({
  entities: {
    'light.lamp': { entity_id: 'light.lamp', area_id: 'bedroom' },
    'light.strip': { entity_id: 'light.strip', area_id: 'bedroom' },
    'light.plain': { entity_id: 'light.plain', area_id: 'bedroom' },
    'switch.fan': { entity_id: 'switch.fan', area_id: 'bedroom' },
  },
  states: {
    'light.lamp': light('off', ['color_temp', 'hs']),
    'light.strip': light('on', ['xy'], { brightness: 51 }),
    'light.plain': light('off', ['onoff']),
    'switch.fan': { state: 'off', attributes: {} },
  },
});

test('lightForControl: an entity button dims its own light', () => {
  const hass = twoLights();
  assert.equal(lightForControl(hass, 'bedroom', { type: 'entity', value: 'light.lamp' }), 'light.lamp');
  assert.equal(lightForControl(hass, 'bedroom', { type: 'entity', value: 'light.strip' }), 'light.strip');
});

test('lightForControl: an entity button ignores the configured light', () => {
  assert.equal(lightForControl(twoLights(), 'bedroom', { type: 'entity', value: 'light.strip' }, 'light.lamp'), 'light.strip');
});

test('lightForControl: on/off-only light, non-light entity or unknown control gives no drag', () => {
  const hass = twoLights();
  assert.equal(lightForControl(hass, 'bedroom', { type: 'entity', value: 'light.plain' }), null);
  assert.equal(lightForControl(hass, 'bedroom', { type: 'entity', value: 'switch.fan' }), null);
  assert.equal(lightForControl(hass, 'bedroom', { type: 'domain', value: 'switch' }), null);
  assert.equal(lightForControl(hass, 'bedroom', undefined), null);
});

test('lightForControl: the room light button uses pickLight', () => {
  const hass = twoLights();
  assert.equal(lightForControl(hass, 'bedroom', { type: 'domain', value: 'light' }), null);
  assert.equal(lightForControl(hass, 'bedroom', { type: 'domain', value: 'light' }, 'light.lamp'), 'light.lamp');
});
