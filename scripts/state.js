(function(root) {
  "use strict";

  var Predel = root.Predel = root.Predel || {};
  var STORAGE_KEY = "predel-metronome-v1";

  var DEFAULTS = {
    bpm: 120,
    timeSig: 4,
    subdivision: 1,
    volume: 0.7,
    soundStyle: "click",
    accents: [3, 1, 1, 1],
    theme: null
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function createState() {
    var state = {
      bpm: DEFAULTS.bpm,
      timeSig: DEFAULTS.timeSig,
      subdivision: DEFAULTS.subdivision,
      volume: DEFAULTS.volume,
      soundStyle: DEFAULTS.soundStyle,
      accents: DEFAULTS.accents.slice(),
      theme: DEFAULTS.theme
    };

    try {
      var raw = root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved && typeof saved === "object") {
          if (typeof saved.bpm === "number") state.bpm = clamp(Math.round(saved.bpm), 1, 5000);
          if (typeof saved.timeSig === "number") state.timeSig = clamp(Math.round(saved.timeSig), 1, 12);
          if ([1, 2, 3, 4].indexOf(saved.subdivision) !== -1) state.subdivision = saved.subdivision;
          if (typeof saved.volume === "number") state.volume = clamp(saved.volume, 0, 1);
          if (["click", "beep", "wood", "cowbell"].indexOf(saved.soundStyle) !== -1) state.soundStyle = saved.soundStyle;
          if (Array.isArray(saved.accents)) {
            state.accents = saved.accents.slice(0, 12).map(function(level) {
              var number = Number(level);
              return Number.isFinite(number) ? clamp(Math.round(number), 0, 3) : 1;
            });
          }
          if (saved.theme === "light" || saved.theme === "dark") state.theme = saved.theme;
        }
      }
    } catch (error) {
      // Ignore unavailable storage and malformed saved preferences.
    }

    state.accents = state.accents.slice(0, state.timeSig);
    while (state.accents.length < state.timeSig) {
      state.accents.push(state.accents.length === 0 ? 3 : 1);
    }
    return state;
  }

  function saveState(state) {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        bpm: state.bpm,
        timeSig: state.timeSig,
        subdivision: state.subdivision,
        volume: state.volume,
        soundStyle: state.soundStyle,
        accents: state.accents,
        theme: state.theme
      }));
    } catch (error) {
      // Storage can be disabled; the metronome remains usable for this session.
    }
  }

  Predel.clamp = clamp;
  Predel.createState = createState;
  Predel.saveState = saveState;
})(window);
