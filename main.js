const DEFAULT_REQUESTS = [98, 183, 37, 122, 14, 124, 65, 67];
const DEFAULT_HEAD = 53;
const DEFAULT_MAX_TRACK = 199;
const TRACK_MIN = 0;

const state = {
  requests: [],
  algorithm: "FCFS",
  direction: "right",
  initialHead: DEFAULT_HEAD,
  trackMin: TRACK_MIN,
  trackMax: DEFAULT_MAX_TRACK,
  steps: [],
  traceLines: [],
  currentStepIndex: -1,
  currentHeadRenderPosition: DEFAULT_HEAD,
  currentServicedRequests: [],
  playing: false,
  isAnimating: false,
  animationFrameId: null,
  animation: null,
  partialStep: null,
  configDirty: false,
  canvasWidth: 0,
  canvasHeight: 0,
  canvasScale: 1,
  logItems: [],
};

const elements = {};

init();

function init() {
  elements.canvas = document.getElementById("diskCanvas");
  elements.ctx = elements.canvas.getContext("2d");
  elements.requestInput = document.getElementById("requestInput");
  elements.headInput = document.getElementById("headInput");
  elements.maxTrackInput = document.getElementById("maxTrackInput");
  elements.algorithmSelect = document.getElementById("algorithmSelect");
  elements.directionFieldset = document.getElementById("directionControls");
  elements.directionInputs = Array.from(document.querySelectorAll("input[name=direction]"));
  elements.configForm = document.getElementById("configForm");
  elements.applyBtn = document.getElementById("applyBtn");
  elements.resetBtn = document.getElementById("resetBtn");
  elements.stepForwardBtn = document.getElementById("stepForwardBtn");
  elements.stepBackBtn = document.getElementById("stepBackBtn");
  elements.playBtn = document.getElementById("playBtn");
  elements.pauseBtn = document.getElementById("pauseBtn");
  elements.speedSlider = document.getElementById("speedSlider");
  elements.speedDisplay = document.getElementById("speedDisplay");
  elements.screenshotBtn = document.getElementById("screenshotBtn");
  elements.traceBtn = document.getElementById("traceBtn");
  elements.statusMessage = document.getElementById("statusMessage");
  elements.statHead = document.getElementById("statHead");
  elements.statTotal = document.getElementById("statTotal");
  elements.statFinal = document.getElementById("statFinal");
  elements.statStep = document.getElementById("statStep");
  elements.orderSequence = document.getElementById("orderSequence");
  elements.nextStep = document.getElementById("nextStep");
  elements.executionLog = document.getElementById("executionLog");

  elements.requestInput.value = DEFAULT_REQUESTS.join(", ");
  elements.headInput.value = DEFAULT_HEAD;
  elements.maxTrackInput.value = DEFAULT_MAX_TRACK;
  elements.algorithmSelect.value = state.algorithm;
  const defaultDirection = elements.directionInputs.find((input) => input.value === state.direction);
  if (defaultDirection) defaultDirection.checked = true;
  updateDirectionVisibility();
  updateSpeedDisplay();

  elements.configForm.addEventListener("submit", (event) => {
    event.preventDefault();
    applySettings();
  });

  [
    elements.requestInput,
    elements.headInput,
    elements.maxTrackInput,
    elements.algorithmSelect,
    ...elements.directionInputs,
  ].forEach((input) => {
    input.addEventListener("input", () => {
      state.configDirty = true;
      if (input === elements.algorithmSelect) {
        updateDirectionVisibility();
      }
    });
    if (input.tagName === "SELECT") {
      input.addEventListener("change", () => {
        state.configDirty = true;
        if (input === elements.algorithmSelect) {
          updateDirectionVisibility();
        }
      });
    }
  });

  elements.playBtn.addEventListener("click", () => {
    if (ensureConfiguration()) {
      startPlayback();
    }
  });

  elements.pauseBtn.addEventListener("click", () => {
    state.playing = false;
    updateControlStates();
  });

  elements.stepForwardBtn.addEventListener("click", () => {
    if (ensureConfiguration()) {
      stepForward();
    }
  });

  elements.stepBackBtn.addEventListener("click", () => {
    if (ensureConfiguration()) {
      stepBackward();
    }
  });

  elements.resetBtn.addEventListener("click", () => {
    if (ensureConfiguration()) {
      resetSimulation();
    }
  });

  elements.speedSlider.addEventListener("input", () => {
    updateSpeedDisplay();
  });

  elements.screenshotBtn.addEventListener("click", exportScreenshot);
  elements.traceBtn.addEventListener("click", downloadTrace);

  window.addEventListener("resize", handleCanvasResize);

  applySettings();
  handleCanvasResize();
}

