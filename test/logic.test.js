import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pickLight,
  startBrightness,
  dragToBrightness,
  createThrottle,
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

test('dragToBrightness is relative and clamped', () => {
  assert.equal(dragToBrightness(50, 100, 400), 75);
  assert.equal(dragToBrightness(50, -400, 400), 0);
  assert.equal(dragToBrightness(90, 200, 400), 100);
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
