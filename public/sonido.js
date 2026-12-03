'use strict';

function createTriviaAudio(initial, onChange, controls) {
  let enabled = initial;
  let context;
  const report = () => onChange(enabled, context);

  async function unlock() {
    if(window.triviaPauseActive)return;
    if (!enabled || context?.state === 'running') return;
    try {
      if (!context) {
        context = new AudioContext();
        context.addEventListener('statechange', report);
        report();
      }
      await context.resume();
    } catch {
      // The first interaction will try again if playback is blocked.
    }
  }

  function setEnabled(value) {
    enabled = value;
    report();
    return unlock();
  }

  const onGesture = (event) => {
    if (controls.some((control) => control.contains(event.target))) return;
    unlock();
  };
  document.addEventListener('click', onGesture, true);
  document.addEventListener('keydown', onGesture, true);
  return { get enabled() { return enabled; }, get context() { return context; }, setEnabled, unlock };
}