function ensureConfiguration() {
  if (!state.configDirty) {
    return true;
  }
  return applySettings();
}

function applySettings() {
  const config = parseConfiguration();
  if (!config.ok) {
    setStatus(config.error, "error");
    return false;
  }

  stopAnimation();
  state.playing = false;

  state.requests = config.requests;
  state.algorithm = config.algorithm;
  state.direction = config.direction;
  state.initialHead = config.initialHead;
  state.trackMin = TRACK_MIN;
  state.trackMax = config.trackMax;
  state.configDirty = false;

  const sequence = computeSteps(state.algorithm, state.requests, state.initialHead, state.direction, state.trackMin, state.trackMax);
  state.steps = sequence.steps;
  state.traceLines = sequence.traceLines;

  state.currentStepIndex = -1;
  state.currentServicedRequests = [];
  state.currentHeadRenderPosition = state.initialHead;
  state.partialStep = null;

  updateStats();
  updateOrderDisplay();
  updateNextStep();
  buildExecutionLog();
  updateControlStates();
  renderScene();

  setStatus(`Configuration applied. ${state.steps.length} step${state.steps.length === 1 ? "" : "s"} ready.`, "success");
  return true;
}

function parseConfiguration() {
  const requestText = elements.requestInput.value.trim();
  if (!requestText) {
    return { ok: false, error: "Enter at least one disk request." };
  }

  const rawValues = requestText.split(/[^0-9]+/).filter(Boolean);
  if (!rawValues.length) {
    return { ok: false, error: "No valid track numbers found." };
  }

  const requests = rawValues.map((value) => Number(value)).filter((value) => Number.isFinite(value));
  const maxTrack = Number(elements.maxTrackInput.value);
  const initialHead = Number(elements.headInput.value);

  if (!Number.isFinite(maxTrack) || maxTrack <= TRACK_MIN) {
    return { ok: false, error: "Maximum track must be greater than 0." };
  }

  if (!Number.isFinite(initialHead)) {
    return { ok: false, error: "Initial head position must be a number." };
  }

  if (initialHead < TRACK_MIN || initialHead > maxTrack) {
    return { ok: false, error: `Head position must be between ${TRACK_MIN} and ${maxTrack}.` };
  }

  if (!requests.every((value) => Number.isInteger(value))) {
    return { ok: false, error: "All track numbers must be integers." };
  }

  if (!requests.every((value) => value >= TRACK_MIN && value <= maxTrack)) {
    return {
      ok: false,
      error: `Every request must be between ${TRACK_MIN} and ${maxTrack}.`,
    };
  }

  const algorithm = elements.algorithmSelect.value;
  const directionRequired = ["SCAN", "CSCAN", "LOOK", "CLOOK"].includes(algorithm);
  const pickedDirection = elements.directionInputs.find((input) => input.checked);
  const direction = directionRequired ? pickedDirection?.value || "right" : "right";

  if (!requests.length) {
    return { ok: false, error: "Enter at least one disk request." };
  }

  return {
    ok: true,
    requests,
    initialHead,
    trackMax: maxTrack,
    algorithm,
    direction,
  };
}

function computeSteps(algorithm, requests, initialHead, direction, trackMin, trackMax) {
  const recorder = makeRecorder(initialHead);
  let steps;
  switch (algorithm) {
    case "FCFS":
      steps = computeFCFS(recorder, requests);
      break;
    case "SSTF":
      steps = computeSSTF(recorder, requests);
      break;
    case "SCAN":
      steps = computeSCAN(recorder, requests, direction, trackMin, trackMax);
      break;
    case "CSCAN":
      steps = computeCSCAN(recorder, requests, direction, trackMin, trackMax);
      break;
    case "LOOK":
      steps = computeLOOK(recorder, requests, direction);
      break;
    case "CLOOK":
      steps = computeCLOOK(recorder, requests, direction);
      break;
    default:
      steps = [];
  }

  const traceLines = buildTraceLines(initialHead, requests, algorithm, direction, trackMin, trackMax, steps);
  return { steps, traceLines };
}

function makeRecorder(initialHead) {
  let current = initialHead;
  let total = 0;
  const steps = [];
  const serviced = [];

  return {
    add(to, options = {}) {
      const distance = Math.abs(to - current);
      total += distance;
      let servicedRequest = typeof options.servicedRequest === "number" ? options.servicedRequest : null;
      if (servicedRequest !== null) {
        serviced.push(servicedRequest);
      }
      const stepData = {
        index: steps.length,
        from: current,
        to,
        distance,
        servicedRequest,
        servicedRequests: serviced.slice(),
        totalMovement: total,
        kind: options.kind || (servicedRequest !== null ? "service" : "travel"),
        note: options.note || "",
      };
      steps.push(stepData);
      current = to;
      return stepData;
    },
    getSteps() {
      return steps;
    },
    getTotal() {
      return total;
    },
    getCurrent() {
      return current;
    },
    getServiced() {
      return serviced.slice();
    },
  };
}

