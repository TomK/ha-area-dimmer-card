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

function canDim(stateObj) {
  return !!stateObj && !DEAD_STATES.has(stateObj.state) && isDimmable(stateObj);
}

/**
 * The light the card dims: the configured one, otherwise the area's only light.
 * The light must be available and support brightness. Null means no drag.
 */
export function pickLight(hass, areaId, configured) {
  if (configured) return canDim(hass.states?.[configured]) ? configured : null;
  const found = Object.keys(hass.entities ?? {}).filter(
    (id) => id.startsWith('light.') && canDim(hass.states?.[id]) && areaOf(hass, id) === areaId,
  );
  return found.length === 1 ? found[0] : null;
}

/**
 * The light a pressed area-controls button dims. The button's `control` is
 * HA's own: {type: 'entity', value: entity_id} for one entity, or
 * {type: 'domain', value: 'light'} for all lights in the area, which uses
 * pickLight. Null means no drag.
 */
export function lightForControl(hass, areaId, control, configured) {
  if (control?.type === 'entity') {
    const id = control.value;
    return typeof id === 'string' && id.startsWith('light.') && canDim(hass.states?.[id]) ? id : null;
  }
  if (control?.type === 'domain' && control.value === 'light') return pickLight(hass, areaId, configured);
  return null;
}

/** True when a pointerdown may start a new drag: primary pointer, main button, no drag in progress. */
export function canStartDrag(drag, ev) {
  return !drag && ev.isPrimary !== false && !(ev.button > 0);
}

/**
 * What a pointermove means for a pending or active drag `d` ({x, y, active, held}):
 * 'abandon' (no button held, or vertical movement first), 'wait' (below the
 * threshold), 'start' (enter the drag) or 'drag' (update the brightness).
 * A bar opened by a hold (`held`) waits until the finger moves past the threshold.
 */
export function classifyMove(d, ev, thresholdPx) {
  if (ev.buttons === 0) return 'abandon';
  const dx = Math.abs(ev.clientX - d.x);
  const dy = Math.abs(ev.clientY - d.y);
  if (d.active) return d.held && dx <= thresholdPx && dy <= thresholdPx ? 'wait' : 'drag';
  if (dy > thresholdPx && dy >= dx) return 'abandon';
  if (dx <= thresholdPx || dx <= dy) return 'wait';
  return 'start';
}

/** Brightness in percent that a drag starts from. */
export function startBrightness(stateObj) {
  if (stateObj?.state !== 'on') return 0;
  const b = stateObj.attributes?.brightness;
  if (b == null) return 100;
  return Math.round((b / 255) * 100);
}

/** Brightness for a finger at clientX over a card from leftPx, widthPx wide: left edge 0%, right edge 100%. */
export function positionToBrightness(clientX, leftPx, widthPx) {
  if (!(widthPx > 0)) return 0;
  const pct = Math.round(((clientX - leftPx) / widthPx) * 100);
  return Math.min(100, Math.max(0, pct));
}

/**
 * Calls fn at most once per intervalMs. A value that arrives too early is kept
 * and sent when the interval ends, or by flush(), unless it equals the last
 * value sent.
 */
export function createThrottle(fn, intervalMs, now = () => Date.now(), timers = globalThis) {
  let last = -Infinity;
  let lastValue;
  let pending;
  let hasPending = false;
  let timer = null;
  const send = (v) => {
    last = now();
    lastValue = v;
    hasPending = false;
    fn(v);
  };
  const sendPending = () => {
    timer = null;
    if (hasPending && pending !== lastValue) send(pending);
    hasPending = false;
  };
  return {
    call(v) {
      if (now() - last >= intervalMs) send(v);
      else {
        pending = v;
        hasPending = true;
        if (timer == null) timer = timers.setTimeout(sendPending, intervalMs - (now() - last));
      }
    },
    flush() {
      if (timer != null) timers.clearTimeout(timer);
      sendPending();
    },
  };
}

