//! 用户设置：保存在应用配置目录下的 `settings.json`。

use std::fs;
use std::io;
use std::path::Path;
use std::time::Duration;

use serde::{Deserialize, Serialize};

use crate::timer::{self, Mode};

const DEFAULT_DURATION_MS: u64 = 25 * 60 * 1000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// 上一次开始倒计时使用的时长（毫秒），下次启动时恢复
    pub duration_ms: u64,
    /// 上一次选择的计时模式，下次启动时恢复
    pub mode: Mode,
    /// 倒计时结束时播放系统闹钟提示音
    pub sound: bool,
    /// 关闭主窗口时隐藏到托盘，而不是退出程序
    pub close_to_tray: bool,
    /// 定期检查新版本（只提示，不自动安装）
    pub auto_update: bool,
    /// 开始计时后把主窗口缩为置顶的悬浮窗
    pub mini_on_start: bool,
    /// 悬浮窗上次所在位置（物理像素），下次打开时沿用
    pub mini_position: Option<(i32, i32)>,
    /// 强制护眼模式：开机且未锁屏时自动进入 20-20-20，专注结束全屏锁屏休息 20 秒
    pub strict_eye_care: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            duration_ms: DEFAULT_DURATION_MS,
            mode: Mode::Normal,
            sound: true,
            close_to_tray: true,
            auto_update: true,
            mini_on_start: true,
            mini_position: None,
            strict_eye_care: false,
        }
    }
}

impl Settings {
    /// 读取设置；文件不存在或内容损坏时使用默认值，不让配置问题阻止程序启动。
    pub fn load(path: &Path) -> Self {
        let mut settings: Self = fs::read_to_string(path)
            .ok()
            .and_then(|text| serde_json::from_str(&text).ok())
            .unwrap_or_default();
        if timer::validate_duration(settings.duration()).is_err() {
            settings.duration_ms = DEFAULT_DURATION_MS;
        }
        settings
    }

    /// 先写临时文件再重命名，避免写到一半断电导致文件损坏。
    pub fn save(&self, path: &Path) -> io::Result<()> {
        if let Some(dir) = path.parent() {
            fs::create_dir_all(dir)?;
        }
        let tmp = path.with_extension("json.tmp");
        let text = serde_json::to_string_pretty(self).map_err(io::Error::other)?;
        fs::write(&tmp, text)?;
        fs::rename(&tmp, path)
    }

    pub fn duration(&self) -> Duration {
        Duration::from_millis(self.duration_ms)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> std::path::PathBuf {
        std::env::temp_dir()
            .join(format!("countdown-timer-test-{}", std::process::id()))
            .join(name)
    }

    #[test]
    fn missing_file_gives_defaults() {
        let settings = Settings::load(&temp_path("missing.json"));
        assert_eq!(settings, Settings::default());
    }

    #[test]
    fn round_trips_through_disk() {
        let path = temp_path("roundtrip.json");
        let settings = Settings {
            duration_ms: 90_000,
            mode: Mode::EyeCare,
            sound: false,
            close_to_tray: false,
            auto_update: false,
            mini_on_start: false,
            mini_position: Some((-1200, 40)),
            strict_eye_care: true,
        };
        settings.save(&path).unwrap();
        assert_eq!(Settings::load(&path), settings);
        fs::remove_file(path).unwrap();
    }

    #[test]
    fn repairs_invalid_or_partial_content() {
        let path = temp_path("partial.json");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, r#"{ "durationMs": 0, "sound": false }"#).unwrap();
        let settings = Settings::load(&path);
        assert_eq!(settings.duration_ms, DEFAULT_DURATION_MS);
        assert_eq!(settings.mode, Mode::Normal);
        assert!(!settings.sound);
        assert!(settings.close_to_tray);
        assert!(settings.auto_update);
        assert!(settings.mini_on_start);
        assert_eq!(settings.mini_position, None);
        assert!(!settings.strict_eye_care);

        fs::write(&path, "not json").unwrap();
        assert_eq!(Settings::load(&path), Settings::default());
        fs::remove_file(path).unwrap();
    }
}