function computeFCFS(recorder, requests) {
  requests.forEach((target) => {
    recorder.add(target, {
      servicedRequest: target,
      note: `Service request at track ${target}`,
    });
  });
  return recorder.getSteps();
}

function computeSSTF(recorder, requests) {
  const remaining = requests.slice();
  let current = recorder.getCurrent();
  while (remaining.length) {
    let bestIndex = 0;
    let bestDistance = Math.abs(remaining[0] - current);
    for (let i = 1; i < remaining.length; i += 1) {
      const distance = Math.abs(remaining[i] - current);
      if (distance < bestDistance || (distance === bestDistance && remaining[i] < remaining[bestIndex])) {
        bestDistance = distance;
        bestIndex = i;
      }
    }
    const next = remaining.splice(bestIndex, 1)[0];
    recorder.add(next, {
      servicedRequest: next,
      note: `Pick closest request (${next}) (distance ${bestDistance})`,
    });
    current = next;
  }
  return recorder.getSteps();
}

function computeSCAN(recorder, requests, direction, trackMin, trackMax) {
  const same = requests.filter((value) => value === recorder.getCurrent());
  const rest = requests.filter((value) => value !== recorder.getCurrent());
  same.forEach((value) => {
    recorder.add(value, {
      servicedRequest: value,
      note: `Service request already at head (${value})`,
    });
  });

  const current = recorder.getCurrent();
  const left = rest.filter((value) => value < current).sort((a, b) => b - a);
  const right = rest.filter((value) => value > current).sort((a, b) => a - b);

  const travelToEdge = (edge) => {
    if (recorder.getCurrent() !== edge) {
      recorder.add(edge, {
        kind: "travel",
        note: `Traverse to track ${edge} to reverse direction`,
      });
    }
  };

  if (direction === "left") {
    left.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Service while scanning left (${value})`,
      });
    });
    if (right.length) {
      travelToEdge(trackMin);
      right.forEach((value) => {
        recorder.add(value, {
          servicedRequest: value,
          note: `Service while scanning right (${value})`,
        });
      });
    }
  } else {
    right.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Service while scanning right (${value})`,
      });
    });
    if (left.length) {
      travelToEdge(trackMax);
      left.forEach((value) => {
        recorder.add(value, {
          servicedRequest: value,
          note: `Service while scanning left (${value})`,
        });
      });
    }
  }

  return recorder.getSteps();
}

function computeCSCAN(recorder, requests, direction, trackMin, trackMax) {
  const same = requests.filter((value) => value === recorder.getCurrent());
  const rest = requests.filter((value) => value !== recorder.getCurrent());
  same.forEach((value) => {
    recorder.add(value, {
      servicedRequest: value,
      note: `Service request already at head (${value})`,
    });
  });

  const current = recorder.getCurrent();
  const left = rest.filter((value) => value < current).sort((a, b) => a - b);
  const right = rest.filter((value) => value > current).sort((a, b) => a - b);

  if (direction === "left") {
    const descendingLeft = rest.filter((value) => value < current).sort((a, b) => b - a);
    descendingLeft.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Service while scanning left (${value})`,
      });
    });
    if (right.length) {
      if (recorder.getCurrent() !== trackMin) {
        recorder.add(trackMin, {
          kind: "travel",
          note: `Traverse to minimum track (${trackMin}) before wrap`,
        });
      }
      recorder.add(trackMax, {
        kind: "jump",
        note: `Jump to maximum track (${trackMax}) without servicing`,
      });
      right
        .slice()
        .sort((a, b) => b - a)
        .forEach((value) => {
          recorder.add(value, {
            servicedRequest: value,
            note: `Service while scanning left after wrap (${value})`,
          });
        });
    }
  } else {
    right.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Service while scanning right (${value})`,
      });
    });
    if (left.length) {
      if (recorder.getCurrent() !== trackMax) {
        recorder.add(trackMax, {
          kind: "travel",
          note: `Traverse to maximum track (${trackMax}) before wrap`,
        });
      }
      recorder.add(trackMin, {
        kind: "jump",
        note: `Jump to minimum track (${trackMin}) without servicing`,
      });
      left.forEach((value) => {
        recorder.add(value, {
          servicedRequest: value,
          note: `Service while scanning right after wrap (${value})`,
        });
      });
    }
  }

  return recorder.getSteps();
}

