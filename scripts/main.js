(function(root) {
  "use strict";

  var Predel = root.Predel = root.Predel || {};

  function init() {
    var state = Predel.createState();
    var get = function(id) { return document.getElementById(id); };

    var bpmInput = get("bpmInput");
    var msPerBeat = get("msPerBeat");
    var hzPerBeat = get("hzPerBeat");
    var playButton = get("playBtn");
    var playIcon = get("playIcon");
    var beatGrid = get("beatGrid");
    var sigValue = get("sigVal");
    var sigMinus = get("sigMinus");
    var sigPlus = get("sigPlus");
    var subdivisionSelect = get("subdivision");
    var soundSelect = get("soundStyle");
    var volumeInput = get("volume");
    var volumeValue = get("volumeValue");
    var muteReminderInput = get("muteReminder");
    var soundWarning = get("soundWarning");
    var soundFeedback = get("soundFeedback");
    var testSoundButton = get("testSound");
    var tapButton = get("tapBtn");
    var lcd = document.querySelector(".tempo-screen");

    var lastActiveBeat = null;
    var tapTimes = [];
    var saveTimer = null;

    var audio = Predel.createAudioEngine({
      getState: function() { return state; },
      onBeat: flashBeat,
      onStart: updatePlayButton,
      onStop: updatePlayButton
    });

    function persist() {
      root.clearTimeout(saveTimer);
      saveTimer = root.setTimeout(function() {
        Predel.saveState(state);
      }, 120);
    }

    function formatNumber(value, digits) {
      if (!Number.isFinite(value)) return "—";
      if (Math.abs(value) >= 1e9) return value.toExponential(2);
      return value.toFixed(digits);
    }

    function updateTempoReadout() {
      if (document.activeElement !== bpmInput) bpmInput.value = String(state.bpm);
      var milliseconds = 60000 / state.bpm;
      var frequency = state.bpm / 60;
      msPerBeat.textContent = formatNumber(milliseconds, milliseconds < 1 ? 4 : 2) + " ms";
      hzPerBeat.textContent = formatNumber(frequency, 2) + " Hz";
    }

    function setTempo(value) {
      var next = Predel.normalizeBpm(value, state.bpm);
      if (next === state.bpm) {
        updateTempoReadout();
        return;
      }
      state.bpm = next;
      updateTempoReadout();
      persist();
    }

    function updateMeter() {
      sigValue.textContent = state.timeSig + "/4";
      sigMinus.disabled = state.timeSig <= 1;
      sigPlus.disabled = state.timeSig >= 12;
      sigMinus.setAttribute("aria-label", "Уменьшить число долей, сейчас " + state.timeSig);
      sigPlus.setAttribute("aria-label", "Увеличить число долей, сейчас " + state.timeSig);
    }

    function updateVolume() {
      volumeInput.value = String(state.volume);
      volumeValue.textContent = Math.round(state.volume * 100) + "%";
      audio.setVolume(state.volume);
      updateMuteReminder();
    }

    function updateMuteReminder() {
      var reason = audio.getMuteReason(state);
      var message = "";

      if (state.muteReminder && reason === "volume") {
        message = "Громкость метронома почти на нуле. Увеличьте её, чтобы услышать щелчки.";
      } else if (state.muteReminder && reason === "accents") {
        message = "Все доли заглушены. Включите хотя бы одну долю или выберите дробление с дополнительными щелчками.";
      }

      soundWarning.textContent = message;
      soundWarning.hidden = !message;
    }

    function updateSoundFeedback(message) {
      soundFeedback.textContent = message || "";
      soundFeedback.hidden = !message;
    }

    function buildBeatGrid() {
      if (lastActiveBeat) {
        lastActiveBeat.classList.remove("active");
        lastActiveBeat = null;
      }

      beatGrid.innerHTML = "";
      beatGrid.style.gridTemplateColumns = "repeat(" + state.timeSig + ", minmax(0, 1fr))";

      for (var index = 0; index < state.timeSig; index++) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "beat-dot";
        button.dataset.index = String(index);
        button.dataset.level = String(state.accents[index] === undefined ? 1 : state.accents[index]);
        button.textContent = String(index + 1);
        button.setAttribute("aria-label", "Доля " + (index + 1) + ": " + accentName(Number(button.dataset.level)));
        button.addEventListener("click", function() {
          var beatIndex = Number(this.dataset.index);
          state.accents[beatIndex] = (state.accents[beatIndex] + 1) % 4;
          this.dataset.level = String(state.accents[beatIndex]);
          this.setAttribute("aria-label", "Доля " + (beatIndex + 1) + ": " + accentName(state.accents[beatIndex]));
          updateMuteReminder();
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

    function changeMeter(amount) {
      state.timeSig = Predel.clamp(state.timeSig + amount, 1, 12);
      state.accents = state.accents.slice(0, state.timeSig);
      while (state.accents.length < state.timeSig) {
        state.accents.push(state.accents.length === 0 ? 3 : 1);
      }
      updateMeter();
      buildBeatGrid();
      updateMuteReminder();
      persist();
    }

    function commitTempoInput() {
      var value = bpmInput.valueAsNumber;
      if (!Number.isFinite(value) || value < 1) {
        updateTempoReadout();
        return;
      }
      setTempo(value);
      bpmInput.value = String(state.bpm);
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

    function testSound() {
      updateSoundFeedback("");
      if (!audio.testSound()) {
        updateSoundFeedback("Тестовый сигнал не отправлен. Проверьте громкость метронома и поддержку аудио браузером.");
        return;
      }
      updateSoundFeedback("Тестовый сигнал отправлен. Если его не слышно, проверьте системную громкость и устройство вывода.");
    }

    bpmInput.addEventListener("focus", function() { bpmInput.select(); });
    bpmInput.addEventListener("change", commitTempoInput);
    bpmInput.addEventListener("blur", commitTempoInput);
    bpmInput.addEventListener("keydown", function(event) {
      if (event.key === "Enter") {
        event.preventDefault();
        commitTempoInput();
        bpmInput.blur();
      }
    });

    playButton.addEventListener("click", function() {
      updateSoundFeedback("");
      if (!audio.isPlaying() && !audio.start()) {
        updateSoundFeedback("Браузер не смог запустить аудио. Проверьте разрешение на воспроизведение звука.");
      } else if (audio.isPlaying()) {
        audio.stop();
      }
    });

    sigMinus.addEventListener("click", function() { changeMeter(-1); });
    sigPlus.addEventListener("click", function() { changeMeter(1); });

    subdivisionSelect.addEventListener("change", function() {
      state.subdivision = subdivisionSelect.value;
      updateMuteReminder();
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
    muteReminderInput.addEventListener("change", function() {
      state.muteReminder = muteReminderInput.checked;
      updateMuteReminder();
      persist();
    });
    testSoundButton.addEventListener("click", testSound);
    tapButton.addEventListener("click", tapTempo);

    function init() {
      bpmInput.value = String(state.bpm);
      sigValue.textContent = state.timeSig + "/4";
      subdivisionSelect.value = state.subdivision;
      soundSelect.value = state.soundStyle;
      muteReminderInput.checked = state.muteReminder;

      updateTempoReadout();
      updateMeter();
      updateVolume();
      buildBeatGrid();
      updateMuteReminder();
      updatePlayButton();
    }

    init();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})(window);
