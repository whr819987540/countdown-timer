//! Windows 会话锁屏 / 解锁与休眠监控，供强制护眼模式自动启停使用。
//!
//! 原理：
//! - 查询当前是否已锁屏：调用 `WTSQuerySessionInformationW(WTSSessionInfoEx)`，
//!   在 Windows 10/11 上 `SessionFlags == WTS_SESSIONSTATE_LOCK`（或会话已断开）表示锁屏；
//! - 实时监听：在独立的后台线程上创建一个不可见的顶层窗口（不用 `HWND_MESSAGE`，
//!   因为纯消息窗口收不到广播消息 `WM_POWERBROADCAST`），向系统注册会话通知，
//!   收到锁屏 / 休眠 / 解锁 / 唤醒事件后通知 [`crate::service`]。

use tauri::AppHandle;

#[cfg(windows)]
mod imp {
    use std::mem::size_of;
    use std::ptr;
    use std::thread;

    use tauri::AppHandle;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::System::RemoteDesktop::{
        WTSDisconnected, WTSFreeMemory, WTSQuerySessionInformationW,
        WTSRegisterSessionNotification, WTSSessionInfoEx, WTSUnRegisterSessionNotification,
        NOTIFY_FOR_THIS_SESSION, WTSINFOEXW, WTS_CURRENT_SERVER_HANDLE, WTS_CURRENT_SESSION,
        WTS_SESSIONSTATE_LOCK,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetMessageW,
        GetWindowLongPtrW, RegisterClassW, SetWindowLongPtrW, TranslateMessage, GWLP_USERDATA, MSG,
        PBT_APMRESUMEAUTOMATIC, PBT_APMRESUMESUSPEND, PBT_APMSUSPEND, WM_POWERBROADCAST,
        WM_WTSSESSION_CHANGE, WNDCLASSW, WTS_CONSOLE_CONNECT, WTS_CONSOLE_DISCONNECT,
        WTS_REMOTE_CONNECT, WTS_REMOTE_DISCONNECT, WTS_SESSION_LOCK, WTS_SESSION_UNLOCK,
    };

