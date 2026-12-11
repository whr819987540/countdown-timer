/**
 * 强制护眼模式 Windows 端到端测试（在 CI 的 e2e 任务中紧接 smoke.ts 运行）。
 *
 * 前置条件：上一步 smoke.ts 已在设置中开启「强制护眼模式」并退出；
 * 本脚本连接以 `--hidden` 和 `COUNTDOWN_TEST_EYE_CARE=5,12` 启动的实例，验证完整流程：
 *   1. 开机自启（--hidden）且桌面未锁屏时自动进入 20-20-20 专注，弹出悬浮窗；
 *   2. 专注结束自动关闭悬浮窗并打开全屏置顶锁屏遮罩（覆盖整屏）；
 *   3. Alt+F4（WM_CLOSE）不能关闭锁屏；
 *   4. 短按「紧急解锁」不会解锁并提示防误触；
 *   5. 长按「紧急解锁」2 秒解除锁屏并重新开始新一轮专注（悬浮窗恢复）；
 *   6. 下一轮专注与休息结束后，锁屏切换为「休息结束，是否开始下一轮？」；
 *   7. 点击「开始下一轮」解锁屏幕并进入下一轮专注；
 *   8. 再次休息结束后点击「关闭强制模式」解锁并退出强制模式，清理自启动后退出程序。
 */
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { Session } from "./webdriver.ts";

type WindowName = "main" | "mini" | "alert" | "lock";

const debuggerAddress = process.argv[2];
if (!debuggerAddress) {
  console.error("用法：node e2e/strict.ts <WebView2 调试地址，如 127.0.0.1:9222>");
  process.exit(2);
}
const server = process.env.WEBDRIVER_URL ?? "http://127.0.0.1:4444";
const shotsDir = new URL("./screenshots/", import.meta.url);

async function waitFor(what: string, probe: () => Promise<boolean>, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      if (await probe()) return;
    } catch (error) {
      lastError = error;
    }
    await sleep(250);
  }
  const detail = lastError === undefined ? "" : `；最后一次错误：${String(lastError)}`;
  throw new Error(`等待超时（${timeoutMs / 1000} 秒）：${what}${detail}`);
}

const session = await Session.create(server, {
  browserName: "webview2",
  "ms:edgeChromium": true,
  "ms:edgeOptions": { debuggerAddress },
});

async function windows(): Promise<Map<WindowName, string>> {
  const found = new Map<WindowName, string>();
  for (const handle of await session.handles()) {
    await session.switchTo(handle);
    const path = await session.execute<string>("return location.pathname");
    const name: WindowName = path.includes("mini")
      ? "mini"
      : path.includes("alert")
        ? "alert"
        : path.includes("lock")
          ? "lock"
          : "main";
    found.set(name, handle);
  }
  return found;
}

async function hasWindow(name: WindowName): Promise<boolean> {
  return (await windows()).has(name);
}

async function inWindow<T>(name: WindowName, action: () => Promise<T>): Promise<T> {
  const handle = (await windows()).get(name);
  if (!handle) throw new Error(`窗口不存在：${name}`);
  await session.switchTo(handle);
  return action();
}

async function press(selector: string): Promise<void> {
  await session.execute(
    `const el = document.querySelector(arguments[0]);
     if (!el) throw new Error("找不到元素 " + arguments[0]);
     el.click();`,
    selector,
  );
}

function text(selector: string): Promise<string | null> {
  return session.execute(
    "return document.querySelector(arguments[0])?.textContent ?? null",
    selector,
  );
}

async function shot(name: string): Promise<void> {
  await mkdir(shotsDir, { recursive: true });
  await writeFile(new URL(`${name}.png`, shotsDir), await session.screenshot());
}