function computeLOOK(recorder, requests, direction) {
  const same = requests.filter((value) => value === recorder.getCurrent());
  const rest = requests.filter((value) => value !== recorder.getCurrent());
  same.forEach((value) => {
    recorder.add(value, {
      servicedRequest: value,
      note: `Service request already at head (${value})`,
    });
  });

  const current = recorder.getCurrent();
  const left = rest.filter((value) => value < current).sort((a, b) => b - a);
  const right = rest.filter((value) => value > current).sort((a, b) => a - b);

  if (direction === "left") {
    if (!left.length && right.length) {
      right.forEach((value) => {
        recorder.add(value, {
          servicedRequest: value,
          note: `No left requests; reverse immediately to service ${value}`,
        });
      });
      return recorder.getSteps();
    }

    left.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Service while scanning left (${value})`,
      });
    });
    right.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Reverse after last left request; service ${value}`,
      });
    });
  } else {
    if (!right.length && left.length) {
      left.forEach((value) => {
        recorder.add(value, {
          servicedRequest: value,
          note: `No right requests; reverse immediately to service ${value}`,
        });
      });
      return recorder.getSteps();
    }

    right.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Service while scanning right (${value})`,
      });
    });
    left.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Reverse after last right request; service ${value}`,
      });
    });
  }

  return recorder.getSteps();
}

