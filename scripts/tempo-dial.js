(function(root) {
  "use strict";

  var Predel = root.Predel = root.Predel || {};

  function createTempoDial(options) {
    var svg = options.svg;
    var trackArc = options.trackArc;
    var progressArc = options.progressArc;
    var ticksGroup = options.ticksGroup;
    var needle = options.needle;
    var onChange = options.onChange;

    var BPM_MIN = 1;
    var BPM_MAX = 5000;
    var LOG_MAX = Math.log(BPM_MAX);
    var ANGLE_MIN = -135;
    var ANGLE_MAX = 135;
    var SWEEP = 270;
    var CX = 150;
    var CY = 150;
    var R_NEEDLE = 92;
    var R_TRACK = 100;
    var R_TICK_OUT = 118;
    var R_TICK_IN_MAJOR = 104;
    var R_TICK_IN_MINOR = 110;
    var R_LABEL = 132;
    var reduceMotion = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var displayedAngle = 0;
    var targetBpm = 120;
    var dragging = false;
    var animationFrame = null;

    function polar(cx, cy, radius, degrees) {
      var radians = degrees * Math.PI / 180;
      return {
        x: cx + radius * Math.sin(radians),
        y: cy - radius * Math.cos(radians)
      };
    }

    function bpmToDegrees(bpm) {
      var fraction = Math.log(Math.max(bpm, BPM_MIN)) / LOG_MAX;
      return ANGLE_MIN + fraction * SWEEP;
    }

    function describeArc(cx, cy, radius, startDegrees, endDegrees) {
      var start = polar(cx, cy, radius, startDegrees);
      var end = polar(cx, cy, radius, endDegrees);
      var largeArc = endDegrees - startDegrees > 180 ? 1 : 0;
      return "M " + start.x.toFixed(2) + " " + start.y.toFixed(2) +
        " A " + radius + " " + radius + " 0 " + largeArc + " 1 " +
        end.x.toFixed(2) + " " + end.y.toFixed(2);
    }

    function render(angle) {
      var point = polar(CX, CY, R_NEEDLE, angle);
      needle.setAttribute("x2", point.x.toFixed(2));
      needle.setAttribute("y2", point.y.toFixed(2));
      progressArc.setAttribute("d", describeArc(CX, CY, R_TRACK, ANGLE_MIN, angle));
    }

    function build() {
      trackArc.setAttribute("d", describeArc(CX, CY, R_TRACK, ANGLE_MIN, ANGLE_MAX));

      var majors = [30, 60, 90, 120, 180, 300, 600, 1200, 2500, 5000];
      var fragment = document.createDocumentFragment();

      for (var index = 0; index <= 54; index++) {
        var fraction = index / 54;
        var degrees = ANGLE_MIN + fraction * SWEEP;
        var isMajor = majors.some(function(value) {
          return Math.abs(bpmToDegrees(value) - degrees) < 2.5;
        });
        if (isMajor) continue;

        var outer = polar(CX, CY, R_TICK_OUT, degrees);
        var inner = polar(CX, CY, R_TICK_IN_MINOR, degrees);
        var line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", outer.x);
        line.setAttribute("y1", outer.y);
        line.setAttribute("x2", inner.x);
        line.setAttribute("y2", inner.y);
        line.setAttribute("class", "tick-minor");
        fragment.appendChild(line);
      }

      majors.forEach(function(value) {
        var degrees = bpmToDegrees(value);
        var outer = polar(CX, CY, R_TICK_OUT, degrees);
        var inner = polar(CX, CY, R_TICK_IN_MAJOR, degrees);
        var line = document.createElementNS("http://www.w3.org/2000/svg", "line");
        line.setAttribute("x1", outer.x);
        line.setAttribute("y1", outer.y);
        line.setAttribute("x2", inner.x);
        line.setAttribute("y2", inner.y);
        line.setAttribute("class", "tick-major");
        fragment.appendChild(line);

        var labelPoint = polar(CX, CY, R_LABEL, degrees);
        var label = document.createElementNS("http://www.w3.org/2000/svg", "text");
        label.setAttribute("x", labelPoint.x);
        label.setAttribute("y", labelPoint.y + 3);
        label.setAttribute("class", "tick-label");
        label.textContent = String(value);
        fragment.appendChild(label);
      });

      ticksGroup.appendChild(fragment);
    }

    function animate() {
      animationFrame = null;
      var targetAngle = bpmToDegrees(targetBpm);
      var difference = targetAngle - displayedAngle;
      displayedAngle += Math.abs(difference) < 0.05 ? difference : difference * 0.22;
      render(displayedAngle);

      if (!dragging && Math.abs(targetAngle - displayedAngle) >= 0.05) {
        animationFrame = root.requestAnimationFrame(animate);
      }
    }

    function setTempo(bpm, immediate) {
      targetBpm = Predel.clamp(Math.round(bpm), BPM_MIN, BPM_MAX);
      svg.setAttribute("aria-valuenow", targetBpm);
      svg.setAttribute("aria-valuetext", targetBpm + " BPM");

      if (immediate || reduceMotion || dragging) {
        if (animationFrame !== null) root.cancelAnimationFrame(animationFrame);
        animationFrame = null;
        displayedAngle = bpmToDegrees(targetBpm);
        render(displayedAngle);
        return;
      }

      if (animationFrame === null) {
        animationFrame = root.requestAnimationFrame(animate);
      }
    }

    function pointerAngle(event) {
      var rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return 0;
      var x = (event.clientX - rect.left) * (300 / rect.width);
      var y = (event.clientY - rect.top) * (270 / rect.height);
      return Math.atan2(x - CX, CY - y) * 180 / Math.PI;
    }

    function bpmFromAngle(degrees) {
      if (degrees > ANGLE_MAX) degrees = ANGLE_MAX;
      else if (degrees < ANGLE_MIN) degrees = ANGLE_MIN;
      var fraction = Predel.clamp((degrees - ANGLE_MIN) / SWEEP, 0, 1);
      return Math.exp(fraction * LOG_MAX);
    }

    function updateFromPointer(event) {
      onChange(bpmFromAngle(pointerAngle(event)));
    }

    svg.addEventListener("pointerdown", function(event) {
      dragging = true;
      try { svg.setPointerCapture(event.pointerId); } catch (error) {}
      updateFromPointer(event);
    });
    svg.addEventListener("pointermove", function(event) {
      if (dragging) updateFromPointer(event);
    });
    svg.addEventListener("pointerup", function() { dragging = false; });
    svg.addEventListener("pointercancel", function() { dragging = false; });

    svg.addEventListener("keydown", function(event) {
      var step = event.shiftKey ? 10 : 1;
      if (event.key === "ArrowUp" || event.key === "ArrowRight") {
        event.preventDefault();
        onChange(targetBpm + step);
      } else if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
        event.preventDefault();
        onChange(targetBpm - step);
      } else if (event.key === "PageUp") {
        event.preventDefault();
        onChange(targetBpm + 100);
      } else if (event.key === "PageDown") {
        event.preventDefault();
        onChange(targetBpm - 100);
      } else if (event.key === "Home") {
        event.preventDefault();
        onChange(BPM_MIN);
      } else if (event.key === "End") {
        event.preventDefault();
        onChange(BPM_MAX);
      }
    });

    build();
    setTempo(120, true);

    return { setTempo: setTempo };
  }

  Predel.createTempoDial = createTempoDial;
})(window);
