import { useRef, useState } from "react";

const THRESHOLD = 64; // how far (in pixels) you must drag to trigger the reply
const MAX = 90;       // the bubble never moves further than this

// Swipe-right-to-reply, like WhatsApp. Spread `handlers` on the element you want to drag.
//   - Mostly-vertical movement is left alone, so the chat still scrolls normally.
//   - Mostly-horizontal movement to the right drags the bubble along.
//   - Let go past the threshold: onTrigger() runs (a tiny buzz, if the phone supports it).
//   - Let go early: the bubble springs back and nothing happens.
// `justSwiped` lets the bubble ignore the tap that some browsers fire right after a drag.
export function useSwipeReply(enabled, onTrigger) {
  const [dx, setDx] = useState(0);
  const start = useRef(null);
  const dxRef = useRef(0);
  const justSwiped = useRef(false);

  function move(value) {
    dxRef.current = value;
    setDx(value);
  }

  function end() {
    const s = start.current;
    start.current = null;
    if (!s?.locked) return;
    justSwiped.current = true;
    setTimeout(() => {
      justSwiped.current = false;
    }, 60);
    if (dxRef.current >= THRESHOLD) {
      navigator.vibrate?.(15);
      onTrigger();
    }
    move(0);
  }

  const handlers = {
    onPointerDown(e) {
      if (enabled) start.current = { x: e.clientX, y: e.clientY, locked: false };
    },
    onPointerMove(e) {
      const s = start.current;
      if (!s) return;
      const mx = e.clientX - s.x;
      const my = e.clientY - s.y;
      if (!s.locked) {
        // Going up/down: this is a scroll, not a swipe. Stop watching.
        if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
          start.current = null;
          return;
        }
        if (mx > 10 && mx > Math.abs(my)) {
          s.locked = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }
      }
      if (s.locked) move(Math.max(0, Math.min(mx, MAX)));
    },
    onPointerUp: end,
    onPointerCancel: end,
  };

  return { dx, handlers, justSwiped, threshold: THRESHOLD };
}
