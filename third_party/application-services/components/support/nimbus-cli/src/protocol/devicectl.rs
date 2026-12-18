// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use std::process::Stdio;
use std::str::FromStr;

use anyhow::{Context, Result, anyhow, bail};
use serde::Deserialize;
use termcolor::{ColorChoice, StandardStream};

use crate::cmd::write_err;
use crate::protocol::ios::{DEFAULT_SIMULATOR_DEVICE, DeviceKind, IosApp};

pub fn query_device_kind(device_id: &str) -> Result<DeviceKind> {
    const BOOT_STATE_BOOTED: &str = "booted";
    const REALITY_PHYSICAL: &str = "physical";
    const REALITY_SIMULATOR: &str = "simulator";

    if device_id == DEFAULT_SIMULATOR_DEVICE {
        // "booted" is a special device we can pass to simctl to interact
        // with the currently running simulator. However, `devicectl info`
        // won't resolve "booted" to a simulator and will instead return an
        // error.
        return Ok(DeviceKind::Simulator);
    }

    require_devicectl()?;

    let output = IosApp::xcrun()
        .args([
            "devicectl",
            "device",
            "info",
            "details",
            "-q",
            "-j",
            "-",
            "--device",
            device_id,
        ])
        .stderr(Stdio::null())
        .output()?;

    if !output.status.success() {
        report_devicectl_error(
            "devicectl",
            &format!("Could not query information about device {device_id}"),
            &output.stdout,
        )?;
    }

    let details = serde_json::from_slice::<DeviceCtlRsp<DeviceCtlDeviceDetails>>(&output.stdout)
        .with_context(|| {
            format!(
                "Could not get information about device {} from devicectl",
                device_id
            )
        })?
        .result;

    if details.device_properties.boot_state != BOOT_STATE_BOOTED {
        bail!("Device {} is not booted", device_id);
    }

    match details.hardware_properties.reality.as_str() {
        REALITY_PHYSICAL => Ok(DeviceKind::Physical),
        REALITY_SIMULATOR => Ok(DeviceKind::Simulator),
        _ => Err(anyhow!(
            "Unknown device reality {}",
            details.hardware_properties.reality
        )),
    }
}

pub fn kill(app: &IosApp) -> Result<()> {
    let application_path = query_application_path(app)?;
    let Some(pid) = query_process_id(app, &application_path)? else {
        return Ok(());
    };

    let output = IosApp::xcrun()
        .args([
            "devicectl",
            "device",
            "process",
            "terminate",
            "--device",
            &app.device_id,
            "--pid",
            &pid.to_string(),
            "-j",
            "-",
            "-q",
        ])
        .output()?;

    if !output.status.success() {
        report_devicectl_error(
            "open",
            &format!("Could not kill {} on device {}", app.app_id, app.device_id),
            &output.stdout,
        )?;
    }

    Ok(())
}

fn require_devicectl() -> Result<()> {
    const ERR_IS_DEVICECTL_INSTALLED: &str = "Could not query devicectl version: is it installed?";
    const ERR_PARSE: &str = "Could not parse devicectl version";

    let output = IosApp::xcrun()
        .args(["devicectl", "--version"])
        .output()
        .context(ERR_IS_DEVICECTL_INSTALLED)?;

    if !output.status.success() {
        bail!(ERR_IS_DEVICECTL_INSTALLED);
    }

    let output = String::from_utf8_lossy(&output.stdout);
    let Some((major, minor)) = output.trim().split_once('.') else {
        bail!(ERR_PARSE);
    };
    let (Ok(major), Ok(minor)) = (u32::from_str(major), u32::from_str(minor)) else {
        bail!(ERR_PARSE);
    };

    if (major, minor) < (651, 31) {
        bail!(
            "Your version of devicectl ({major}.{minor}) is too old; at least 651.31 is required"
        );
    }

    Ok(())
}

fn query_application_path(app: &IosApp) -> Result<String> {
    assert_eq!(app.get_device_kind()?, DeviceKind::Physical);

    let output = IosApp::xcrun()
        .args([
            "devicectl",
            "device",
            "info",
            "apps",
            "--device",
            &app.device_id,
            "--bundle-id",
            &app.app_id,
            "--include-default-apps",
            "-j",
            "-",
            "-q",
        ])
        .output()?;

    if !output.status.success() {
        report_devicectl_error(
            "kill",
            &format!(
                "Could not determine application path on device {}",
                app.device_id
            ),
            &output.stdout,
        )?;
    }

    let apps = serde_json::from_slice::<DeviceCtlRsp<DeviceCtlApplicationList>>(&output.stdout)
        .context("Could not parse application list")?
        .result
        .apps;

    if apps.is_empty() {
        bail!(
            "Could not find the application {} on device {}: is it installed?",
            app.app_id,
            app.device_id
        );
    } else if apps.len() > 1 {
        bail!(
            "Too many results ({}) for application {} on device {}: is it installed?",
            apps.len(),
            app.app_id,
            app.device_id
        );
    }

    Ok(format!("{}Client", apps[0].url))
}

fn query_process_id(app: &IosApp, executable: &str) -> Result<Option<u32>> {
    assert_eq!(app.get_device_kind()?, DeviceKind::Physical);

    let output = IosApp::xcrun()
        .args([
            "devicectl",
            "device",
            "info",
            "processes",
            "--device",
            &app.device_id,
            "-j",
            "-",
            "-q",
        ])
        .output()?;

    if !output.status.success() {
        report_devicectl_error(
            "open",
            &format!(
                "Could not determine process ID for {} on device {}",
                app.app_id, app.device_id
            ),
            &output.stdout,
        )?;
    }

    let rsp: DeviceCtlRsp<DeviceCtlProcessList> =
        serde_json::from_slice(&output.stdout).context("Could not parse process list")?;

    Ok(rsp
        .result
        .running_processes
        .iter()
        .find(|entry| entry.executable.as_deref() == Some(executable))
        .map(|entry| entry.process_identifier))
}

fn report_devicectl_error(title: &str, detail: &str, rsp: &[u8]) -> Result<()> {
    let mut stdout = StandardStream::stdout(ColorChoice::Auto);
    write_err(&mut stdout, title, detail)?;

    let json = serde_json::from_slice::<serde_json::Value>(rsp).with_context(|| {
        format!(
            "Failed to parse devicectl error: {}",
            String::from_utf8_lossy(rsp)
        )
    })?;
    let err = json
        .pointer("/error/userInfo/NSLocalizedDescription/string")
        .and_then(|v| v.as_str())
        .with_context(|| {
            format!(
                "Failed to parse devicectl error: {}",
                String::from_utf8_lossy(rsp)
            )
        })?;

    Err(anyhow!("devicectl error: {}", err))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCtlRsp<T> {
    result: T,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCtlDeviceDetails {
    device_properties: DeviceCtlDeviceProperties,
    hardware_properties: DeviceCtlHardwareProperties,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCtlDeviceProperties {
    boot_state: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCtlHardwareProperties {
    reality: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCtlApplicationList {
    apps: Vec<DeviceCtlApplicationInfo>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCtlApplicationInfo {
    url: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCtlProcessList {
    running_processes: Vec<DeviceCtlProcessInfo>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeviceCtlProcessInfo {
    executable: Option<String>,
    process_identifier: u32,
}