/** 向当前进程所有可见顶层窗口（此时即全屏锁屏）发送 WM_CLOSE，验证不能通过 Alt+F4 关闭 */
function sendCloseToLock(): void {
  const pid = process.env.APP_PID ?? "";
  if (!/^\d+$/.test(pid)) throw new Error("缺少环境变量 APP_PID（程序进程号）");
  const script = `
    Add-Type -Namespace E2E -Name LockWin -MemberDefinition '
      public delegate bool EnumProc(IntPtr h, IntPtr l);
      [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
      [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
      [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
      [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr h, System.Text.StringBuilder sb, int max);
      [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr h, uint msg, IntPtr w, IntPtr l);'
    $found = [System.Collections.Generic.List[IntPtr]]::new()
    $cb = [E2E.LockWin+EnumProc]{
      param($h, $l)
      [uint32]$p = 0
      [void][E2E.LockWin]::GetWindowThreadProcessId($h, [ref]$p)
      if ($p -eq ${pid} -and [E2E.LockWin]::IsWindowVisible($h)) {
        $cls = [System.Text.StringBuilder]::new(128)
        [void][E2E.LockWin]::GetClassNameW($h, $cls, 128)
        if ($cls.ToString() -eq 'Tauri Window') {
          $found.Add($h)
        }
      }
      return $true
    }
    [void][E2E.LockWin]::EnumWindows($cb, [IntPtr]::Zero)
    if ($found.Count -eq 0) { throw 'no visible lock window found' }
    foreach ($h in $found) {
      [void][E2E.LockWin]::PostMessageW($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)
    }`;
  execFileSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", script], {
    stdio: "inherit",
    timeout: 30_000,
  });
}

async function step(name: string, action: () => Promise<void>): Promise<void> {
  const started = Date.now();
  try {
    await action();
  } catch (error) {
    console.error(`✗ ${name}`);
    throw error;
  }
  console.log(`✓ ${name}（${((Date.now() - started) / 1000).toFixed(1)} 秒）`);
}

