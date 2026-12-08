(() => {
  "use strict";

  const root = document.documentElement;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motion = { userPaused: false, offscreen: false };

  const yearEl = document.querySelector("[data-year]");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  const FLAP_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const flapTimers = new WeakMap();

  const flap = (el, text) => {
    if (!el) return;
    clearInterval(flapTimers.get(el));
    if (reducedMotion.matches || motion.userPaused) {
      el.textContent = text;
      return;
    }
    let frame = 0;
    const settleFrames = 6;
    const total = settleFrames + text.length;
    const timer = setInterval(() => {
      frame += 1;
      let out = "";
      for (let i = 0; i < text.length; i += 1) {
        const ch = text[i];
        out += ch === " " || ch === "·" || frame >= settleFrames + i
          ? ch
          : FLAP_GLYPHS[Math.floor(Math.random() * FLAP_GLYPHS.length)];
      }
      el.textContent = out;
      if (frame >= total) {
        clearInterval(timer);
        el.textContent = text;
      }
    }, 45);
    flapTimers.set(el, timer);
  };

  const flapEl = document.querySelector("[data-flap]");
  if (flapEl) flap(flapEl, flapEl.textContent.trim());

  const clockWrap = document.querySelector("[data-clock-wrap]");
  const clockEl = document.querySelector("[data-clock]");
  const zoneEl = document.querySelector("[data-clock-zone]");
  if (clockWrap && clockEl) {
    try {
      const timeFmt = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Amman",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      });
      const zoneFmt = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Amman",
        timeZoneName: "shortOffset",
      });
      const tick = () => {
        const now = new Date();
        clockEl.textContent = timeFmt.format(now);
        clockEl.dateTime = now.toISOString();
        if (zoneEl) {
          const part = zoneFmt.formatToParts(now).find((p) => p.type === "timeZoneName");
          zoneEl.textContent = part ? part.value : "";
        }
      };
      tick();
      clockWrap.removeAttribute("data-pending");
      const schedule = () => {
        setTimeout(() => {
          tick();
          schedule();
        }, 60000 - (Date.now() % 60000) + 50);
      };
      schedule();
    } catch {
      clockWrap.hidden = true;
    }
  }

  const route = document.querySelector("[data-route]");
  const vehicle = route ? route.querySelector(".vehicle") : null;
  const vehicleArt = new Map(Array.from(document.querySelectorAll("template[data-vehicle]"), (t) => [t.dataset.vehicle, t]));
  const steps = Array.from(document.querySelectorAll("[data-step]"));
  const names = steps.map((li) => li.querySelector(".step-name"));
  const notes = steps.map((li) => li.querySelector(".step-note"));
  const lastStep = steps.length - 1;
  const directionEl = document.querySelector("[data-direction]");
  const originEl = route ? route.querySelector("[data-origin]") : null;
  const destinationEl = route ? route.querySelector("[data-destination]") : null;
  const board = document.querySelector("[data-board]");
  const toggle = document.querySelector("[data-motion-toggle]");
  const toggleLabel = toggle ? toggle.querySelector("[data-motion-label]") : null;

  const MODE_NAMES = { sea: "Sea", air: "Air", land: "Land" };

  const FLOWS = {
    "sea-Import": {
      steps: [["Packed", "at origin"], ["Departed", "by sea"], ["Cleared", "Aqaba customs"], ["Last leg", "by road"], ["Delivered", "at destination"]],
    },
    "sea-Export": {
      steps: [["Packed", "export packing"], ["To port", "by road"], ["Cleared", "Aqaba customs"], ["Departed", "by sea"], ["Delivered", "at destination"]],
    },
    "air-Import": {
      steps: [["Packed", "at origin"], ["Departed", "by air"], ["Cleared", "airport customs"], ["Last leg", "by road"], ["Delivered", "at destination"]],
    },
    "air-Export": {
      steps: [["Packed", "export packing"], ["To airport", "by road"], ["Cleared", "airport customs"], ["Departed", "by air"], ["Delivered", "at destination"]],
    },
    "land-Import": {
      steps: [["Packed", "at origin"], ["Departed", "FTL or LTL"], ["Cleared", "border customs"], ["Last leg", "across Jordan"], ["Delivered", "at destination"]],
    },
    "land-Export": {
      steps: [["Packed", "export packing"], ["Departed", "FTL or LTL"], ["Cleared", "border customs"], ["Last leg", "onward by road"], ["Delivered", "at destination"]],
    },
  };

  const LANES = [
    { mode: "sea", dir: "Import", from: "Overseas", to: "Jordan" },
    { mode: "sea", dir: "Export", from: "Jordan", to: "Overseas" },
    { mode: "land", dir: "Export", from: "Jordan", to: "Iraq" },
    { mode: "sea", dir: "Import", from: "Overseas", to: "Jordan" },
    { mode: "air", dir: "Import", from: "Abroad", to: "Jordan" },
    { mode: "sea", dir: "Export", from: "Jordan", to: "Overseas" },
    { mode: "land", dir: "Import", from: "Gulf", to: "Jordan" },
    { mode: "sea", dir: "Import", from: "Overseas", to: "Jordan" },
    { mode: "air", dir: "Export", from: "Jordan", to: "Abroad" },
  ];

  let flow = FLOWS["sea-Import"];

  const setVehicle = (mode) => {
    const art = vehicleArt.get(mode);
    if (vehicle && art && vehicle.dataset.mode !== mode) {
      vehicle.replaceChildren(art.content.cloneNode(true));
      vehicle.dataset.mode = mode;
    }
  };

  const stageAt = (p) => (p < 0.08 ? 0 : p < 0.4 ? 1 : p < 0.58 ? 2 : p < 0.9 ? 3 : 4);

  const renderStage = (stage, clearing) => {
    steps.forEach((li, i) => {
      li.classList.toggle("is-done", i < stage || (stage === lastStep && i === lastStep));
      li.classList.toggle("is-active", i === stage && stage !== lastStep);
    });
    if (route) {
      route.dataset.stage = String(stage);
      route.dataset.clearing = clearing ? "true" : "false";
    }
  };

  const renderLane = (cycle) => {
    const lane = LANES[cycle % LANES.length];
    flow = FLOWS[`${lane.mode}-${lane.dir}`];
    flap(directionEl, `${MODE_NAMES[lane.mode]} · ${lane.dir}`);
    flap(originEl, lane.from);
    flap(destinationEl, lane.to);
    setVehicle(lane.mode);
    flow.steps.forEach(([name, note], i) => {
      if (names[i]) names[i].textContent = name;
      if (notes[i]) notes[i].textContent = note;
    });
  };

  const animation = vehicle?.getAnimations().find((a) => a.animationName === "drive") ?? null;

  let rafId = 0;
  let lastStage = -1;
  let lastCycle = -1;
  let lastClearing = null;

  const frame = () => {
    const duration = Number(animation.effect.getComputedTiming().duration) || 1;
    const t = Number(animation.currentTime) || 0;
    const cycle = Math.floor(t / duration);
    const p = (t % duration) / duration;
    const stage = stageAt(p);
    const clearing = stage === 2;

    if (cycle !== lastCycle) {
      lastCycle = cycle;
      lastStage = -1;
      renderLane(cycle);
    }
    if (stage !== lastStage || clearing !== lastClearing) {
      lastStage = stage;
      lastClearing = clearing;
      renderStage(stage, clearing);
    }
    rafId = requestAnimationFrame(frame);
  };

  const applyMotion = () => {
    const paused = motion.userPaused || motion.offscreen || document.hidden;
    root.dataset.motion = paused ? "paused" : "running";
    if (paused) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    } else if (!rafId) {
      rafId = requestAnimationFrame(frame);
    }
  };

  if (animation && !reducedMotion.matches) {
    if (toggle) {
      toggle.hidden = false;
      toggle.addEventListener("click", () => {
        motion.userPaused = !motion.userPaused;
        if (toggleLabel) {
          toggleLabel.textContent = motion.userPaused ? "Play animation" : "Pause animation";
        }
        applyMotion();
      });
    }

    if (board) {
      new IntersectionObserver((entries) => {
        motion.offscreen = !entries[0].isIntersecting;
        applyMotion();
      }).observe(board);
    }

    document.addEventListener("visibilitychange", applyMotion);
    applyMotion();
  }
})();
