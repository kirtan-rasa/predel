(function(root) {
  "use strict";

  var Predel = root.Predel = root.Predel || {};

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
    var nextNoteTime = 0;
    var currentSub = 0;
    var schedulerTimer = null;
    var drawFrame = null;
    var noteQueue = [];
    var lastBeatTime = 0;

    var FREQUENCIES = {
      click: { tick: 850, normal: 1200, medium: 1450, strong: 1750 },
      beep: { tick: 880, normal: 1320, medium: 1560, strong: 1850 },
      wood: { tick: 700, normal: 1000, medium: 1220, strong: 1500 },
      cowbell: { tick: 520, normal: 700, medium: 800, strong: 950 }
    };
    var WAVEFORMS = { click: "sine", beep: "square", wood: "triangle", cowbell: "square" };
    var PEAKS = { tick: 0.45, normal: 0.72, medium: 0.88, strong: 1 };
    var ACCENT_TYPES = ["", "normal", "medium", "strong"];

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
        audioContext.resume().catch(function() {});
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
      var decay = Math.max(0.001, Math.min(
        duration * 0.85,
        style === "cowbell" ? 0.09 : (kind === "strong" ? 0.045 : 0.035)
      ));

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

    function scheduleNote(subIndex, time) {
      var state = getState();
      var subdivision = state.subdivision;
      var beatIndex = Math.floor(subIndex / subdivision) % state.timeSig;
      var isBeatStart = subIndex % subdivision === 0;
      var secondsPerSubdivision = (60 / state.bpm) / subdivision;

      noteQueue.push({ subIndex: subIndex, time: time });
      if (!isBeatStart) {
        playClick(time, "tick", secondsPerSubdivision);
        return;
      }

      var accent = state.accents[beatIndex] === undefined ? 1 : state.accents[beatIndex];
      if (accent === 0) return;
      playClick(time, ACCENT_TYPES[accent] || "normal", secondsPerSubdivision);
    }

    function advanceNote() {
      var state = getState();
      nextNoteTime += (60 / state.bpm) / state.subdivision;
      currentSub = (currentSub + 1) % (state.timeSig * state.subdivision);
    }

    function schedule() {
      if (!playing || !audioContext) return;

      // Recover cleanly after the browser has suspended or throttled the page.
      if (nextNoteTime < audioContext.currentTime - 0.05) {
        nextNoteTime = audioContext.currentTime + 0.02;
        noteQueue.length = 0;
      }

      var guard = 0;
      while (nextNoteTime < audioContext.currentTime + scheduleAheadSeconds && guard++ < 600) {
        scheduleNote(currentSub, nextNoteTime);
        advanceNote();
      }
      schedulerTimer = root.setTimeout(schedule, lookaheadMs);
    }

    function draw() {
      if (!playing || !audioContext) return;

      var dueNote = null;
      while (noteQueue.length && noteQueue[0].time < audioContext.currentTime) {
        dueNote = noteQueue.shift();
      }

      if (dueNote) {
        var state = getState();
        if (dueNote.subIndex % state.subdivision === 0) {
          var beatIndex = Math.floor(dueNote.subIndex / state.subdivision) % state.timeSig;
          var now = root.performance.now();
          if (now - lastBeatTime > 8) {
            lastBeatTime = now;
            onBeat(beatIndex);
          }
        }
      }
      drawFrame = root.requestAnimationFrame(draw);
    }

    function start() {
      if (playing) return true;
      if (!ensureAudio()) return false;

      currentSub = 0;
      noteQueue = [];
      nextNoteTime = audioContext.currentTime + 0.05;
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

    return {
      start: start,
      stop: stop,
      toggle: toggle,
      setVolume: setVolume,
      isPlaying: function() { return playing; }
    };
  }

  Predel.createAudioEngine = createAudioEngine;
})(window);
