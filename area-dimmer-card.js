/**
 * Area Dimmer Card: Home Assistant's compact area card with press-and-drag
 * dimming on its light button.
 *
 * The file is one ES module with no dependencies. The pure functions below are
 * exported for unit tests; the custom element is defined only in a browser.
 */

const DEAD_STATES = new Set(['unavailable', 'unknown']);

function isDimmable(stateObj) {
  const modes = stateObj?.attributes?.supported_color_modes ?? [];
  return modes.some((m) => m !== 'onoff');
}

function areaOf(hass, entityId) {
  const entry = hass.entities?.[entityId];
  if (!entry) return null;
  if (entry.area_id) return entry.area_id;
  return hass.devices?.[entry.device_id]?.area_id ?? null;
}

/**
 * The light the card dims: the configured one if it exists, otherwise the
 * area's only available light that supports brightness. Null means no drag.
 */
export function pickLight(hass, areaId, configured) {
  if (configured) return hass.states?.[configured] ? configured : null;
  const found = Object.keys(hass.entities ?? {}).filter((id) => {
    if (!id.startsWith('light.')) return false;
    const st = hass.states?.[id];
    return st && !DEAD_STATES.has(st.state) && isDimmable(st) && areaOf(hass, id) === areaId;
  });
  return found.length === 1 ? found[0] : null;
}

/** Brightness in percent that a drag starts from. */
export function startBrightness(stateObj) {
  if (stateObj?.state !== 'on') return 0;
  const b = stateObj.attributes?.brightness;
  if (b == null) return 100;
  return Math.round((b / 255) * 100);
}

/** Brightness after dragging dxPx across a card widthPx wide (full width = 100%). */
export function dragToBrightness(startPct, dxPx, widthPx) {
  const pct = Math.round(startPct + (dxPx / widthPx) * 100);
  return Math.min(100, Math.max(0, pct));
}

/**
 * Calls fn at most once per intervalMs. A value that arrives too early is kept
 * and sent by flush(), unless it equals the last value sent.
 */
export function createThrottle(fn, intervalMs, now = () => Date.now()) {
  let last = -Infinity;
  let lastValue;
  let pending;
  let hasPending = false;
  const send = (v) => {
    last = now();
    lastValue = v;
    hasPending = false;
    fn(v);
  };
  return {
    call(v) {
      if (now() - last >= intervalMs) send(v);
      else {
        pending = v;
        hasPending = true;
      }
    },
    flush() {
      if (hasPending && pending !== lastValue) send(pending);
      hasPending = false;
    },
  };
}
