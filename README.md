# Area Dimmer Card

Home Assistant's built-in compact **area card**, with press-and-drag dimming on its light button.

- At rest it is the built-in area card: same look, same options, same tap behaviour.
- **Tap the light button:** switches the light on or off.
- **Press and drag on the light button:** the button opens into a brightness bar across the card. The finger's position across the card sets the brightness: the left edge is 0% and the right edge is 100%. Let go to keep it. Dragging to 0% switches the light off.
- **Press and hold the light button:** the bar opens at the current brightness without changing the light. Drag to dim, or let go to close it.

Which light a button dims:

- **A button for one light** (`controls: [{entity_id: light.x}, …]`): that light, if it supports brightness. With two or more buttons, the bar shows the light's name.
- **The room's light button** (`controls: [light]`): the area's only dimmable light, or the one you name with `light:`.

## Install

HACS → Custom repositories → `https://github.com/TomK/ha-area-dimmer-card`, category **Dashboard**. Then download **Area Dimmer Card**.

## Use

Every option of the built-in `area` card works. Add `light` to choose the light to dim.

```yaml
type: custom:area-dimmer-card
area: cinema
display_type: compact
features:
  - type: area-controls
    controls: [light]
features_position: inline
sensor_classes: [temperature, humidity]
# light: light.cinema_light   # optional
```
