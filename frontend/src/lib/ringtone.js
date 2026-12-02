let ctx = null;
let timer = null;

// A simple ringing sound made with the browser's audio (no sound file needed),
// plus a vibration. Browsers may stay silent until the person has tapped the page once.
export function startRing() {
  stopRing();
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const beep = () => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 440;
      gain.gain.value = 0.15;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
      navigator.vibrate?.([300, 150, 300]);
    };
    beep();
    timer = setInterval(beep, 2000);
  } catch {
    /* no sound available: the screen still shows the call */
  }
}

export function stopRing() {
  clearInterval(timer);
  timer = null;
  ctx?.close().catch(() => {});
  ctx = null;
  navigator.vibrate?.(0);
}
