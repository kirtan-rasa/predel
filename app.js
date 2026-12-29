(function(){
  "use strict";

  var BPM_MIN = 1, BPM_MAX = 5000;
  var LOG_MAX = Math.log(BPM_MAX);
  var ANGLE_MIN = -135, ANGLE_MAX = 135, SWEEP = 270;
  var CX = 150, CY = 150, R_NEEDLE = 92, R_TRACK = 100, R_TICK_OUT = 118, R_TICK_IN_MAJOR = 104, R_TICK_IN_MINOR = 110, R_LABEL = 132;

  var STORAGE_KEY = "predel-metronome-v1";

  var state = {
    bpm: 120,
    timeSig: 4,
    subdivision: 1,
    volume: 0.7,
    soundStyle: "click",
    accents: [3,1,1,1],
    theme: null
  };

  function clamp(v,min,max){ return Math.min(max, Math.max(min,v)); }

  // ---------- persistence ----------
  function loadState(){
    try{
      var raw = localStorage.getItem(STORAGE_KEY);
      if(!raw) return;
      var saved = JSON.parse(raw);
      if(saved && typeof saved === "object"){
        if(typeof saved.bpm === "number") state.bpm = clamp(Math.round(saved.bpm), BPM_MIN, BPM_MAX);
        if(typeof saved.timeSig === "number") state.timeSig = clamp(Math.round(saved.timeSig),1,12);
        if([1,2,3,4].indexOf(saved.subdivision) !== -1) state.subdivision = saved.subdivision;
        if(typeof saved.volume === "number") state.volume = clamp(saved.volume,0,1);
        if(["click","beep","wood","cowbell"].indexOf(saved.soundStyle) !== -1) state.soundStyle = saved.soundStyle;
        if(Array.isArray(saved.accents)) state.accents = saved.accents;
        if(saved.theme === "light" || saved.theme === "dark") state.theme = saved.theme;
      }
    }catch(e){ /* ignore corrupt/missing storage */ }
  }
  function saveState(){
    try{
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }catch(e){ /* storage unavailable, ignore */ }
  }

  // ---------- DOM refs ----------
  var panel = document.getElementById("panel");
  var bpmInput = document.getElementById("bpmInput");
  var msPerBeatEl = document.getElementById("msPerBeat");
  var hzPerBeatEl = document.getElementById("hzPerBeat");
  var zoneFlag = document.getElementById("zoneFlag");
  var needle = document.getElementById("needle");
  var progressArc = document.getElementById("progressArc");
  var trackArc = document.getElementById("trackArc");
  var ticksGroup = document.getElementById("ticksGroup");
  var tachSvg = document.getElementById("tachSvg");
  var playBtn = document.getElementById("playBtn");
  var playIcon = document.getElementById("playIcon");
  var presetsEl = document.getElementById("presets");
  var beatGridEl = document.getElementById("beatGrid");
  var sigVal = document.getElementById("sigVal");
  var subdivisionSel = document.getElementById("subdivision");
  var soundStyleSel = document.getElementById("soundStyle");
  var volumeInput = document.getElementById("volume");
  var tapBtn = document.getElementById("tapBtn");
  var themeToggle = document.getElementById("themeToggle");
  var helpToggle = document.getElementById("helpToggle");
  var footerHelp = document.getElementById("footerHelp");
  var shortcutDialog = document.getElementById("shortcutDialog");
  var playStatus = document.getElementById("playStatus");
  var volumeValue = document.getElementById("volumeValue");
  var sigMinus = document.getElementById("sigMinus");
  var sigPlus = document.getElementById("sigPlus");
  var lcdEl = document.querySelector(".digital-display");

  // ---------- geometry helpers ----------
  function polar(cx,cy,r,deg){
    var rad = deg * Math.PI/180;
    return { x: cx + r*Math.sin(rad), y: cy - r*Math.cos(rad) };
  }
  function bpmToFrac(bpm){
    return Math.log(Math.max(bpm,1)) / LOG_MAX;
  }
  function bpmToDeg(bpm){
    return ANGLE_MIN + bpmToFrac(bpm)*SWEEP;
  }
  function describeArcPath(cx,cy,r,startDeg,endDeg){
    var p1 = polar(cx,cy,r,startDeg);
    var p2 = polar(cx,cy,r,endDeg);
    var large = (endDeg-startDeg) > 180 ? 1 : 0;
    return "M "+p1.x.toFixed(2)+" "+p1.y.toFixed(2)+" A "+r+" "+r+" 0 "+large+" 1 "+p2.x.toFixed(2)+" "+p2.y.toFixed(2);
  }

  // ---------- build dial ----------
  function buildDial(){
    trackArc.setAttribute("d", describeArcPath(CX,CY,R_TRACK,ANGLE_MIN,ANGLE_MAX));

    var majors = [30,60,90,120,180,300,600,1200,2500,5000];
    var frag = document.createDocumentFragment();

    for(var i=0;i<=54;i++){
      var frac = i/54;
      var deg = ANGLE_MIN + frac*SWEEP;
      var isMajorNear = majors.some(function(m){ return Math.abs(bpmToDeg(m)-deg) < 2.5; });
      if(isMajorNear) continue;
      var p1 = polar(CX,CY,R_TICK_OUT,deg);
      var p2 = polar(CX,CY,R_TICK_IN_MINOR,deg);
      var l = document.createElementNS("http://www.w3.org/2000/svg","line");
      l.setAttribute("x1",p1.x); l.setAttribute("y1",p1.y);
      l.setAttribute("x2",p2.x); l.setAttribute("y2",p2.y);
      l.setAttribute("class","tick-minor");
      frag.appendChild(l);
    }

    majors.forEach(function(bpm){
      var deg = bpmToDeg(bpm);
      var p1 = polar(CX,CY,R_TICK_OUT,deg);
      var p2 = polar(CX,CY,R_TICK_IN_MAJOR,deg);
      var l = document.createElementNS("http://www.w3.org/2000/svg","line");
      l.setAttribute("x1",p1.x); l.setAttribute("y1",p1.y);
      l.setAttribute("x2",p2.x); l.setAttribute("y2",p2.y);
      l.setAttribute("class","tick-major");
      frag.appendChild(l);

      var lp = polar(CX,CY,R_LABEL,deg);
      var t = document.createElementNS("http://www.w3.org/2000/svg","text");
      t.setAttribute("x",lp.x); t.setAttribute("y",lp.y+3);
      t.setAttribute("class","tick-label");
      t.textContent = bpm;
      frag.appendChild(t);
    });

    ticksGroup.appendChild(frag);
  }

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var displayedDeg = 0;
  var dragging = false;
  var needleFrameId = null;

  function renderNeedle(deg){
    var p = polar(CX,CY,R_NEEDLE,deg);
    needle.setAttribute("x2", p.x.toFixed(2));
    needle.setAttribute("y2", p.y.toFixed(2));
    progressArc.setAttribute("d", describeArcPath(CX,CY,R_TRACK,ANGLE_MIN,deg));
  }
  function needleLoop(){
    needleFrameId = null;
    var target = bpmToDeg(state.bpm);
    if(dragging || reduceMotion){
      displayedDeg = target;
    } else {
      var diff = target - displayedDeg;
      displayedDeg += Math.abs(diff) < 0.05 ? diff : diff*0.22;
    }
    renderNeedle(displayedDeg);
    if(!dragging && !reduceMotion && Math.abs(target-displayedDeg) >= 0.05){
      needleFrameId = requestAnimationFrame(needleLoop);
    }
  }

  function requestNeedleUpdate(){
    if(reduceMotion){
      displayedDeg = bpmToDeg(state.bpm);
      renderNeedle(displayedDeg);
      return;
    }
    if(needleFrameId === null){
      needleFrameId = requestAnimationFrame(needleLoop);
    }
  }

  function updateDial(){
    tachSvg.setAttribute("aria-valuenow", state.bpm);
    tachSvg.setAttribute("aria-valuetext", state.bpm + " BPM");
  }

  // ---------- readout ----------
  function updateReadout(){
    bpmInput.value = String(state.bpm).padStart(4,"0");

    var ms = 60000/state.bpm;
    msPerBeatEl.textContent = (ms >= 1000 ? Math.round(ms) : ms.toFixed(1)) + " ms";
    hzPerBeatEl.textContent = (state.bpm/60).toFixed(2) + " Hz";

    var extreme = state.bpm >= 1000;
    panel.classList.toggle("extreme", extreme);
    zoneFlag.classList.toggle("show", extreme);
    presetsEl.querySelectorAll("button").forEach(function(button){
      var selected = Number(button.dataset.value) === state.bpm;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  function setBpm(v){
    v = clamp(Math.round(v), BPM_MIN, BPM_MAX);
    if(v === state.bpm) return;
    state.bpm = v;
    updateReadout();
    updateDial();
    requestNeedleUpdate();
    saveState();
  }

  // ---------- beat pattern ----------
  var LEVEL_NAMES = ["без звука","обычная","средняя","сильная"];
  var selectedBeatIndex = 0;

  function updateBeatSelection(){
    beatGridEl.querySelectorAll(".beat-dot").forEach(function(dot, index){
      var selected = index === selectedBeatIndex;
      dot.classList.toggle("selected", selected);
      dot.setAttribute("aria-pressed", String(selected));
    });
  }

  function selectBeat(index){
    selectedBeatIndex = (index + state.timeSig) % state.timeSig;
    updateBeatSelection();
  }

  function buildBeatGrid(){
    if(lastActiveDot) lastActiveDot.classList.remove("active");
    lastActiveDot = null;
    beatGridEl.innerHTML = "";
    for(var i=0;i<state.timeSig;i++){
      var dot = document.createElement("button");
      dot.type = "button";
      dot.className = "beat-dot";
      dot.dataset.index = i;
      dot.dataset.label = String(i+1);
      var level = state.accents[i] !== undefined ? state.accents[i] : 1;
      dot.dataset.level = level;
      dot.setAttribute("aria-label","Доля "+(i+1)+": "+LEVEL_NAMES[level]);
      dot.setAttribute("aria-pressed", String(i === selectedBeatIndex));
      beatGridEl.appendChild(dot);
    }
    updateBeatSelection();
  }

  function setAccent(i, level){
    if(i < 0 || i >= state.timeSig) return;
    var next = clamp(Math.round(level), 0, 3);
    state.accents[i] = next;
    var dot = beatGridEl.querySelector('[data-index="'+i+'"]');
    if(dot){
      dot.dataset.level = next;
      dot.setAttribute("aria-label","Доля "+(i+1)+": "+LEVEL_NAMES[next]);
    }
    selectBeat(i);
    saveState();
  }

  function cycleAccent(i){
    var cur = state.accents[i] !== undefined ? state.accents[i] : 1;
    setAccent(i, (cur+1) % 4);
  }

  function ensureAccentsLength(){
    var arr = Array.isArray(state.accents) ? state.accents.slice(0, state.timeSig) : [];
    arr = arr.map(function(level){
      var value = Number(level);
      return Number.isFinite(value) ? clamp(Math.round(value), 0, 3) : 1;
    });
    while(arr.length < state.timeSig){
      arr.push(arr.length === 0 ? 3 : 1);
    }
    state.accents = arr;
    selectedBeatIndex = clamp(selectedBeatIndex, 0, state.timeSig-1);
  }

  // ---------- presets ----------
  var PRESET_VALUES = [40,60,90,120,140,180,240,300,500,1000,2000,5000];
  function buildPresets(){
    presetsEl.innerHTML = "";
    PRESET_VALUES.forEach(function(v){
      var b = document.createElement("button");
      b.type = "button";
      b.dataset.value = String(v);
      b.textContent = v;
      b.setAttribute("aria-label", "Установить темп "+v+" BPM");
      b.setAttribute("aria-pressed", "false");
      if(v >= 1000) b.classList.add("hot");
      b.addEventListener("click", function(){ setBpm(v); });
      presetsEl.appendChild(b);
    });
  }

  // ---------- audio engine ----------
  var audioCtx = null, masterGain = null;
  var isPlaying = false;
  var lookahead = 25.0;
  var scheduleAheadTime = 0.1;
  var nextNoteTime = 0.0;
  var currentSub = 0;
  var timerID = null;
  var noteQueue = [];
  var rafID = null;

  function ensureAudio(){
    if(!audioCtx){
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if(!Ctor) return false;
      audioCtx = new Ctor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = state.volume;
      masterGain.connect(audioCtx.destination);
    }
    if(audioCtx.state === "suspended") audioCtx.resume();
    return true;
  }

  var FREQ_MAP = {
    click:   { tick:850, normal:1200, medium:1450, strong:1750 },
    beep:    { tick:880, normal:1320, medium:1560, strong:1850 },
    wood:    { tick:700, normal:1000, medium:1220, strong:1500 },
    cowbell: { tick:520, normal:700,  medium:800,  strong:950  }
  };
  var WAVE_MAP = { click:"sine", beep:"square", wood:"triangle", cowbell:"square" };
  var PEAK_MAP = { tick:0.45, normal:0.72, medium:0.88, strong:1.0 };

  function playClick(time, kind, duration){
    var osc = audioCtx.createOscillator();
    var env = audioCtx.createGain();
    var style = state.soundStyle;
    var wave = WAVE_MAP[style] || "sine";
    var freqSet = FREQ_MAP[style] || FREQ_MAP.click;
    var freq = freqSet[kind] || freqSet.normal;
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, time);
    var decay = Math.max(0.001, Math.min(duration*0.85, style==="cowbell" ? 0.09 : (kind==="strong" ? 0.045 : 0.035)));
    if(style === "wood"){
      osc.frequency.exponentialRampToValueAtTime(Math.max(freq*0.55,40), time+Math.min(decay,0.03));
    }
    var peak = PEAK_MAP[kind] || PEAK_MAP.normal;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.exponentialRampToValueAtTime(Math.max(peak,0.0002), time+0.001);
    env.gain.exponentialRampToValueAtTime(0.0001, time+decay);
    osc.connect(env);
    env.connect(masterGain);
    osc.start(time);
    osc.stop(time+decay+0.01);
    osc.onended = function(){ try{ osc.disconnect(); env.disconnect(); }catch(e){} };
  }

  var ACCENT_KIND = ["", "normal", "medium", "strong"]; // index 0 (mute) is never used as a kind

  function scheduleNote(subIndex, time){
    noteQueue.push({ subIndex: subIndex, time: time });
    var sub = state.subdivision;
    var beatIndex = Math.floor(subIndex/sub) % state.timeSig;
    var isBeatStart = (subIndex % sub) === 0;
    var secondsPerSub = (60.0/state.bpm)/sub;
    if(!isBeatStart){
      playClick(time, "tick", secondsPerSub);
      return;
    }
    var level = state.accents[beatIndex] !== undefined ? state.accents[beatIndex] : 1;
    if(level === 0) return; // mute: this beat stays silent
    playClick(time, ACCENT_KIND[level] || "normal", secondsPerSub);
  }

  function nextNote(){
    var secondsPerSub = (60.0/state.bpm)/state.subdivision;
    nextNoteTime += secondsPerSub;
    currentSub = (currentSub+1) % (state.timeSig*state.subdivision);
  }

  function scheduler(){
    // If the tab was suspended / throttled, don't replay every missed beat.
    if(nextNoteTime < audioCtx.currentTime - 0.05){
      nextNoteTime = audioCtx.currentTime + 0.02;
      noteQueue.length = 0;
    }
    var guard = 0;
    while(nextNoteTime < audioCtx.currentTime + scheduleAheadTime && guard++ < 600){
      scheduleNote(currentSub, nextNoteTime);
      nextNote();
    }
    timerID = setTimeout(scheduler, lookahead);
  }

  var lastActiveDot = null;
  var lastPulseTime = 0;
  function draw(){
    if(!isPlaying) return;
    var info = null;
    while(noteQueue.length && noteQueue[0].time < audioCtx.currentTime){
      info = noteQueue.shift();
    }
    if(info){
      var sub = state.subdivision;
      if((info.subIndex % sub) === 0){
        flashBeat(Math.floor(info.subIndex/sub) % state.timeSig);
      }
    }
    rafID = requestAnimationFrame(draw);
  }

  function flashBeat(beatIndex){
    if(lastActiveDot) lastActiveDot.classList.remove("active");
    var dot = beatGridEl.querySelector('[data-index="'+beatIndex+'"]');
    if(dot){
      dot.classList.add("active");
      lastActiveDot = dot;
    }
    var now = performance.now();
    if(now - lastPulseTime > 30){
      lastPulseTime = now;
      lcdEl.classList.remove("pulse");
      void lcdEl.offsetWidth;
      lcdEl.classList.add("pulse");
    }
  }

  function start(){
    if(!ensureAudio()){
      playStatus.textContent = "NO AUDIO";
      return;
    }
    ensureAccentsLength();
    currentSub = 0;
    noteQueue = [];
    nextNoteTime = audioCtx.currentTime + 0.05;
    isPlaying = true;
    scheduler();
    rafID = requestAnimationFrame(draw);
    playIcon.innerHTML = '<rect x="6" y="5" width="4.5" height="14" rx="1"></rect><rect x="13.5" y="5" width="4.5" height="14" rx="1"></rect>';
    playBtn.setAttribute("aria-label","Стоп");
    playBtn.setAttribute("aria-pressed","true");
    playBtn.classList.add("is-playing");
    playStatus.textContent = "PLAYING";
  }
  function stop(){
    isPlaying = false;
    clearTimeout(timerID);
    timerID = null;
    if(rafID) cancelAnimationFrame(rafID);
    rafID = null;
    noteQueue = [];
    if(lastActiveDot){ lastActiveDot.classList.remove("active"); lastActiveDot = null; }
    playIcon.innerHTML = '<path d="M8 5v14l11-7z"/>';
    playBtn.setAttribute("aria-label","Старт");
    playBtn.setAttribute("aria-pressed","false");
    playBtn.classList.remove("is-playing");
    playStatus.textContent = "READY";
  }
  function toggle(){ isPlaying ? stop() : start(); }

  // ---------- wiring ----------
  function initTimeSig(){
    sigVal.textContent = state.timeSig + "/4";
    sigMinus.disabled = state.timeSig <= 1;
    sigPlus.disabled = state.timeSig >= 12;
    sigMinus.setAttribute("aria-label", "Уменьшить размер такта, сейчас "+state.timeSig+"/4");
    sigPlus.setAttribute("aria-label", "Увеличить размер такта, сейчас "+state.timeSig+"/4");
  }
  document.getElementById("sigMinus").addEventListener("click", function(){
    state.timeSig = clamp(state.timeSig-1,1,12);
    ensureAccentsLength();
    initTimeSig();
    buildBeatGrid();
    saveState();
  });
  document.getElementById("sigPlus").addEventListener("click", function(){
    state.timeSig = clamp(state.timeSig+1,1,12);
    ensureAccentsLength();
    initTimeSig();
    buildBeatGrid();
    saveState();
  });

  beatGridEl.addEventListener("click", function(e){
    var dot = e.target.closest(".beat-dot");
    if(dot){
      var index = parseInt(dot.dataset.index,10);
      selectBeat(index);
      cycleAccent(index);
    }
  });

  subdivisionSel.addEventListener("change", function(){
    state.subdivision = parseInt(subdivisionSel.value,10);
    saveState();
  });
  soundStyleSel.addEventListener("change", function(){
    state.soundStyle = soundStyleSel.value;
    saveState();
  });
  volumeInput.addEventListener("input", function(){
    state.volume = parseFloat(volumeInput.value);
    if(masterGain) masterGain.gain.value = state.volume;
    volumeValue.textContent = Math.round(state.volume*100) + "%";
    saveState();
  });

  // +/- buttons with press-and-hold (no double step on release)
  document.querySelectorAll(".step-btn").forEach(function(btn){
    var step = parseInt(btn.dataset.step,10);
    var holdTimer = null, holdInterval = null, held = false;
    function doStep(){ setBpm(state.bpm+step); }
    btn.addEventListener("click", function(){
      if(held){ held = false; return; }
      doStep();
    });
    btn.addEventListener("pointerdown", function(){
      held = false;
      clearTimeout(holdTimer);
      holdTimer = setTimeout(function(){
        held = true;
        doStep();
        holdInterval = setInterval(doStep, 90);
      }, 500);
    });
    function clearHold(){
      clearTimeout(holdTimer);
      clearInterval(holdInterval);
      holdTimer = null; holdInterval = null;
    }
    btn.addEventListener("pointerup", clearHold);
    btn.addEventListener("pointerleave", clearHold);
    btn.addEventListener("pointercancel", clearHold);
  });

  playBtn.addEventListener("click", toggle);

  bpmInput.addEventListener("focus", function(){ bpmInput.select(); });
  bpmInput.addEventListener("input", function(){
    bpmInput.value = bpmInput.value.replace(/[^0-9]/g,"").slice(0,4);
  });
  function commitBpmInput(){
    var v = parseInt(bpmInput.value,10);
    if(isNaN(v)) v = state.bpm;
    setBpm(v);
    updateReadout();
  }
  bpmInput.addEventListener("blur", commitBpmInput);
  bpmInput.addEventListener("keydown", function(e){
    if(e.key === "Enter"){ e.preventDefault(); commitBpmInput(); bpmInput.blur(); }
  });

  // ---------- dial drag ----------
  function angleFromPointer(clientX, clientY){
    var rect = tachSvg.getBoundingClientRect();
    var scaleX = 300/rect.width;
    var scaleY = 270/rect.height;
    var x = (clientX-rect.left)*scaleX;
    var y = (clientY-rect.top)*scaleY;
    var dx = x-CX, dy = y-CY;
    return Math.atan2(dx,-dy)*180/Math.PI;
  }
  function bpmFromAngle(deg){
    // deg is clockwise-from-top in range -180..180; the bottom ~90deg gap
    // (deg > ANGLE_MAX or deg < ANGLE_MIN) snaps to the nearest dial edge.
    if(deg > ANGLE_MAX) deg = ANGLE_MAX;
    else if(deg < ANGLE_MIN) deg = ANGLE_MIN;
    var frac = clamp((deg-ANGLE_MIN)/SWEEP,0,1);
    return Math.exp(frac*LOG_MAX);
  }
  function handleDialPointer(e){
    setBpm(bpmFromAngle(angleFromPointer(e.clientX, e.clientY)));
  }
  tachSvg.addEventListener("pointerdown", function(e){
    dragging = true;
    try{ tachSvg.setPointerCapture(e.pointerId); }catch(err){}
    handleDialPointer(e);
  });
  tachSvg.addEventListener("pointermove", function(e){ if(dragging) handleDialPointer(e); });
  tachSvg.addEventListener("pointerup", function(){ dragging = false; });
  tachSvg.addEventListener("pointercancel", function(){ dragging = false; });
  tachSvg.addEventListener("keydown", function(e){
    if(e.key === "ArrowUp" || e.key === "ArrowRight"){ e.preventDefault(); setBpm(state.bpm + (e.shiftKey?10:1)); }
    if(e.key === "ArrowDown" || e.key === "ArrowLeft"){ e.preventDefault(); setBpm(state.bpm - (e.shiftKey?10:1)); }
  });

  // ---------- tap tempo ----------
  var tapTimes = [];
  tapBtn.addEventListener("click", function(){
    var now = performance.now();
    if(tapTimes.length && (now - tapTimes[tapTimes.length-1] > 2000)) tapTimes = [];
    tapTimes.push(now);
    if(tapTimes.length > 6) tapTimes.shift();
    if(tapTimes.length >= 2){
      var intervals = [];
      for(var i=1;i<tapTimes.length;i++) intervals.push(tapTimes[i]-tapTimes[i-1]);
      var avg = intervals.reduce(function(a,b){return a+b;},0)/intervals.length;
      setBpm(60000/avg);
    }
  });

  // ---------- theme ----------
  function systemPrefersDark(){
    return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  }
  function applyThemeIcon(){
    var effectiveDark = state.theme === "dark" || (!state.theme && systemPrefersDark());
    themeToggle.textContent = effectiveDark ? "☾" : "☼";
    themeToggle.setAttribute("aria-label", effectiveDark ? "Включить светлую тему" : "Включить тёмную тему");
    themeToggle.setAttribute("title", effectiveDark ? "Светлая тема" : "Тёмная тема");
  }
  themeToggle.addEventListener("click", function(){
    if(state.theme === "dark") state.theme = "light";
    else if(state.theme === "light") state.theme = "dark";
    else state.theme = systemPrefersDark() ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", state.theme);
    applyThemeIcon();
    saveState();
  });

  // ---------- keyboard shortcuts ----------
  function isEditableTarget(target){
    return !!(target && target.closest &&
      target.closest("input,textarea,select,[contenteditable='true'],[role='textbox']"));
  }

  function stepTempoPreset(direction){
    var closestIndex = 0;
    var closestDistance = Infinity;
    PRESET_VALUES.forEach(function(value, index){
      var distance = Math.abs(value - state.bpm);
      if(distance < closestDistance){
        closestDistance = distance;
        closestIndex = index;
      }
    });
    var nextIndex = clamp(closestIndex + direction, 0, PRESET_VALUES.length-1);
    setBpm(PRESET_VALUES[nextIndex]);
  }

  function openShortcutHelp(){
    if(typeof shortcutDialog.showModal === "function"){
      shortcutDialog.showModal();
    } else {
      shortcutDialog.setAttribute("open", "");
    }
  }

  helpToggle.addEventListener("click", openShortcutHelp);
  footerHelp.addEventListener("click", openShortcutHelp);
  shortcutDialog.querySelector("[data-close-dialog]").addEventListener("click", function(){
    shortcutDialog.close();
  });

  document.addEventListener("keydown", function(e){
    if(e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if(shortcutDialog.open) return;
    if(isEditableTarget(e.target)) return;

    var key = e.key;
    var focusedButton = e.target && e.target.closest && e.target.closest("button");
    if(focusedButton && (key === " " || key === "Enter")) return;

    if(key === " " || e.code === "Space"){
      e.preventDefault();
      toggle();
      return;
    }

    switch(key){
      case "j": setBpm(state.bpm - 1); break;
      case "k": setBpm(state.bpm + 1); break;
      case "J": setBpm(state.bpm - 10); break;
      case "K": setBpm(state.bpm + 10); break;
      case "[": stepTempoPreset(-1); break;
      case "]": stepTempoPreset(1); break;
      case "h": selectBeat(selectedBeatIndex - 1); break;
      case "l": selectBeat(selectedBeatIndex + 1); break;
      case "0": setAccent(selectedBeatIndex, 0); break;
      case "1": setAccent(selectedBeatIndex, 1); break;
      case "2": setAccent(selectedBeatIndex, 2); break;
      case "3": setAccent(selectedBeatIndex, 3); break;
      case "t": case "T": tapBtn.click(); break;
      case "r": case "R": setBpm(120); break;
      case "?": openShortcutHelp(); break;
      default: return;
    }
    e.preventDefault();
  });

  // ---------- init ----------
  function init(){
    loadState();
    if(state.theme) document.documentElement.setAttribute("data-theme", state.theme);
    applyThemeIcon();
    ensureAccentsLength();
    subdivisionSel.value = String(state.subdivision);
    soundStyleSel.value = state.soundStyle;
    volumeInput.value = String(state.volume);
    volumeValue.textContent = Math.round(state.volume*100) + "%";
    buildDial();
    buildPresets();
    initTimeSig();
    buildBeatGrid();
    updateReadout();
    updateDial();
    displayedDeg = bpmToDeg(state.bpm);
    renderNeedle(displayedDeg);
  }
  init();

})();