// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use std::borrow::Cow;
use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{Context, Result, anyhow};
use termcolor::{ColorChoice, StandardStream};

use crate::cmd::{write_err, write_info, write_prompt};
use crate::os;
use crate::protocol::devicectl;
use crate::protocol::{LaunchAction, LaunchProtocol};

pub const DEFAULT_SIMULATOR_DEVICE: &str = "booted";

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum DeviceKind {
    Simulator,
    Physical,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct IosApp {
    pub device_id: String,
    pub app_id: String,

    device_kind: RefCell<Option<DeviceKind>>,
}

impl IosApp {
    pub fn new(device_id: String, app_id: String) -> Self {
        Self {
            device_id,
            app_id,
            device_kind: RefCell::new(None),
        }
    }

    pub fn build_launch_cmd(&self, protocol: LaunchProtocol) -> Result<Command> {
        let mut args = Vec::<Cow<str>>::new();

        match self.get_device_kind()? {
            DeviceKind::Simulator => {
                args.extend(["simctl", "launch", &self.device_id, &self.app_id].map(Into::into));
            }

            DeviceKind::Physical => {
                args.extend(
                    [
                        "devicectl",
                        "device",
                        "process",
                        "launch",
                        "--device",
                        &self.device_id,
                        &self.app_id,
                    ]
                    .map(Into::into),
                );
            }
        }

        if protocol.has_actions() {
            args.extend(["--", "--nimbus-cli", "--version", "1"].map(Into::into));

            if protocol.reset_db {
                args.push("--reset-db".into());
            }

            if protocol.log_state {
                args.push("--log-state".into());
            }

            match protocol.action {
                Some(LaunchAction::SetExperiments(experiments)) => {
                    args.push("--experiments".into());
                    args.push(experiments.to_string().replace('\'', "&apos;").into());
                }

                Some(LaunchAction::EvalJexl(jexl_expression)) => {
                    assert_eq!(self.get_device_kind()?, DeviceKind::Simulator);

                    let escaped = jexl_expression.replace('\'', "&apos;");
                    args.push("--eval-jexl".into());
                    args.push(escaped.into());
                }

                None => {}
            }
        }

        let sh = format!(r#"xcrun {}"#, args.join(" \\\n        "));
        let mut stdout = StandardStream::stdout(ColorChoice::Auto);
        write_prompt(&mut stdout, &sh)?;

        let mut cmd = Self::xcrun();
        cmd.args(args.iter().map(AsRef::as_ref));
        Ok(cmd)
    }

    pub fn kill(&self) -> Result<bool> {
        match self.get_device_kind()? {
            DeviceKind::Simulator => {
                let _ = Self::xcrun()
                    .args(["simctl", "terminate", &self.device_id, &self.app_id])
                    .output()?;
                Ok(true)
            }

            DeviceKind::Physical => devicectl::kill(self).map(|_| true),
        }
    }

    pub fn reset_app(&self) -> Result<bool> {
        self.require_simulator("reset-app")?;

        Self::xcrun()
            .args([
                "simctl",
                "privacy",
                &self.device_id,
                "reset",
                "all",
                &self.app_id,
            ])
            .status()?;

        let data_dir = self.get_app_container("data")?;
        let groups = self.get_app_container("groups")?;

        let mut stdout = StandardStream::stdout(ColorChoice::Auto);
        write_info(&mut stdout, "Resetting the app")?;

        if !data_dir.is_empty() {
            write_prompt(&mut stdout, &format!("rm -Rf {}/* 2>/dev/null", data_dir))?;
            let _ = std::fs::remove_dir_all(&data_dir);
            let _ = std::fs::create_dir_all(&data_dir);
        }
        let lines = groups.split('\n');

        for line in lines {
            let words = line.splitn(2, '\t').collect::<Vec<_>>();
            if let [_, dir] = words.as_slice()
                && !dir.is_empty()
            {
                write_prompt(&mut stdout, &format!("rm -Rf {}/* 2>/dev/null", dir))?;
                let _ = std::fs::remove_dir_all(dir);
                let _ = std::fs::create_dir_all(dir);
            }
        }
        Ok(true)
    }

    pub fn tail_logs(&self, stream: &mut StandardStream) -> Result<bool> {
        self.require_simulator("tail-logs")?;

        write_prompt(
            stream,
            &format!("{} | xargs tail -f", self.get_log_file_command()),
        )?;
        let log_path = self.get_log_path()?;

        Ok(Command::new("tail")
            .arg("-f")
            .arg(&log_path)
            .spawn()?
            .wait()?
            .success())
    }

    pub fn capture_logs(&self, stream: &mut StandardStream, dest: &Path) -> Result<bool> {
        self.require_simulator("capture-logs")?;

        let log = self.get_log_path()?;
        write_prompt(
            stream,
            &format!(
                "{} | xargs -J %log_file% cp %log_file% {}",
                self.get_log_file_command(),
                dest.display(),
            ),
        )?;
        std::fs::copy(log, dest)?;
        Ok(true)
    }

    pub fn try_capture_jexl_result_logs(&self) -> Result<Vec<u8>> {
        assert_eq!(self.get_device_kind()?, DeviceKind::Simulator);

        Ok(Self::xcrun()
            .args([
                "simctl",
                "spawn",
                &self.device_id,
                "log",
                "show",
                "--predicate",
                "process == 'Client'",
                "--last",
                "10s",
                "--style",
                "compact",
            ])
            .output()?
            .stdout)
    }

    fn get_log_file_command(&self) -> String {
        format!(
            "find $(xcrun simctl get_app_container {0} {1} data) -name \\*.log",
            &self.device_id, &self.app_id
        )
    }

    fn get_app_container(&self, container: &str) -> Result<String> {
        assert_eq!(self.get_device_kind()?, DeviceKind::Simulator);

        // We need to get the app container directories, and delete them.
        let output = Self::xcrun()
            .args([
                "simctl",
                "get_app_container",
                &self.device_id,
                &self.app_id,
                container,
            ])
            .output()
            .context("Could not get an app-container from the simulator")?;

        Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
    }

    fn get_log_path(&self) -> Result<PathBuf> {
        let data = self.get_app_container("data")?;
        let mut files = glob::glob(&format!("{}/**/*.log", data))?;

        files
            .next()
            .transpose()?
            .context("Logs are not available before the app is started for the first time")
    }

    pub fn require_simulator(&self, command: &str) -> Result<()> {
        match self.get_device_kind()? {
            DeviceKind::Physical => {
                let mut stdout = StandardStream::stdout(ColorChoice::Auto);
                write_err(&mut stdout, command, "unsupported on physical devices")?;

                Err(anyhow!("Unsupported on physical devices"))
            }

            DeviceKind::Simulator => Ok(()),
        }
    }

    pub fn get_device_kind(&self) -> Result<DeviceKind> {
        if let Some(device_kind) = *self.device_kind.borrow() {
            return Ok(device_kind);
        }

        let device_kind = if os::is_macos_aarch64() {
            devicectl::query_device_kind(&self.device_id)?
        } else {
            let mut stdout = StandardStream::stdout(ColorChoice::Auto);
            write_info(
                &mut stdout,
                "Physical devices are only supported on arm64 macOS; assuming simulator",
            )?;
            DeviceKind::Simulator
        };

        self.device_kind.replace(Some(device_kind));

        Ok(device_kind)
    }

    pub fn xcrun() -> Command {
        let xcrun = std::env::var("XCRUN_PATH").unwrap_or_else(|_| "xcrun".to_string());
        Command::new(xcrun)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::protocol::helpers::*;

    fn assert_ios_command(protocol: LaunchProtocol, expected_args: &[&str]) -> Result<()> {
        let app = IosApp {
            app_id: PACKAGE_NAME.into(),
            device_id: DEVICE_ID.into(),
            device_kind: RefCell::new(Some(DeviceKind::Simulator)),
        };

        let cmd = app.build_launch_cmd(protocol)?;
        assert_command_args(&cmd, "xcrun", expected_args.iter().copied())?;

        Ok(())
    }

    #[test]
    fn test_ios_commands() -> Result<()> {
        assert_ios_command(
            LaunchProtocol::default(),
            &["simctl", "launch", DEVICE_ID, PACKAGE_NAME],
        )?;

        assert_ios_command(
            LaunchProtocol::default().resetting_db(true),
            &[
                "simctl",
                "launch",
                DEVICE_ID,
                PACKAGE_NAME,
                "--",
                "--nimbus-cli",
                "--version",
                "1",
                "--reset-db",
            ],
        )?;

        assert_ios_command(
            LaunchProtocol::default().logging_state(true),
            &[
                "simctl",
                "launch",
                DEVICE_ID,
                PACKAGE_NAME,
                "--",
                "--nimbus-cli",
                "--version",
                "1",
                "--log-state",
            ],
        )?;

        assert_ios_command(
            LaunchProtocol::evaluating_jexl("true"),
            &[
                "simctl",
                "launch",
                DEVICE_ID,
                PACKAGE_NAME,
                "--",
                "--nimbus-cli",
                "--version",
                "1",
                "--eval-jexl",
                "true",
            ],
        )?;

        assert_ios_command(
            LaunchProtocol::evaluating_jexl("'true'"),
            &[
                "simctl",
                "launch",
                DEVICE_ID,
                PACKAGE_NAME,
                "--",
                "--nimbus-cli",
                "--version",
                "1",
                "--eval-jexl",
                "&apos;true&apos;",
            ],
        )?;

        assert_ios_command(
            LaunchProtocol::setting_experiments(&empty_experiments()),
            &[
                "simctl",
                "launch",
                DEVICE_ID,
                PACKAGE_NAME,
                "--",
                "--nimbus-cli",
                "--version",
                "1",
                "--experiments",
                r#"{"data":[]}"#,
            ],
        )?;

        assert_ios_command(
            LaunchProtocol::setting_experiments(&experiments()),
            &[
                "simctl",
                "launch",
                DEVICE_ID,
                PACKAGE_NAME,
                "--",
                "--nimbus-cli",
                "--version",
                "1",
                "--experiments",
                r#"{"data":[{"slug":"foo&apos;s experiment"}]}"#,
            ],
        )?;

        assert_ios_command(
            LaunchProtocol::default()
                .resetting_db(true)
                .logging_state(true),
            &[
                "simctl",
                "launch",
                DEVICE_ID,
                PACKAGE_NAME,
                "--",
                "--nimbus-cli",
                "--version",
                "1",
                "--reset-db",
                "--log-state",
            ],
        )?;

        assert_ios_command(
            LaunchProtocol::setting_experiments(&empty_experiments())
                .resetting_db(true)
                .logging_state(true),
            &[
                "simctl",
                "launch",
                DEVICE_ID,
                PACKAGE_NAME,
                "--",
                "--nimbus-cli",
                "--version",
                "1",
                "--reset-db",
                "--log-state",
                "--experiments",
                r#"{"data":[]}"#,
            ],
        )?;

        Ok(())
    }
}
