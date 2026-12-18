// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use std::borrow::Cow;
use std::path::Path;
use std::process::Command;

use anyhow::{Result, bail};
use termcolor::{ColorChoice, StandardStream};

use crate::cmd::write_prompt;
use crate::protocol::{LaunchAction, LaunchProtocol};

#[cfg(target_os = "windows")]
const ADB: &str = "adb.exe";

#[cfg(not(target_os = "windows"))]
const ADB: &str = "adb";

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AndroidApp {
    pub device_id: Option<String>,
    pub package_name: String,
}

impl AndroidApp {
    pub fn build_launch_cmd(&self, protocol: LaunchProtocol) -> Result<Command> {
        let mut args = Vec::<Cow<str>>::new();

        if protocol.has_actions() {
            args.extend(["am", "broadcast"].map(Into::into));
            args.extend([
                "-p".into(),
                Cow::Borrowed(&*self.package_name),
                "-a".into(),
                "org.mozilla.fenix.NIMBUS_TOOLING".into(),
                "-f".into(),
                // android.content.Intent.FLAG_INCLUDE_STOPPED_PACKAGES
                "0x20".into(),
            ]);
            args.extend(["--esn", "nimbus-cli", "--ei", "version", "1"].map(Into::into));

            if protocol.reset_db {
                args.extend(["--ez", "reset-db", "true"].map(Into::into));
            }

            if protocol.log_state {
                args.extend(["--ez", "log-state", "true"].map(Into::into));
            }

            match protocol.action {
                Some(LaunchAction::SetExperiments(experiments)) => {
                    let escaped_json =
                        format!("'{}'", experiments.to_string().replace('\'', "&apos;"));
                    args.extend(["--es", "experiments"].map(Into::into));
                    args.push(escaped_json.into());
                }

                Some(LaunchAction::EvalJexl(expr)) => {
                    let escaped = format!("'{}'", expr.replace('\'', "&apos;"));
                    args.extend(["--es", "eval-jexl"].map(Into::into));
                    args.push(escaped.into());
                }

                None => {}
            }
        } else {
            args.extend(["am", "start"].map(Into::into));
            args.push("-n".into());
            args.push(format!("{}/.App", self.package_name).into());
            args.extend(
                [
                    "-a",
                    "android.intent.action.MAIN",
                    "-c",
                    "android.intent.category.LAUNCHER",
                ]
                .map(Into::into),
            );
        }

        let mut stdout = StandardStream::stdout(ColorChoice::Auto);
        write_prompt(
            &mut stdout,
            &format!("adb shell -- {}", args.join(" \\\n        ")),
        )?;

        let mut cmd = self.adb();
        cmd.args(["shell", "--"])
            .args(args.iter().map(AsRef::as_ref));

        Ok(cmd)
    }

    pub fn kill(&self) -> Result<bool> {
        Ok(self
            .adb()
            .args(["shell", "--", "am", "force-stop", &self.package_name])
            .spawn()?
            .wait()?
            .success())
    }

    pub fn reset_app(&self) -> Result<bool> {
        Ok(self
            .adb()
            .args(["shell", "--", "pm", "clear", &self.package_name])
            .spawn()?
            .wait()?
            .success())
    }

    pub fn tail_logs(&self, stream: &mut StandardStream) -> Result<bool> {
        let mut args = self.get_logcat_args();
        args.append(&mut vec!["-v", "color"]);
        write_prompt(stream, &format!("adb {}", args.join(" ")))?;
        Ok(self.adb().args(args).spawn()?.wait()?.success())
    }

    pub fn capture_logs(&self, stream: &mut StandardStream, dest: &Path) -> Result<bool> {
        let mut args = self.get_logcat_args();
        args.append(&mut vec!["-d"]);
        write_prompt(
            stream,
            &format!("adb {} > {}", args.join(" "), dest.display()),
        )?;
        let output = self.adb().args(args).output()?;
        std::fs::write(dest, String::from_utf8_lossy(&output.stdout).to_string())?;
        Ok(true)
    }

    pub fn try_capture_jexl_result_logs(&self) -> Result<Vec<u8>> {
        Ok(self
            .adb()
            .args([
                "logcat",
                // Dump logs to stdout and exit.
                "-d",
                // Silence the default log filter.
                "-s",
                // Dump only logs tagged NimbusTooling at INFO or higher.
                "NimbusTooling:I",
            ])
            .output()?
            .stdout)
    }

    pub fn clear_logs(&self) -> Result<()> {
        let output = self.adb().args(["logcat", "-c"]).output()?;

        if !output.status.success() {
            bail!("{}", String::from_utf8_lossy(&output.stderr));
        }

        Ok(())
    }