function computeCLOOK(recorder, requests, direction) {
  const same = requests.filter((value) => value === recorder.getCurrent());
  const rest = requests.filter((value) => value !== recorder.getCurrent());
  same.forEach((value) => {
    recorder.add(value, {
      servicedRequest: value,
      note: `Service request already at head (${value})`,
    });
  });

  const current = recorder.getCurrent();
  const leftAsc = rest.filter((value) => value < current).sort((a, b) => a - b);
  const leftDesc = leftAsc.slice().reverse();
  const rightAsc = rest.filter((value) => value > current).sort((a, b) => a - b);
  const rightDesc = rightAsc.slice().reverse();

  if (direction === "left") {
    const sweepLeft = rest.filter((value) => value < current).sort((a, b) => b - a);
    sweepLeft.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Service while scanning left (${value})`,
      });
    });
    if (rightDesc.length) {
      const wrapTarget = rightDesc[0];
      recorder.add(wrapTarget, {
        kind: "jump",
        note: `Jump directly to furthest right request (${wrapTarget}) without servicing in between`,
      });
      recorder.add(wrapTarget, {
        servicedRequest: wrapTarget,
        note: `Service wrapped request (${wrapTarget})`,
      });
      rightDesc.forEach((value, index) => {
        if (index === 0) return;
        recorder.add(value, {
          servicedRequest: value,
          note: `Continue scanning left after wrap; service ${value}`,
        });
      });
    }
  } else {
    rightAsc.forEach((value) => {
      recorder.add(value, {
        servicedRequest: value,
        note: `Service while scanning right (${value})`,
      });
    });
    if (leftAsc.length) {
      const wrapTarget = leftAsc[0];
      recorder.add(wrapTarget, {
        kind: "jump",
        note: `Jump directly to nearest left request (${wrapTarget}) without servicing in between`,
      });
      recorder.add(wrapTarget, {
        servicedRequest: wrapTarget,
        note: `Service wrapped request (${wrapTarget})`,
      });
      leftAsc.forEach((value, index) => {
        if (index === 0) return;
        recorder.add(value, {
          servicedRequest: value,
          note: `Continue scanning right after wrap; service ${value}`,
        });
      });
    }
  }

  return recorder.getSteps();
}

function buildTraceLines(initialHead, requests, algorithm, direction, trackMin, trackMax, steps) {
  const lines = [];
  lines.push(`Algorithm: ${algorithm}`);
  lines.push(`Requests: ${requests.join(", ")}`);
  lines.push(`Initial head position: ${initialHead}`);
  lines.push(`Track range: [${trackMin}, ${trackMax}]`);
  if (["SCAN", "CSCAN", "LOOK", "CLOOK"].includes(algorithm)) {
    lines.push(`Initial direction: ${direction === "left" ? "towards 0" : "towards max"}`);
  }
  lines.push("");
  lines.push("Step-by-step trace:");

  steps.forEach((step, index) => {
    const movement = step.distance === 1 ? "1 track" : `${step.distance} tracks`;
    const action = step.servicedRequest !== null ? `Service track ${step.servicedRequest}` : step.kind === "jump" ? "Jump (wrap)" : "Travel";
    const noteSuffix = step.note ? ` — ${step.note}` : "";
    lines.push(
      `${index + 1}. ${formatTrack(step.from)} → ${formatTrack(step.to)} | ${action} | Move ${movement} | Total ${step.totalMovement}${noteSuffix}`,
    );
  });

  if (steps.length) {
    const finalTotal = steps[steps.length - 1].totalMovement;
    lines.push("");
    lines.push(`Total head movement: ${finalTotal} tracks`);
  }

  return lines;
}

function updateStats() {
  const headDisplay = formatTrack(state.currentHeadRenderPosition);
  const totalMovement = state.currentStepIndex >= 0 ? state.steps[state.currentStepIndex].totalMovement : 0;
  const finalMovement = state.steps.length ? state.steps[state.steps.length - 1].totalMovement : 0;
  elements.statHead.textContent = headDisplay;
  elements.statTotal.textContent = `${totalMovement} tracks`;
  elements.statFinal.textContent = `${finalMovement} tracks`;
  elements.statStep.textContent = `${Math.max(0, state.currentStepIndex + 1)} / ${state.steps.length}`;
}

function updateOrderDisplay() {
  const sequence = [state.initialHead, ...state.currentServicedRequests];
  if (sequence.length === 1) {
    elements.orderSequence.textContent = "—";
    return;
  }
  elements.orderSequence.textContent = sequence.join(" → ");
}

function updateNextStep() {
  const nextIndex = state.currentStepIndex + 1;
  if (nextIndex < state.steps.length) {
    const step = state.steps[nextIndex];
    const action = step.servicedRequest !== null ? `Service track ${step.servicedRequest}` : step.kind === "jump" ? "Jump / wrap" : "Travel";
    const movement = step.distance === 1 ? "1 track" : `${step.distance} tracks`;
    elements.nextStep.textContent = `${action}: ${formatTrack(step.from)} → ${formatTrack(step.to)} (${movement})`;
  } else {
    elements.nextStep.textContent = "Sequence complete.";
  }
}

function updateControlStates() {
  const atStart = state.currentStepIndex <= -1;
  const atEnd = state.currentStepIndex >= state.steps.length - 1;
  elements.playBtn.disabled = state.playing || state.isAnimating || atEnd || !state.steps.length;
  elements.pauseBtn.disabled = !state.playing;
  elements.stepForwardBtn.disabled = state.playing || state.isAnimating || atEnd;
  elements.stepBackBtn.disabled = state.playing || state.isAnimating || atStart;
  elements.resetBtn.disabled = state.isAnimating;
}

function buildExecutionLog() {
  elements.executionLog.innerHTML = "";
  const fragment = document.createDocumentFragment();
  state.logItems = [];

  if (!state.steps.length) {
    const placeholder = document.createElement("li");
    placeholder.textContent = "Apply settings to generate the execution trace.";
    placeholder.classList.add("empty");
    fragment.appendChild(placeholder);
    elements.executionLog.appendChild(fragment);
    refreshLogHighlight();
    return;
  }

  state.steps.forEach((step, index) => {
    const li = document.createElement("li");
    li.dataset.stepIndex = String(index);
    li.textContent = formatExecutionLine(index, step);
    fragment.appendChild(li);
    state.logItems.push(li);
  });

  elements.executionLog.appendChild(fragment);
  refreshLogHighlight();
}

function refreshLogHighlight() {
  state.logItems.forEach((item) => {
    item.classList.remove("active", "upcoming");
  });
  if (!state.logItems.length) return;
  if (state.currentStepIndex >= 0 && state.currentStepIndex < state.logItems.length) {
    state.logItems[state.currentStepIndex].classList.add("active");
  }
  const next = state.currentStepIndex + 1;
  if (next >= 0 && next < state.logItems.length) {
    state.logItems[next].classList.add("upcoming");
  }
}

function formatExecutionLine(index, step) {
  const stepNumber = index + 1;
  const movement = step.distance === 1 ? "1 track" : `${step.distance} tracks`;
  const action = step.servicedRequest !== null ? `service ${step.servicedRequest}` : step.kind === "jump" ? "jump" : "travel";
  const total = step.totalMovement;
  const note = step.note ? ` — ${step.note}` : "";
  return `Step ${stepNumber}: ${formatTrack(step.from)} → ${formatTrack(step.to)} (${action}, ${movement}, total ${total})${note}`;
}

function formatTrack(value) {
  if (Number.isInteger(value)) {
    return String(value);
  }
  return value.toFixed(2);
}

function startPlayback() {
  if (!state.steps.length || state.currentStepIndex >= state.steps.length - 1) {
    return;
  }
  if (state.isAnimating) {
    return;
  }
  state.playing = true;
  updateControlStates();
  advanceForward();
}

function stepForward() {
  if (state.isAnimating || state.currentStepIndex >= state.steps.length - 1) {
    return;
  }
  state.playing = false;
  updateControlStates();
  advanceForward();
}

function advanceForward() {
  const targetIndex = state.currentStepIndex + 1;
  if (targetIndex >= state.steps.length) {
    state.playing = false;
    updateControlStates();
    return;
  }
  const nextStep = state.steps[targetIndex];
  const fromPos = getHeadPosition(state.currentStepIndex);
  const toPos = nextStep.to;
  const duration = computeDuration(nextStep.distance);
  startAnimation({
    from: fromPos,
    to: toPos,
    duration,
    direction: 1,
    targetIndex,
    stepData: nextStep,
  });
}

function stepBackward() {
  if (state.isAnimating || state.currentStepIndex <= -1) {
    return;
  }
  state.playing = false;
  updateControlStates();
  const targetIndex = state.currentStepIndex - 1;
  const fromPos = getHeadPosition(state.currentStepIndex);
  const toPos = getHeadPosition(targetIndex);
  const stepData = state.steps[state.currentStepIndex];
  const duration = computeDuration(stepData.distance);
  startAnimation({
    from: fromPos,
    to: toPos,
    duration,
    direction: -1,
    targetIndex,
    stepData,
  });
}

function resetSimulation() {
  stopAnimation();
  state.playing = false;
  state.currentStepIndex = -1;
  state.currentServicedRequests = [];
  state.currentHeadRenderPosition = state.initialHead;
  state.partialStep = null;
  updateStats();
  updateOrderDisplay();
  updateNextStep();
  refreshLogHighlight();
  updateControlStates();
  renderScene();
}

function computeDuration(distance) {
  const base = 450;
  const scaled = base + distance * 14;
  const multiplier = parseFloat(elements.speedSlider.value) || 1;
  return Math.max(220, scaled) / multiplier;
}

function getHeadPosition(stepIndex) {
  if (stepIndex < 0) {
    return state.initialHead;
  }
  return state.steps[stepIndex].to;
}

function startAnimation(options) {
  stopAnimation();
  state.isAnimating = true;
  state.partialStep = {
    from: options.from,
    to: options.to,
    direction: options.direction,
    stepData: options.stepData,
    targetIndex: options.targetIndex,
  };
  state.animation = {
    ...options,
    start: performance.now(),
  };
  state.animationFrameId = requestAnimationFrame(animationTick);
  updateControlStates();
}

function stopAnimation() {
  if (state.animationFrameId !== null) {
    cancelAnimationFrame(state.animationFrameId);
    state.animationFrameId = null;
  }
  state.animation = null;
  state.partialStep = null;
  state.isAnimating = false;
}

function animationTick(timestamp) {
  if (!state.animation) {
    return;
  }
  const anim = state.animation;
  const elapsed = timestamp - anim.start;
  const progress = Math.min(1, elapsed / anim.duration);
  const eased = easeInOut(progress);
  const current = anim.from + (anim.to - anim.from) * eased;
  state.currentHeadRenderPosition = current;
  renderScene();

  if (progress >= 1) {
    finishAnimation();
  } else {
    state.animationFrameId = requestAnimationFrame(animationTick);
  }
}

function finishAnimation() {
  const anim = state.animation;
  if (!anim) return;

  state.currentHeadRenderPosition = anim.to;
  state.currentStepIndex = anim.targetIndex;
  state.currentServicedRequests = anim.targetIndex >= 0 ? state.steps[anim.targetIndex].servicedRequests.slice() : [];
  state.partialStep = null;
  state.animation = null;
  state.isAnimating = false;

  updateStats();
  updateOrderDisplay();
  updateNextStep();
  refreshLogHighlight();
  renderScene();

  if (state.playing && state.currentStepIndex < state.steps.length - 1) {
    advanceForward();
  } else {
    state.playing = false;
    updateControlStates();
  }
}

function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function renderScene() {
  const ctx = elements.ctx;
  if (!ctx) return;
  const width = state.canvasWidth;
  const height = state.canvasHeight;
  ctx.save();
  ctx.setTransform(state.canvasScale, 0, 0, state.canvasScale, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const padding = 48;
  const axisY = height * 0.62;

  drawBackground(ctx, width, height, padding, axisY);
  drawPath(ctx, padding, axisY, width);
  drawRequests(ctx, padding, axisY, height);
  drawHead(ctx, padding, axisY, height);

  ctx.restore();
}

function drawBackground(ctx, width, height, padding, axisY) {
  ctx.save();
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "rgba(255, 255, 255, 0.08)");
  gradient.addColorStop(1, "rgba(255, 255, 255, 0.02)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padding, axisY);
  ctx.lineTo(width - padding, axisY);
  ctx.stroke();

  const tickStep = determineTickStep(state.trackMin, state.trackMax);
  ctx.fillStyle = "rgba(241, 245, 252, 0.75)";
  ctx.textAlign = "center";
  ctx.font = "12px 'JetBrains Mono', monospace";

  for (let value = state.trackMin; value <= state.trackMax; value += tickStep) {
    const x = trackToX(value, padding, width);
    ctx.beginPath();
    ctx.moveTo(x, axisY - 10);
    ctx.lineTo(x, axisY + 10);
    ctx.stroke();
    ctx.fillText(String(value), x, axisY + 26);
  }

  ctx.restore();
}

function drawPath(ctx, padding, axisY, width) {
  if (!state.steps.length) return;
  ctx.save();
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.translate(0, 0);

  const completedIndex = state.partialStep && state.partialStep.direction === -1 ? state.partialStep.targetIndex : state.currentStepIndex;
  let previousX = trackToX(state.initialHead, padding, width);

  for (let index = 0; index <= completedIndex; index += 1) {
    if (index < 0 || index >= state.steps.length) continue;
    const step = state.steps[index];
    const x = trackToX(step.to, padding, width);
    setPathStyle(ctx, step.kind, false);
    ctx.beginPath();
    ctx.moveTo(previousX, axisY);
    ctx.lineTo(x, axisY);
    ctx.stroke();
    ctx.setLineDash([]);
    previousX = x;
  }

  if (state.partialStep) {
    const { from, to, direction, stepData } = state.partialStep;
    const currentX = trackToX(state.currentHeadRenderPosition, padding, width);
    setPathStyle(ctx, stepData?.kind || "travel", true);
    ctx.beginPath();
    if (direction === 1) {
      ctx.moveTo(trackToX(from, padding, width), axisY);
      ctx.lineTo(currentX, axisY);
    } else {
      ctx.moveTo(currentX, axisY);
      ctx.lineTo(trackToX(to, padding, width), axisY);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

function setPathStyle(ctx, kind, partial) {
  const baseColor = kind === "jump" ? "#d976f5" : "#fba94c";
  const partialAlpha = partial ? 0.45 : 1;
  ctx.strokeStyle = withAlpha(baseColor, partialAlpha);
  if (kind === "jump") {
    ctx.setLineDash(partial ? [6, 6] : [10, 8]);
  } else {
    ctx.setLineDash([]);
  }
}

function drawRequests(ctx, padding, axisY, height) {
  if (!state.requests.length) return;
  const statuses = computeRequestStatuses();
  const offsets = new Map();
  const offsetAmplitude = Math.min(18, height * 0.1);

  statuses.forEach(({ track, status }) => {
    const count = offsets.get(track) || 0;
    offsets.set(track, count + 1);
    const direction = count % 2 === 0 ? 1 : -1;
    const magnitude = Math.floor(count / 2) + 1;
    const offsetY = direction * magnitude * (offsetAmplitude / 4);

    const x = trackToX(track, padding, state.canvasWidth);
    const y = axisY - 32 + offsetY;
    ctx.beginPath();
    ctx.fillStyle = requestColor(status);
    ctx.strokeStyle = "rgba(0, 0, 0, 0.35)";
    ctx.lineWidth = 1;
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
  });
}

function computeRequestStatuses() {
  const totalCounts = new Map();
  state.requests.forEach((track) => {
    totalCounts.set(track, (totalCounts.get(track) || 0) + 1);
  });

  const servedCounts = new Map();
  state.currentServicedRequests.forEach((track) => {
    servedCounts.set(track, (servedCounts.get(track) || 0) + 1);
  });

  const servedUsage = new Map();
  let targetTrack = null;
  if (state.partialStep && state.partialStep.direction === 1 && state.partialStep.stepData?.servicedRequest !== null) {
    targetTrack = state.partialStep.stepData.servicedRequest;
  } else if (state.currentStepIndex + 1 < state.steps.length) {
    targetTrack = state.steps[state.currentStepIndex + 1].servicedRequest;
  }
  let targetAssigned = targetTrack === null;

  return state.requests.map((track) => {
    const servedTotal = servedCounts.get(track) || 0;
    const servedSoFar = servedUsage.get(track) || 0;
    if (servedSoFar < servedTotal) {
      servedUsage.set(track, servedSoFar + 1);
      return { track, status: "served" };
    }
    if (!targetAssigned && targetTrack !== null && track === targetTrack) {
      targetAssigned = true;
      return { track, status: "target" };
    }
    return { track, status: "pending" };
  });
}

function requestColor(status) {
  switch (status) {
    case "served":
      return "#4cc58a";
    case "target":
      return "#f36f9f";
    default:
      return "#6d7bff";
  }
}

function drawHead(ctx, padding, axisY, height) {
  const x = trackToX(state.currentHeadRenderPosition, padding, state.canvasWidth);
  const radius = 11;
  const gap = 8;
  const stemLength = Math.max(28, height * 0.2);
  const circleTop = axisY - radius;
  const stemBottomY = circleTop - gap;
  const stemTopY = stemBottomY - stemLength;
  const arrowTipY = stemTopY - 12;
  const label = `Head: ${formatTrack(state.currentHeadRenderPosition)}`;

  ctx.save();
  ctx.strokeStyle = "#fba94c";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, stemTopY);
  ctx.lineTo(x, stemBottomY);
  ctx.stroke();

  ctx.fillStyle = "#fba94c";
  ctx.beginPath();
  ctx.moveTo(x, arrowTipY);
  ctx.lineTo(x - 9, stemTopY);
  ctx.lineTo(x + 9, stemTopY);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, axisY, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
  ctx.stroke();

  ctx.font = "12px 'JetBrains Mono', monospace";
  const metrics = ctx.measureText(label);
  const paddingX = 10;
  const labelWidth = metrics.width + paddingX * 2;
  const labelHeight = 22;
  const labelX = x - labelWidth / 2;
  const labelY = arrowTipY - labelHeight - 8;

  ctx.fillStyle = "rgba(10, 12, 20, 0.85)";
  ctx.fillRect(labelX, labelY, labelWidth, labelHeight);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
  ctx.strokeRect(labelX, labelY, labelWidth, labelHeight);

  ctx.fillStyle = "#fce8c6";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, labelY + labelHeight / 2);
  ctx.restore();
}

function determineTickStep(min, max) {
  const range = Math.max(1, max - min);
  const preferredSteps = [1, 2, 5, 10, 20, 25, 50, 100];
  for (const step of preferredSteps) {
    if (range / step <= 12) {
      return step;
    }
  }
  return Math.max(1, Math.round(range / 12));
}

function trackToX(track, padding, width) {
  const span = Math.max(1, state.trackMax - state.trackMin);
  const ratio = (track - state.trackMin) / span;
  return padding + ratio * (width - padding * 2);
}

function withAlpha(hex, alpha) {
  const value = hex.replace("#", "");
  const bigint = parseInt(value, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function updateSpeedDisplay() {
  const value = parseFloat(elements.speedSlider.value) || 1;
  elements.speedDisplay.textContent = `${value.toFixed(2)}×`;
}

function handleCanvasResize() {
  const rect = elements.canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  elements.canvas.width = Math.round(rect.width * ratio);
  elements.canvas.height = Math.round(rect.height * ratio);
  state.canvasWidth = rect.width;
  state.canvasHeight = rect.height;
  state.canvasScale = ratio;
  renderScene();
}

function exportScreenshot() {
  renderScene();
  elements.canvas.toBlob((blob) => {
    if (!blob) {
      setStatus("Unable to capture screenshot.", "error");
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    link.download = `disk-scheduling-${state.algorithm.toLowerCase()}-${timestamp}.png`;
    link.click();
    URL.revokeObjectURL(url);
    setStatus("Screenshot saved.", "success");
  });
}

function downloadTrace() {
  if (!state.traceLines.length) {
    setStatus("Nothing to export yet.", "error");
    return;
  }
  const blob = new Blob([state.traceLines.join("\n")], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  link.download = `disk-scheduling-${state.algorithm.toLowerCase()}-${timestamp}.txt`;
  link.click();
  URL.revokeObjectURL(url);
  setStatus("Execution trace downloaded.", "success");
}

function setStatus(message, tone) {
  elements.statusMessage.textContent = message || "";
  elements.statusMessage.dataset.state = tone || "";
}

function updateDirectionVisibility() {
  const needsDirection = ["SCAN", "CSCAN", "LOOK", "CLOOK"].includes(elements.algorithmSelect.value);
  elements.directionFieldset.style.display = needsDirection ? "flex" : "none";
  if (!needsDirection) {
    const right = elements.directionInputs.find((input) => input.value === "right");
    if (right) {
      right.checked = true;
    }
  }
}