/* ---------------------------------------------------------------------------
 * Custom element (browser only)
 * ------------------------------------------------------------------------- */

const FEATURE_TAG = 'HUI-AREA-CONTROLS-CARD-FEATURE';
const BUTTON_TAG = 'HA-CONTROL-BUTTON';
const DRAG_START_PX = 8;
const THROTTLE_MS = 300;
const HOLD_MS = 400;

const STYLE = `
  :host { display: block; position: relative; touch-action: pan-y; -webkit-touch-callout: none; }
  :host(.dragging) { user-select: none; -webkit-user-select: none; }
  .bar {
    position: absolute; inset: 0; display: none; align-items: center;
    border-radius: var(--ha-card-border-radius, 12px); overflow: hidden;
    background: var(--card-background-color, var(--ha-card-background));
    border: var(--ha-card-border-width, 1px) solid var(--ha-card-border-color, var(--divider-color));
    box-sizing: border-box; pointer-events: none; z-index: 1;
  }
  .bar.open { display: flex; }
  .fill {
    position: absolute; inset: 0 auto 0 0; width: 0;
    background: var(--state-light-active-color, var(--amber-color, #ff9800)); opacity: 0.35;
  }
  .name {
    position: relative; padding: 0 16px; min-width: 0; overflow: hidden; text-overflow: ellipsis;
    white-space: nowrap; color: var(--primary-text-color);
    font-size: var(--ha-font-size-m, 14px); font-weight: var(--ha-font-weight-medium, 500);
  }
  .label {
    position: relative; margin-left: auto; padding: 0 16px; display: flex; gap: 8px;
    align-items: center; color: var(--primary-text-color);
    font-size: var(--ha-font-size-l, 16px); font-weight: var(--ha-font-weight-medium, 500);
    font-variant-numeric: tabular-nums;
  }
  .label ha-icon { color: var(--state-light-active-color, var(--amber-color, #ff9800)); }
`;

/** The area-controls button a pointer event started on, or null. */
function pressedButton(ev) {
  const path = ev.composedPath();
  const button = path.find((el) => el?.tagName === BUTTON_TAG);
  return button && path.some((el) => el?.tagName === FEATURE_TAG) ? button : null;
}

/** Number of buttons beside the pressed one, itself included. */
function buttonCount(button) {
  return [...(button.parentNode?.children ?? [])].filter((el) => el.tagName === BUTTON_TAG).length;
}