let exited = false;
try {
  await step("带 --hidden 启动后自动进入强制护眼并出现悬浮窗", async () => {
    await waitFor("悬浮窗自动出现", () => hasWindow("mini"), 30_000);
    await inWindow("main", async () => {
      await waitFor("状态为「强制专注中」", async () => (await text("#status")) === "强制专注中");
    });
  });

  await step("专注结束自动全屏锁屏，且 Alt+F4 无法关闭", async () => {
    await waitFor("锁屏窗口出现", () => hasWindow("lock"), 20_000);
    await waitFor("锁屏期间悬浮窗已隐藏", async () => !(await hasWindow("mini")));
    await inWindow("lock", async () => {
      await waitFor(
        "锁屏标题为「让眼睛休息一下」",
        async () => (await text("#lock-title")) === "让眼睛休息一下",
      );
      const dims = await session.execute<{
        innerWidth: number;
        innerHeight: number;
        screenWidth: number;
        screenHeight: number;
      }>(
        `return { innerWidth, innerHeight, screenWidth: screen.width, screenHeight: screen.height };`,
      );
      console.log(`  全屏锁屏：${JSON.stringify(dims)}`);
      if (dims.innerWidth < dims.screenWidth - 2 || dims.innerHeight < dims.screenHeight - 2) {
        throw new Error(`锁屏未覆盖整屏：${JSON.stringify(dims)}`);
      }
      await shot("10-lock-rest");
    });

    sendCloseToLock();
    await sleep(500);
    if (!(await hasWindow("lock"))) {
      throw new Error("发送 WM_CLOSE 后锁屏被意外关闭");
    }
  });

  await step("短按「紧急解锁」不解锁，长按 2 秒成功解锁并重计专注", async () => {
    await inWindow("lock", async () => {
      await session.execute(`
        const btn = document.getElementById("emergency-unlock");
        btn.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
      `);
      await sleep(400);
      await session.execute(`
        const btn = document.getElementById("emergency-unlock");
        btn.dispatchEvent(new PointerEvent("pointerup", { button: 0, bubbles: true }));
      `);
      await waitFor(
        "提示请持续按住 2 秒",
        async () => (await text("#hold-feedback")) === "请持续按住 2 秒以防误触",
      );
    });
    if (!(await hasWindow("lock"))) {
      throw new Error("短按紧急解锁就解开了锁屏");
    }

    await inWindow("lock", async () => {
      await session.execute(`
        const btn = document.getElementById("emergency-unlock");
        btn.dispatchEvent(new PointerEvent("pointerdown", { button: 0, bubbles: true }));
      `);
    });
    await waitFor("长按 2 秒后锁屏关闭", async () => !(await hasWindow("lock")), 8_000);
    await waitFor("解锁后悬浮窗恢复", () => hasWindow("mini"));
  });

  await step("休息结束后提示开始下一轮，点击开始即解锁", async () => {
    await waitFor("再次进入锁屏休息", () => hasWindow("lock"), 20_000);
    await inWindow("lock", async () => {
      await waitFor(
        "20 秒（测试 12 秒）休息结束",
        async () => (await text("#lock-title")) === "休息结束，是否开始下一轮？",
        25_000,
      );
      await shot("11-lock-finished");
      await press("#next-round");
    });
    await waitFor("点击「开始下一轮」后锁屏关闭", async () => !(await hasWindow("lock")));
    await waitFor("开始下一轮后悬浮窗恢复", () => hasWindow("mini"));
  });

  await step("休息结束后点击「关闭强制模式」解锁并退出程序", async () => {
    await waitFor("进入锁屏休息", () => hasWindow("lock"), 20_000);
    await inWindow("lock", async () => {
      await waitFor(
        "等待休息结束",
        async () => (await text("#lock-title")) === "休息结束，是否开始下一轮？",
        25_000,
      );
      await press("#disable-strict");
    });
    await waitFor("关闭强制模式后锁屏与悬浮窗均关闭", async () => {
      const open = await windows();
      return !open.has("lock") && !open.has("mini");
    });
    await inWindow("main", async () => {
      await waitFor("状态回到「准备专注」", async () => (await text("#status")) === "准备专注");
      const badgeHidden = await session.execute<boolean>(
        `return document.getElementById("strict-badge").hidden`,
      );
      if (!badgeHidden) throw new Error("关闭强制模式后徽章仍显示");
      await press("#open-settings");
      await sleep(400);
      // 清理开机自启动并退出
      await session.execute(`
        const auto = document.getElementById("opt-autostart");
        if (auto.checked) auto.click();
      `);
      await sleep(300);
      await press("#quit");
    });
    await waitFor(
      "程序退出",
      async () => {
        try {
          return (await session.handles()).length === 0;
        } catch {
          return true;
        }
      },
      15_000,
    );
    exited = true;
  });
} catch (error) {
  try {
    const open = await windows();
    console.error(`  失败时窗口：[${[...open.keys()].join(", ")}]`);
    if (open.has("main")) {
      await inWindow("main", async () => {
        const mainInfo = await session.execute<string>(
          `return JSON.stringify({
             status: document.getElementById("status")?.textContent,
             display: document.getElementById("time-display")?.textContent,
             meta: document.getElementById("meta")?.textContent,
             strict: document.getElementById("app")?.dataset.strict,
           })`,
        );
        console.error(`  main DOM：${mainInfo}`);
      });
    }
    if (open.has("lock")) {
      await inWindow("lock", async () => {
        const lockInfo = await session.execute<string>(
          `return JSON.stringify({
             title: document.getElementById("lock-title")?.textContent,
             timer: document.getElementById("lock-timer")?.textContent,
             label: document.getElementById("emergency-label")?.textContent,
             feedback: document.getElementById("hold-feedback")?.textContent,
             disabled: document.getElementById("emergency-unlock")?.disabled,
           })`,
        );
        console.error(`  lock DOM：${lockInfo}`);
        await shot("failure-strict");
      });
    } else {
      await shot("failure-strict");
    }
  } catch (diagErr) {
    console.error(`  诊断采集失败：${String(diagErr)}`);
  }
  console.error(error);
  process.exitCode = 1;
} finally {
  if (!exited) await session.delete().catch(() => undefined);
}

if (process.exitCode !== 1) console.log("强制护眼端到端测试全部通过");
