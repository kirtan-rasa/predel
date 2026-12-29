(function(root) {
  "use strict";

  var Predel = root.Predel = root.Predel || {};
  var STORAGE_KEY = "predel-metronome-v1";

  var DEFAULTS = {
    bpm: 120,
    timeSig: 4,
    subdivision: "quarter",
    volume: 0.7,
    soundStyle: "click",
    accents: [3, 1, 1, 1],
    muteReminder: true
  };

  var VALID_SUBDIVISIONS = [
    "quarter", "eighth", "eighthOffbeat", "triplet", "tripletOffbeat",
    "dotted", "sixteenth", "quintuplet", "sextuplet", "thirtysecond"
  ];
  var LEGACY_SUBDIVISIONS = {
    1: "quarter",
    2: "eighth",
    3: "triplet",
    4: "sixteenth"
  };

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function normalizeBpm(value, fallback) {
    var number = Number(value);
    if (!Number.isFinite(number) || number < 1) return fallback;
    return Math.max(1, Math.round(number));
  }

  function normalizeSubdivision(value) {
    if (VALID_SUBDIVISIONS.indexOf(value) !== -1) return value;
    if (Object.prototype.hasOwnProperty.call(LEGACY_SUBDIVISIONS, value)) {
      return LEGACY_SUBDIVISIONS[value];
    }
    return DEFAULTS.subdivision;
  }

  function createState() {
    var state = {
      bpm: DEFAULTS.bpm,
      timeSig: DEFAULTS.timeSig,
      subdivision: DEFAULTS.subdivision,
      volume: DEFAULTS.volume,
      soundStyle: DEFAULTS.soundStyle,
      accents: DEFAULTS.accents.slice(),
      muteReminder: DEFAULTS.muteReminder
    };

    try {
      var raw = root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        if (saved && typeof saved === "object") {
          state.bpm = normalizeBpm(saved.bpm, state.bpm);
          if (typeof saved.timeSig === "number") state.timeSig = clamp(Math.round(saved.timeSig), 1, 12);
          state.subdivision = normalizeSubdivision(saved.subdivision);
          if (typeof saved.volume === "number" && Number.isFinite(saved.volume)) state.volume = clamp(saved.volume, 0, 1);
          if (["click", "beep", "wood", "cowbell"].indexOf(saved.soundStyle) !== -1) state.soundStyle = saved.soundStyle;
          if (typeof saved.muteReminder === "boolean") state.muteReminder = saved.muteReminder;
          if (Array.isArray(saved.accents)) {
            state.accents = saved.accents.slice(0, 12).map(function(level) {
              var number = Number(level);
              return Number.isFinite(number) ? clamp(Math.round(number), 0, 3) : 1;
            });
          }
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
        muteReminder: state.muteReminder
      }));
    } catch (error) {
      // Storage can be disabled; the metronome remains usable for this session.
    }
  }

  Predel.clamp = clamp;
  Predel.normalizeBpm = normalizeBpm;
  Predel.createState = createState;
  Predel.saveState = saveState;
})(window);
