import "./styles/lock.css";
import { api, type Snapshot } from "./lib/api.ts";
import { formatClock, remainingAfter } from "./lib/time.ts";
import { lockView } from "./lib/view.ts";

function byId<T extends Element = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`缺少元素 #${id}`);
  return element as unknown as T;
}

const root = byId("lock");
const round = byId("lock-round");
const dial = byId("lock-dial");
const ringProgress = byId<SVGCircleElement>("lock-ring-progress");
const timer = byId("lock-timer");
const doneIcon = byId("lock-done-icon");
const title = byId("lock-title");
const desc = byId("lock-desc");
const hint = byId("lock-hint");
const emergencyWrap = byId("lock-emergency");
const emergencyBtn = byId<HTMLButtonElement>("emergency-unlock");
const emergencyLabel = byId("emergency-label");
const holdFill = byId("hold-fill");
const holdFeedback = byId("hold-feedback");
const actionsWrap = byId("lock-actions");
const nextRoundBtn = byId<HTMLButtonElement>("next-round");
const disableStrictBtn = byId<HTMLButtonElement>("disable-strict");

/** 与主窗口一致的刷新间隔 */
const RENDER_INTERVAL_MS = 250;
/** 长按紧急解锁所需时间（毫秒），防止误点 */
const HOLD_DURATION_MS = 2000;
const HOLD_TICK_MS = 50;
const DEFAULT_HOLD_LABEL = "长按 2 秒紧急解锁";

let snapshot: Snapshot | undefined;
let receivedAt = performance.now();
let renderTimer: number | undefined;
let shownKind: "rest" | "done" | undefined;
let acting = false;

let holdStartedAt: number | undefined;
let holdSource: "pointer" | "key" | undefined;
let holdTimer: number | undefined;

function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function renderCountdown(): void {
  if (!snapshot) return;
  const remaining =
    snapshot.phase === "running"
      ? remainingAfter(snapshot.remainingMs, performance.now() - receivedAt)
      : snapshot.remainingMs;
  setText(timer, formatClock(remaining));
  const fraction = snapshot.durationMs > 0 ? remaining / snapshot.durationMs : 0;
  ringProgress.style.strokeDashoffset = String(100 * (1 - fraction));
}

function cancelHold(showTip: boolean): void {
  if (holdStartedAt === undefined) return;
  window.clearInterval(holdTimer);
  holdTimer = undefined;
  holdStartedAt = undefined;
  holdSource = undefined;
  holdFill.style.transform = "scaleX(0)";
  setText(emergencyLabel, DEFAULT_HOLD_LABEL);
  if (showTip && !acting) {
    setText(holdFeedback, "请持续按住 2 秒以防误触");
  }
}

function updateHold(): void {
  if (holdStartedAt === undefined || acting) return;
  const elapsed = performance.now() - holdStartedAt;
  const progress = Math.min(1, elapsed / HOLD_DURATION_MS);
  holdFill.style.transform = `scaleX(${progress})`;
  if (elapsed >= HOLD_DURATION_MS) {
    window.clearInterval(holdTimer);
    holdTimer = undefined;
    holdStartedAt = undefined;
    holdSource = undefined;
    setText(emergencyLabel, "正在解锁…");
    setText(holdFeedback, "");
    void runAction(api.emergencyUnlock);
    return;
  }
  const left = Math.max(0.1, (HOLD_DURATION_MS - elapsed) / 1000).toFixed(1);
  setText(emergencyLabel, `继续按住… ${left} 秒`);
}

function startHold(source: "pointer" | "key"): void {
  if (acting || holdStartedAt !== undefined || snapshot?.phase !== "running") return;
  holdStartedAt = performance.now();
  holdSource = source;
  setText(holdFeedback, "");
  holdTimer = window.setInterval(updateHold, HOLD_TICK_MS);
  updateHold();
}

async function runAction(action: () => Promise<unknown>): Promise<void> {
  if (acting) return;
  acting = true;
  emergencyBtn.disabled = true;
  nextRoundBtn.disabled = true;
  disableStrictBtn.disabled = true;
  try {
    await action();
  } catch (error) {
    acting = false;
    emergencyBtn.disabled = false;
    nextRoundBtn.disabled = false;
    disableStrictBtn.disabled = false;
    holdFill.style.transform = "scaleX(0)";
    setText(emergencyLabel, DEFAULT_HOLD_LABEL);
    setText(holdFeedback, String(error));
  }
}

function render(next: Snapshot): void {
  snapshot = next;
  receivedAt = performance.now();
  const view = lockView(next);

  root.dataset.kind = view.kind;
  setText(round, view.roundText);
  setText(title, view.title);
  setText(desc, view.desc);
  setText(hint, view.hint);

  dial.hidden = !view.countdown;
  doneIcon.hidden = view.countdown;
  emergencyWrap.hidden = !view.countdown;
  actionsWrap.hidden = view.countdown;

  if (!view.countdown) {
    cancelHold(false);
    setText(holdFeedback, "");
  }

  renderCountdown();
  window.clearInterval(renderTimer);
  renderTimer =
    view.countdown && next.phase === "running"
      ? window.setInterval(renderCountdown, RENDER_INTERVAL_MS)
      : undefined;

  if (view.kind !== shownKind) {
    acting = false;
    emergencyBtn.disabled = false;
    nextRoundBtn.disabled = false;
    disableStrictBtn.disabled = false;
    if (view.kind === "done") nextRoundBtn.focus();
  }
  shownKind = view.kind;
}

emergencyBtn.addEventListener("pointerdown", (event) => {
  if (event.button !== 0) return;
  try {
    emergencyBtn.setPointerCapture(event.pointerId);
  } catch {
    // 合成事件没有活跃 pointerId 时跳过
  }
  startHold("pointer");
});
emergencyBtn.addEventListener("pointerup", () => {
  if (holdSource === "pointer") cancelHold(true);
});
emergencyBtn.addEventListener("pointercancel", () => {
  if (holdSource === "pointer") cancelHold(false);
});
emergencyBtn.addEventListener("keydown", (event) => {
  if ((event.key === " " || event.key === "Enter") && !event.repeat) {
    event.preventDefault();
    startHold("key");
  }
});
emergencyBtn.addEventListener("keyup", (event) => {
  if (holdSource === "key" && (event.key === " " || event.key === "Enter")) {
    cancelHold(true);
  }
});
emergencyBtn.addEventListener("blur", () => cancelHold(false));

nextRoundBtn.addEventListener("click", () => void runAction(api.advance));
disableStrictBtn.addEventListener(
  "click",
  () => void runAction(() => api.updateSettings({ strictEyeCare: false })),
);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
  } else if (
    event.key === "Enter" &&
    snapshot?.stage === "rest" &&
    snapshot.phase === "finished" &&
    event.target === document.body
  ) {
    event.preventDefault();
    void runAction(api.advance);
  }
});
document.addEventListener("contextmenu", (event) => event.preventDefault());

await api.onState((next) => {
  // 离开锁屏休息段时后端会销毁本窗口，不必再渲染
  if (next.strict && next.stage === "rest") render(next);
});
render(await api.getState());