if (typeof customElements !== 'undefined' && !customElements.get('area-dimmer-card')) {
  class AreaDimmerCard extends HTMLElement {
    constructor() {
      super();
      this._root = this.attachShadow({ mode: 'open' });
      this._root.innerHTML = `<style>${STYLE}</style>
        <div class="bar"><div class="fill"></div><span class="name"></span>
          <div class="label"><ha-icon icon="mdi:lightbulb"></ha-icon><span class="pct"></span></div>
        </div>`;
      this._bar = this._root.querySelector('.bar');
      this._fill = this._root.querySelector('.fill');
      this._pct = this._root.querySelector('.pct');
      this._name = this._root.querySelector('.name');
      this._drag = null;
      this.addEventListener('pointerdown', (e) => this._down(e), true);
      this.addEventListener('pointermove', (e) => this._move(e), true);
      this.addEventListener('pointerup', (e) => this._up(e), true);
      this.addEventListener('pointercancel', () => this._end(), true);
      // A long press opens the bar; stop the browser's own long-press menu.
      this.addEventListener('contextmenu', (e) => { if (this._drag) e.preventDefault(); }, true);
    }

    setConfig(config) {
      if (!config?.area) throw new Error('area is required');
      this._config = config;
      const { light, ...rest } = config;
      const inner = { ...rest, type: 'area' };
      if (this._card) {
        this._card.setConfig?.(inner);
        return;
      }
      this._build(inner);
    }

    async _build(inner) {
      const helpers = await window.loadCardHelpers();
      const card = helpers.createCardElement(inner);
      if (this._hass) card.hass = this._hass;
      this._card = card;
      this._root.insertBefore(card, this._bar);
    }

    set hass(hass) {
      this._hass = hass;
      if (this._card) this._card.hass = hass;
    }

    getCardSize() {
      return this._card?.getCardSize?.() ?? 1;
    }

    getGridOptions() {
      return this._card?.getGridOptions?.() ?? { columns: 6, rows: 1, min_columns: 6 };
    }

    static getStubConfig(hass) {
      const area = Object.keys(hass?.areas ?? {})[0] ?? '';
      return { area, display_type: 'compact', features: [{ type: 'area-controls', controls: ['light'] }], features_position: 'inline' };
    }

    _down(ev) {
      if (!canStartDrag(this._drag, ev) || !this._hass) return;
      const button = pressedButton(ev);
      if (!button) return;
      const entityId = lightForControl(this._hass, this._config.area, button.control, this._config.light);
      if (!entityId) return;
      // With several buttons, name the light so it is clear which one dims.
      this._name.textContent = buttonCount(button) > 1
        ? this._hass.states[entityId]?.attributes?.friendly_name ?? entityId : '';
      this._drag = {
        entityId, pointerId: ev.pointerId, x: ev.clientX, y: ev.clientY,
        start: startBrightness(this._hass.states[entityId]), active: false, pct: null,
        throttle: createThrottle((pct) => this._send(entityId, pct), THROTTLE_MS),
      };
      const d = this._drag;
      d.holdTimer = setTimeout(() => { if (this._drag === d && !d.active) { d.held = true; this._open(d); } }, HOLD_MS);
    }

    /** Opens the bar at the light's current brightness; no service call until the pointer moves. */
    _open(d) {
      clearTimeout(d.holdTimer);
      d.active = true;
      d.pct = d.start;
      try { this.setPointerCapture(d.pointerId); } catch (_) { /* pointer already gone */ }
      this.classList.add('dragging');
      this._show(d.start);
      this._bar.classList.add('open');
    }

    _move(ev) {
      const d = this._drag;
      if (!d || ev.pointerId !== d.pointerId) return;
      const kind = classifyMove(d, ev, DRAG_START_PX);
      if (kind === 'abandon') { this._end(); return; }
      if (kind === 'wait') return;
      if (kind === 'start') this._open(d);
      d.held = false;
      ev.preventDefault();
      const rect = this.getBoundingClientRect();
      const pct = positionToBrightness(ev.clientX, rect.left, rect.width);
      if (pct !== d.pct) {
        d.pct = pct;
        this._show(pct);
        d.throttle.call(pct);
      }
    }

    _up(ev) {
      const d = this._drag;
      if (!d || ev.pointerId !== d.pointerId) return;
      if (d.active) this._swallowNextClick();
      this._end();
    }

    _end() {
      const d = this._drag;
      this._drag = null;
      if (!d) return;
      clearTimeout(d.holdTimer);
      if (!d.active) return;
      d.throttle.flush();
      this._bar.classList.remove('open');
      this.classList.remove('dragging');
    }

    _show(pct) {
      this._fill.style.width = `${pct}%`;
      this._pct.textContent = `${pct}%`;
    }

    _swallowNextClick() {
      const swallow = (e) => { e.stopPropagation(); e.preventDefault(); };
      this.addEventListener('click', swallow, { capture: true, once: true });
      // A click only follows if the pointer was released over the card.
      setTimeout(() => this.removeEventListener('click', swallow, { capture: true }), 400);
    }

    _send(entityId, pct) {
      if (pct === 0) this._hass.callService('light', 'turn_off', { entity_id: entityId });
      else this._hass.callService('light', 'turn_on', { entity_id: entityId, brightness_pct: pct });
    }
  }

  customElements.define('area-dimmer-card', AreaDimmerCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: 'area-dimmer-card',
    name: 'Area dimmer card',
    description: "The built-in area card, with press-and-drag dimming on its light button.",
  });
}
