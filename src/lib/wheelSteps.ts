/**
 * Turns wheel events into whole steps, positive for scrolling up.
 *
 * A mouse notch (a delta of 40 px or more) is one step. A touchpad sends a
 * stream of small deltas per flick, and one step per event let a single
 * gesture jump a control to its end, so those add up to a step per 100 px
 * instead. Horizontal scrolling gives no steps. Each control keeps its own
 * stepper, since the touchpad distance carries over between events.
 */
export function wheelStepper(): (e: WheelEvent) => number {
  let smoothDistance = 0;
  return (e) => {
    if (e.deltaY === 0 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return 0;
    const px = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? e.deltaY : e.deltaY * 40;
    if (Math.abs(px) >= 40) {
      smoothDistance = 0;
      return -Math.sign(px);
    }
    if (Math.sign(px) !== Math.sign(smoothDistance)) smoothDistance = 0;
    smoothDistance += px;
    const steps = Math.trunc(smoothDistance / 100);
    smoothDistance -= steps * 100;
    return -steps;
  };
}
