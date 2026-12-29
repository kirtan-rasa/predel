(function(root) {
  "use strict";

  var Predel = root.Predel = root.Predel || {};

  function init() {
    var state = Predel.createState();
    var get = function(id) { return document.getElementById(id); };

    var panel = get("panel");
    var bpmInput = get("bpmInput");
    var msPerBeat = get("msPerBeat");
    var hzPerBeat = get("hzPerBeat");
    var sigReadout = get("sigReadout");
    var subdivisionReadout = get("subdivisionReadout");
    var playButton = get("playBtn");
    var playIcon = get("playIcon");
    var presetsElement = get("presets");
    var beatGrid = get("beatGrid");
    var sigValue = get("sigVal");
    var sigMinus = get("sigMinus");
    var sigPlus = get("sigPlus");
    var subdivisionSelect = get("subdivision");
    var soundSelect = get("soundStyle");
    var volumeInput = get("volume");
    var volumeValue = get("volumeValue");
    var tapButton = get("tapBtn");
    var themeButton = get("themeToggle");
    var lcd = document.querySelector(".digital-display");

    var dial = Predel.createTempoDial({
      svg: get("tachSvg"),
      trackArc: get("trackArc"),
      progressArc: get("progressArc"),
      ticksGroup: get("ticksGroup"),
      needle: get("needle"),
      onChange: function(value) { setTempo(value); }
    });

    var audio = Predel.createAudioEngine({
      getState: function() { return state; },
      onBeat: flashBeat,
      onStart: updatePlayButton,
      onStop: updatePlayButton
    });

    var lastActiveBeat = null;
    var tapTimes = [];
    var saveTimer = null;

    function persist() {
      root.clearTimeout(saveTimer);
      saveTimer = root.setTimeout(function() {
        Predel.saveState(state);
      }, 120);
    }

    function updateTempoReadout() {
      bpmInput.value = String(state.bpm);
      var milliseconds = 60000 / state.bpm;
      msPerBeat.textContent = (milliseconds >= 1000 ? Math.round(milliseconds) : milliseconds.toFixed(1)) + " ms";
      hzPerBeat.textContent = (state.bpm / 60).toFixed(2) + " Hz";
      presetsElement.querySelectorAll("button").forEach(function(button) {
        var selected = Number(button.dataset.value) === state.bpm;
        button.classList.toggle("selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
    }

    function setTempo(value) {
      var number = Number(value);
      if (!Number.isFinite(number)) number = state.bpm;
      var next = Predel.clamp(Math.round(number), 1, 5000);
      if (next === state.bpm) {
        updateTempoReadout();
        return;
      }
      state.bpm = next;
      updateTempoReadout();
      dial.setTempo(state.bpm, false);
      persist();
    }

    function updateMeter() {
      sigValue.textContent = state.timeSig + "/4";
      sigReadout.textContent = state.timeSig + "/4";
      sigMinus.disabled = state.timeSig <= 1;
      sigPlus.disabled = state.timeSig >= 12;
      sigMinus.setAttribute("aria-label", "Уменьшить размер такта, сейчас " + state.timeSig + "/4");
      sigPlus.setAttribute("aria-label", "Увеличить размер такта, сейчас " + state.timeSig + "/4");
    }

    function updateSubdivision() {
      var labels = {
        1: "♩",
        2: "♪",
        3: "♪³",
        4: "♬"
      };
      subdivisionReadout.textContent = labels[state.subdivision];
      subdivisionSelect.value = String(state.subdivision);
    }

    function updateSound() {
      soundSelect.value = state.soundStyle;
    }

    function updateVolume() {
      volumeInput.value = String(state.volume);
      volumeValue.textContent = Math.round(state.volume * 100) + "%";
      audio.setVolume(state.volume);
    }

    function buildBeatGrid() {
      beatGrid.innerHTML = "";
      for (var index = 0; index < state.timeSig; index++) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "beat-dot";
        button.dataset.index = String(index);
        button.dataset.level = String(state.accents[index] === undefined ? 1 : state.accents[index]);
        button.setAttribute("aria-label", "Доля " + (index + 1) + ": " + accentName(Number(button.dataset.level)));
        button.addEventListener("click", function() {
          var beatIndex = Number(this.dataset.index);
          state.accents[beatIndex] = (state.accents[beatIndex] + 1) % 4;
          this.dataset.level = String(state.accents[beatIndex]);
          this.setAttribute("aria-label", "Доля " + (beatIndex + 1) + ": " + accentName(state.accents[beatIndex]));
          persist();
        });
        beatGrid.appendChild(button);
      }
    }

    function accentName(level) {
      return ["без звука", "обычная", "средняя", "сильная"][level] || "обычная";
    }

    function flashBeat(index) {
      if (lastActiveBeat) lastActiveBeat.classList.remove("active");
      var button = beatGrid.querySelector('[data-index="' + index + '"]');
      if (button) {
        button.classList.add("active");
        lastActiveBeat = button;
      }

      lcd.classList.remove("pulse");
      void lcd.offsetWidth;
      lcd.classList.add("pulse");
    }

    function updatePlayButton() {
      var playing = audio.isPlaying();
      playButton.classList.toggle("is-playing", playing);
      playButton.setAttribute("aria-pressed", String(playing));
      playButton.setAttribute("aria-label", playing ? "Стоп" : "Старт");
      playIcon.innerHTML = playing
        ? '<rect x="6" y="5" width="4.5" height="14" rx="1"></rect><rect x="13.5" y="5" width="4.5" height="14" rx="1"></rect>'
        : '<path d="M8 5v14l11-7z"/>';
      if (!playing && lastActiveBeat) {
        lastActiveBeat.classList.remove("active");
        lastActiveBeat = null;
      }
    }

    function buildPresets() {
      var values = [40, 60, 90, 120, 140, 180, 240, 300, 500, 1000, 2000, 5000];
      presetsElement.innerHTML = "";
      values.forEach(function(value) {
        var button = document.createElement("button");
        button.type = "button";
        button.dataset.value = String(value);
        button.textContent = String(value);
        button.setAttribute("aria-label", "Установить " + value + " BPM");
        button.setAttribute("aria-pressed", String(value === state.bpm));
        if (value >= 1000) button.classList.add("hot");
        if (value === state.bpm) button.classList.add("selected");
        button.addEventListener("click", function() { setTempo(value); });
        presetsElement.appendChild(button);
      });
    }

    function changeMeter(amount) {
      state.timeSig = Predel.clamp(state.timeSig + amount, 1, 12);
      if (lastActiveBeat) {
      lastActiveBeat.classList.remove("active");
      lastActiveBeat = null;
    }
    var accents = state.accents.slice(0, state.timeSig);
      while (accents.length < state.timeSig) {
        accents.push(accents.length === 0 ? 3 : 1);
      }
      state.accents = accents;
      updateMeter();
      buildBeatGrid();
      persist();
    }

    function bindStepButton(button) {
      var amount = Number(button.dataset.step);
      var holdTimer = null;
      var repeatTimer = null;
      var repeated = false;

      function step() { setTempo(state.bpm + amount); }
      function clearHold() {
        root.clearTimeout(holdTimer);
        root.clearInterval(repeatTimer);
        holdTimer = null;
        repeatTimer = null;
      }

      button.addEventListener("click", function() {
        if (repeated) {
          repeated = false;
          return;
        }
        step();
      });
      button.addEventListener("pointerdown", function() {
        repeated = false;
        clearHold();
        holdTimer = root.setTimeout(function() {
          repeated = true;
          step();
          repeatTimer = root.setInterval(step, 90);
        }, 430);
      });
      button.addEventListener("pointerup", clearHold);
      button.addEventListener("pointerleave", clearHold);
      button.addEventListener("pointercancel", clearHold);
      button.addEventListener("contextmenu", function(event) { event.preventDefault(); });
    }

    function commitTempoInput() {
      var value = parseInt(bpmInput.value, 10);
      setTempo(Number.isNaN(value) ? state.bpm : value);
      updateTempoReadout();
    }

    function applyTheme() {
      if (state.theme) document.documentElement.setAttribute("data-theme", state.theme);
      else document.documentElement.removeAttribute("data-theme");

      var dark = state.theme === "dark" ||
        (!state.theme && root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches);
      themeButton.textContent = dark ? "☾" : "☼";
      themeButton.setAttribute("aria-label", dark ? "Включить светлую тему" : "Включить тёмную тему");
      themeButton.setAttribute("title", dark ? "Светлая тема" : "Тёмная тема");
    }

    function tapTempo() {
      var now = root.performance.now();
      if (tapTimes.length && now - tapTimes[tapTimes.length - 1] > 2000) tapTimes = [];
      tapTimes.push(now);
      if (tapTimes.length > 6) tapTimes.shift();

      if (tapTimes.length >= 2) {
        var intervals = [];
        for (var index = 1; index < tapTimes.length; index++) {
          intervals.push(tapTimes[index] - tapTimes[index - 1]);
        }
        var average = intervals.reduce(function(total, value) { return total + value; }, 0) / intervals.length;
        setTempo(60000 / average);
      }
    }

    bpmInput.addEventListener("focus", function() { bpmInput.select(); });
    bpmInput.addEventListener("input", function() {
      bpmInput.value = bpmInput.value.replace(/[^0-9]/g, "").slice(0, 4);
    });
    bpmInput.addEventListener("blur", commitTempoInput);
    bpmInput.addEventListener("keydown", function(event) {
      if (event.key === "Enter") {
        event.preventDefault();
        commitTempoInput();
        bpmInput.blur();
      }
    });

    document.querySelectorAll(".step-btn").forEach(bindStepButton);
    playButton.addEventListener("click", function() { audio.toggle(); });
    sigMinus.addEventListener("click", function() { changeMeter(-1); });
    sigPlus.addEventListener("click", function() { changeMeter(1); });

    subdivisionSelect.addEventListener("change", function() {
      state.subdivision = Number(subdivisionSelect.value);
      updateSubdivision();
      persist();
    });
    soundSelect.addEventListener("change", function() {
      state.soundStyle = soundSelect.value;
      persist();
    });
    volumeInput.addEventListener("input", function() {
      state.volume = Number(volumeInput.value);
      updateVolume();
      persist();
    });
    tapButton.addEventListener("click", tapTempo);

    themeButton.addEventListener("click", function() {
      var currentlyDark = state.theme === "dark" ||
        (!state.theme && root.matchMedia && root.matchMedia("(prefers-color-scheme: dark)").matches);
      state.theme = currentlyDark ? "light" : "dark";
      applyTheme();
      persist();
    });

    var colorScheme = root.matchMedia ? root.matchMedia("(prefers-color-scheme: dark)") : null;
    if (colorScheme && colorScheme.addEventListener) {
      colorScheme.addEventListener("change", function() {
        if (!state.theme) applyTheme();
      });
    }

    updateTempoReadout();
    updateMeter();
    updateSubdivision();
    updateSound();
    updateVolume();
    buildBeatGrid();
    buildPresets();
    dial.setTempo(state.bpm, true);
    applyTheme();
    updatePlayButton();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})(window);