    use crate::service;

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(Some(0)).collect()
    }

    /// 判断当前 Windows 会话是否处于锁屏或断开状态。查询失败或未知状态时返回 `false`，避免误拦截计时。
    pub fn is_locked() -> bool {
        let mut buffer: *mut u16 = ptr::null_mut();
        let mut bytes: u32 = 0;
        // SAFETY: 传入系统常量和栈上输出指针；调用成功后需用 WTSFreeMemory 释放 buffer
        let ok = unsafe {
            WTSQuerySessionInformationW(
                WTS_CURRENT_SERVER_HANDLE,
                WTS_CURRENT_SESSION,
                WTSSessionInfoEx,
                &mut buffer,
                &mut bytes,
            )
        };
        if ok == 0 || buffer.is_null() {
            return false;
        }
        let locked = if (bytes as usize) >= size_of::<WTSINFOEXW>() {
            // SAFETY: 系统保证了 buffer 指向有效且长度不少于 WTSINFOEXW 的内存
            let info = unsafe { ptr::read_unaligned(buffer.cast::<WTSINFOEXW>()) };
            if info.Level == 1 {
                // SAFETY: Level == 1 对应 union 的 WTSInfoExLevel1 分支
                let level1 = unsafe { info.Data.WTSInfoExLevel1 };
                level1.SessionFlags == WTS_SESSIONSTATE_LOCK as i32
                    || level1.SessionState == WTSDisconnected
            } else {
                false
            }
        } else {
            false
        };
        // SAFETY: buffer 由 WTSQuerySessionInformationW 分配且非空
        unsafe { WTSFreeMemory(buffer.cast()) };
        locked
    }

    pub fn spawn_monitor(app: AppHandle) -> std::io::Result<()> {
        thread::Builder::new()
            .name("session-monitor".into())
            .spawn(move || run_monitor(app))
            .map(drop)
    }

    fn run_monitor(app: AppHandle) {
        let class_name = wide("CountdownTimerSessionMonitor");
        // SAFETY: 传入空指针获取当前可执行文件的模块句柄
        let hinstance = unsafe { GetModuleHandleW(ptr::null()) };
        let wc = WNDCLASSW {
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinstance,
            lpszClassName: class_name.as_ptr(),
            ..Default::default()
        };
        // SAFETY: wc 指向有效结构体，class_name 在注册完成前保持存活
        let atom = unsafe { RegisterClassW(&wc) };
        if atom == 0 {
            eprintln!("注册会话监控窗口类失败");
            return;
        }
        // 不可见的顶层窗口（不传 WS_VISIBLE、不用 HWND_MESSAGE），这样才能同时收到 WTS 与电源广播消息
        // SAFETY: 类名与模块句柄有效，窗口不显示，不传入额外参数
        let hwnd = unsafe {
            CreateWindowExW(
                0,
                class_name.as_ptr(),
                class_name.as_ptr(),
                0,
                0,
                0,
                0,
                0,
                ptr::null_mut(),
                ptr::null_mut(),
                hinstance,
                ptr::null(),
            )
        };
        if hwnd.is_null() {
            eprintln!("创建会话监控窗口失败");
            return;
        }

        let app_ptr = Box::into_raw(Box::new(app));
        // SAFETY: hwnd 有效且只在本线程访问，app_ptr 在窗口销毁前一直有效
        unsafe { SetWindowLongPtrW(hwnd, GWLP_USERDATA, app_ptr as isize) };

        // SAFETY: hwnd 是当前线程创建的有效窗口
        let registered = unsafe { WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION) };
        if registered == 0 {
            eprintln!("注册系统锁屏通知失败");
        }

        let mut msg = MSG::default();
        // SAFETY: msg 指向栈上有效结构，循环直到收到 WM_QUIT 或错误
        while unsafe { GetMessageW(&mut msg, ptr::null_mut(), 0, 0) } > 0 {
            // SAFETY: msg 由 GetMessageW 填充
            unsafe {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        }

        if registered != 0 {
            // SAFETY: 释放前面注册的会话通知
            unsafe { WTSUnRegisterSessionNotification(hwnd) };
        }
        // SAFETY: 清空 userdata 再销毁窗口并释放 Box，防止回调期间悬垂访问
        unsafe {
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
            DestroyWindow(hwnd);
            drop(Box::from_raw(app_ptr));
        }
    }

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        // SAFETY: GWLP_USERDATA 在窗口创建后写入有效 Box<AppHandle> 指针，销毁前清零
        let app_ptr = unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) } as *const AppHandle;
        if let Some(app) = unsafe { app_ptr.as_ref() } {
            match msg {
                WM_WTSSESSION_CHANGE => match wparam as u32 {
                    WTS_SESSION_LOCK | WTS_CONSOLE_DISCONNECT | WTS_REMOTE_DISCONNECT => {
                        service::on_session_locked(app);
                    }
                    WTS_SESSION_UNLOCK | WTS_CONSOLE_CONNECT | WTS_REMOTE_CONNECT => {
                        service::on_session_unlocked(app);
                    }
                    _ => {}
                },
                WM_POWERBROADCAST => match wparam as u32 {
                    PBT_APMSUSPEND => service::on_session_locked(app),
                    PBT_APMRESUMEAUTOMATIC | PBT_APMRESUMESUSPEND if !is_locked() => {
                        service::on_session_unlocked(app);
                    }
                    _ => {}
                },
                _ => {}
            }
        }
        // SAFETY: 交由系统默认窗口过程处理其余消息
        unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
    }
}

#[cfg(not(windows))]
mod imp {
    use tauri::AppHandle;

    pub fn is_locked() -> bool {
        false
    }

    pub fn spawn_monitor(_app: AppHandle) -> std::io::Result<()> {
        Ok(())
    }
}

pub fn is_locked() -> bool {
    imp::is_locked()
}

pub fn spawn_monitor(app: AppHandle) -> std::io::Result<()> {
    imp::spawn_monitor(app)
}
