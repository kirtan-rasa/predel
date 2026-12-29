(function(root) {
  "use strict";

  var Predel = root.Predel = root.Predel || {};

  var PATTERNS = {
    quarter: [
      { at: 0, kind: "beat" }
    ],
    eighth: [
      { at: 0, kind: "beat" },
      { at: 0.5, kind: "tick" }
    ],
    eighthOffbeat: [
      { at: 0, kind: "beat" },
      { at: 0.5, kind: "accent" }
    ],
    triplet: [
      { at: 0, kind: "beat" },
      { at: 1 / 3, kind: "tick" },
      { at: 2 / 3, kind: "tick" }
    ],
    tripletOffbeat: [
      { at: 0, kind: "beat" },
      { at: 1 / 3, kind: "tick" },
      { at: 2 / 3, kind: "accent" }
    ],
    dotted: [
      { at: 0, kind: "beat" },
      { at: 0.75, kind: "accent" }
    ],
    sixteenth: [
      { at: 0, kind: "beat" },
      { at: 0.25, kind: "tick" },
      { at: 0.5, kind: "tick" },
      { at: 0.75, kind: "tick" }
    ],
    quintuplet: [
      { at: 0, kind: "beat" },
      { at: 1 / 5, kind: "tick" },
      { at: 2 / 5, kind: "tick" },
      { at: 3 / 5, kind: "tick" },
      { at: 4 / 5, kind: "tick" }
    ],
    sextuplet: [
      { at: 0, kind: "beat" },
      { at: 1 / 6, kind: "tick" },
      { at: 2 / 6, kind: "tick" },
      { at: 3 / 6, kind: "tick" },
      { at: 4 / 6, kind: "tick" },
      { at: 5 / 6, kind: "tick" }
    ],
    thirtysecond: [
      { at: 0, kind: "beat" },
      { at: 1 / 8, kind: "tick" },
      { at: 2 / 8, kind: "tick" },
      { at: 3 / 8, kind: "tick" },
      { at: 4 / 8, kind: "tick" },
      { at: 5 / 8, kind: "tick" },
      { at: 6 / 8, kind: "tick" },
      { at: 7 / 8, kind: "tick" }
    ]
  };

  var FREQUENCIES = {
    click: { tick: 850, normal: 1200, medium: 1450, strong: 1750 },
    beep: { tick: 880, normal: 1320, medium: 1560, strong: 1850 },
    wood: { tick: 700, normal: 1000, medium: 1220, strong: 1500 },
    cowbell: { tick: 520, normal: 700, medium: 800, strong: 950 }
  };
  var WAVEFORMS = { click: "sine", beep: "square", wood: "triangle", cowbell: "square" };
  var PEAKS = { tick: 0.45, normal: 0.72, medium: 0.88, strong: 1 };
  var ACCENT_TYPES = ["", "normal", "medium", "strong"];

  function createAudioEngine(options) {
    var getState = options.getState;
    var onBeat = options.onBeat || function() {};
    var onStart = options.onStart || function() {};
    var onStop = options.onStop || function() {};

    var audioContext = null;
    var masterGain = null;
    var playing = false;
    var lookaheadMs = 25;
    var scheduleAheadSeconds = 0.1;
    var nextBeatTime = 0;
    var currentBeat = 0;
    var schedulerTimer = null;
    var drawFrame = null;
    var noteQueue = [];
    var lastBeatTime = 0;

    function ensureAudio() {
      if (!audioContext) {
        var AudioContextClass = root.AudioContext || root.webkitAudioContext;
        if (!AudioContextClass) return false;

        try {
          audioContext = new AudioContextClass();
          masterGain = audioContext.createGain();
          masterGain.gain.value = getState().volume;
          masterGain.connect(audioContext.destination);
        } catch (error) {
          audioContext = null;
          masterGain = null;
          return false;
        }
      }

      if (audioContext.state === "suspended") {
        try {
          var resumeResult = audioContext.resume();
          if (resumeResult && typeof resumeResult.catch === "function") resumeResult.catch(function() {});
        } catch (error) {
          return false;
        }
      }
      return true;
    }

    function playClick(time, kind, duration) {
      var state = getState();
      var style = state.soundStyle;
      var frequencySet = FREQUENCIES[style] || FREQUENCIES.click;
      var oscillator = audioContext.createOscillator();
      var envelope = audioContext.createGain();
      var frequency = frequencySet[kind] || frequencySet.normal;
      var decayLimit = style === "cowbell" ? 0.09 : (kind === "strong" ? 0.045 : 0.035);
      var decay = Math.max(0.001, Math.min(duration * 0.85, decayLimit));

      oscillator.type = WAVEFORMS[style] || "sine";
      oscillator.frequency.setValueAtTime(frequency, time);

      if (style === "wood") {
        oscillator.frequency.exponentialRampToValueAtTime(
          Math.max(frequency * 0.55, 40),
          time + Math.min(decay, 0.03)
        );
      }

      envelope.gain.setValueAtTime(0.0001, time);
      envelope.gain.exponentialRampToValueAtTime(Math.max(PEAKS[kind] || PEAKS.normal, 0.0002), time + 0.001);
      envelope.gain.exponentialRampToValueAtTime(0.0001, time + decay);

      oscillator.connect(envelope);
      envelope.connect(masterGain);
      oscillator.start(time);
      oscillator.stop(time + decay + 0.01);
      oscillator.onended = function() {
        try {
          oscillator.disconnect();
          envelope.disconnect();
        } catch (error) {
          // Nodes may already be disconnected.
        }
      };
    }

    function scheduleBeat(beatIndex, beatTime, state) {
      var pattern = PATTERNS[state.subdivision] || PATTERNS.quarter;
      var beatDuration = 60 / state.bpm;

      pattern.forEach(function(event) {
        var time = beatTime + beatDuration * event.at;
        if (event.kind === "beat") {
          var accent = state.accents[beatIndex] === undefined ? 1 : state.accents[beatIndex];
          if (accent !== 0) {
            playClick(time, ACCENT_TYPES[accent] || "normal", beatDuration / pattern.length);
          }
          noteQueue.push({ time: time, beatIndex: beatIndex, isBeat: true });
          return;
        }

        playClick(time, event.kind === "accent" ? "medium" : "tick", beatDuration / pattern.length);
        noteQueue.push({ time: time, beatIndex: beatIndex, isBeat: false });
      });
      return pattern.length;
    }

    function schedule() {
      if (!playing || !audioContext) return;

      if (nextBeatTime < audioContext.currentTime - 0.05) {
        nextBeatTime = audioContext.currentTime + 0.02;
        noteQueue.length = 0;
      }

      var scheduledEvents = 0;
      while (nextBeatTime < audioContext.currentTime + scheduleAheadSeconds && scheduledEvents < 600) {
        var state = getState();
        var pattern = PATTERNS[state.subdivision] || PATTERNS.quarter;
        if (scheduledEvents > 0 && scheduledEvents + pattern.length > 600) break;

        scheduledEvents += scheduleBeat(currentBeat, nextBeatTime, state);
        nextBeatTime += 60 / state.bpm;
        currentBeat = (currentBeat + 1) % state.timeSig;
      }

      schedulerTimer = root.setTimeout(schedule, lookaheadMs);
    }

    function draw() {
      if (!playing || !audioContext) return;

      while (noteQueue.length && noteQueue[0].time < audioContext.currentTime) {
        var event = noteQueue.shift();
        if (event.isBeat) {
          var now = root.performance.now();
          if (now - lastBeatTime > 5) {
            lastBeatTime = now;
            onBeat(event.beatIndex);
          }
        }
      }
      drawFrame = root.requestAnimationFrame(draw);
    }

    function start() {
      if (playing) return true;
      if (!ensureAudio()) return false;

      currentBeat = 0;
      noteQueue = [];
      nextBeatTime = audioContext.currentTime + 0.05;
      playing = true;
      schedule();
      drawFrame = root.requestAnimationFrame(draw);
      onStart();
      return true;
    }

    function stop() {
      if (!playing) return;
      playing = false;
      root.clearTimeout(schedulerTimer);
      schedulerTimer = null;
      if (drawFrame !== null) root.cancelAnimationFrame(drawFrame);
      drawFrame = null;
      noteQueue.length = 0;
      onStop();
    }

    function toggle() {
      if (playing) stop();
      else start();
    }

    function setVolume(value) {
      if (masterGain) masterGain.gain.value = value;
    }

    function testSound() {
      if (!ensureAudio()) return false;
      if (getState().volume <= 0.01) return false;
      playClick(audioContext.currentTime + 0.025, "strong", 0.12);
      return true;
    }

    function getMuteReason(state) {
      if (state.volume <= 0.05) return "volume";
      var pattern = PATTERNS[state.subdivision] || PATTERNS.quarter;
      var hasSubdivisions = pattern.some(function(event) { return event.at > 0; });
      var allBeatsMuted = state.accents.every(function(level) { return level === 0; });
      return allBeatsMuted && !hasSubdivisions ? "accents" : "";
    }

    return {
      start: start,
      stop: stop,
      toggle: toggle,
      setVolume: setVolume,
      testSound: testSound,
      getMuteReason: getMuteReason,
      isPlaying: function() { return playing; }
    };
  }

  Predel.createAudioEngine = createAudioEngine;
})(window);