    fn get_logcat_args(&self) -> Vec<&'static str> {
        vec!["logcat", "-b", "main"]
    }

    fn adb(&self) -> Command {
        let adb = std::env::var("ADB_PATH").unwrap_or_else(|_| ADB.into());

        let mut cmd = Command::new(adb);
        if let Some(id) = &self.device_id {
            cmd.args(["-s", id]);
        }

        cmd
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use crate::protocol::helpers::*;

    #[cfg(target_os = "windows")]
    const ADB: &str = "adb.exe";

    #[cfg(not(target_os = "windows"))]
    const ADB: &str = "adb";

    fn assert_android_command(protocol: LaunchProtocol, expected_args: &[&str]) -> Result<()> {
        let app = AndroidApp {
            package_name: PACKAGE_NAME.into(),
            device_id: None,
        };

        let cmd = app.build_launch_cmd(protocol.clone())?;
        assert_command_args(
            &cmd,
            ADB,
            ["shell", "--"]
                .into_iter()
                .chain(expected_args.iter().copied()),
        )?;

        let app_with_serial = AndroidApp {
            package_name: PACKAGE_NAME.into(),
            device_id: Some(DEVICE_ID.into()),
        };

        let cmd_with_serial = app_with_serial.build_launch_cmd(protocol)?;
        assert_command_args(
            &cmd_with_serial,
            ADB,
            ["-s", DEVICE_ID, "shell", "--"]
                .into_iter()
                .chain(expected_args.iter().copied()),
        )?;

        Ok(())
    }

    #[test]
    fn test_android_commands() -> Result<()> {
        assert_android_command(
            LaunchProtocol::default(),
            &[
                "am",
                "start",
                "-n",
                "package.name/.App",
                "-a",
                "android.intent.action.MAIN",
                "-c",
                "android.intent.category.LAUNCHER",
            ],
        )?;

        assert_android_command(
            LaunchProtocol::default().resetting_db(true),
            &[
                "am",
                "broadcast",
                "-p",
                "package.name",
                "-a",
                "org.mozilla.fenix.NIMBUS_TOOLING",
                "-f",
                "0x20",
                "--esn",
                "nimbus-cli",
                "--ei",
                "version",
                "1",
                "--ez",
                "reset-db",
                "true",
            ],
        )?;

        assert_android_command(
            LaunchProtocol::default().logging_state(true),
            &[
                "am",
                "broadcast",
                "-p",
                "package.name",
                "-a",
                "org.mozilla.fenix.NIMBUS_TOOLING",
                "-f",
                "0x20",
                "--esn",
                "nimbus-cli",
                "--ei",
                "version",
                "1",
                "--ez",
                "log-state",
                "true",
            ],
        )?;

        assert_android_command(
            LaunchProtocol::evaluating_jexl("true"),
            &[
                "am",
                "broadcast",
                "-p",
                "package.name",
                "-a",
                "org.mozilla.fenix.NIMBUS_TOOLING",
                "-f",
                "0x20",
                "--esn",
                "nimbus-cli",
                "--ei",
                "version",
                "1",
                "--es",
                "eval-jexl",
                "'true'",
            ],
        )?;

        assert_android_command(
            LaunchProtocol::evaluating_jexl("'true'"),
            &[
                "am",
                "broadcast",
                "-p",
                "package.name",
                "-a",
                "org.mozilla.fenix.NIMBUS_TOOLING",
                "-f",
                "0x20",
                "--esn",
                "nimbus-cli",
                "--ei",
                "version",
                "1",
                "--es",
                "eval-jexl",
                "'&apos;true&apos;'",
            ],
        )?;

        assert_android_command(
            LaunchProtocol::setting_experiments(&empty_experiments()),
            &[
                "am",
                "broadcast",
                "-p",
                "package.name",
                "-a",
                "org.mozilla.fenix.NIMBUS_TOOLING",
                "-f",
                "0x20",
                "--esn",
                "nimbus-cli",
                "--ei",
                "version",
                "1",
                "--es",
                "experiments",
                r#"'{"data":[]}'"#,
            ],
        )?;

        assert_android_command(
            LaunchProtocol::setting_experiments(&experiments()),
            &[
                "am",
                "broadcast",
                "-p",
                "package.name",
                "-a",
                "org.mozilla.fenix.NIMBUS_TOOLING",
                "-f",
                "0x20",
                "--esn",
                "nimbus-cli",
                "--ei",
                "version",
                "1",
                "--es",
                "experiments",
                r#"'{"data":[{"slug":"foo&apos;s experiment"}]}'"#,
            ],
        )?;

        assert_android_command(
            LaunchProtocol::default()
                .resetting_db(true)
                .logging_state(true),
            &[
                "am",
                "broadcast",
                "-p",
                "package.name",
                "-a",
                "org.mozilla.fenix.NIMBUS_TOOLING",
                "-f",
                "0x20",
                "--esn",
                "nimbus-cli",
                "--ei",
                "version",
                "1",
                "--ez",
                "reset-db",
                "true",
                "--ez",
                "log-state",
                "true",
            ],
        )?;

        assert_android_command(
            LaunchProtocol::setting_experiments(&empty_experiments())
                .resetting_db(true)
                .logging_state(true),
            &[
                "am",
                "broadcast",
                "-p",
                "package.name",
                "-a",
                "org.mozilla.fenix.NIMBUS_TOOLING",
                "-f",
                "0x20",
                "--esn",
                "nimbus-cli",
                "--ei",
                "version",
                "1",
                "--ez",
                "reset-db",
                "true",
                "--ez",
                "log-state",
                "true",
                "--es",
                "experiments",
                r#"'{"data":[]}'"#,
            ],
        )?;

        Ok(())
    }
}
