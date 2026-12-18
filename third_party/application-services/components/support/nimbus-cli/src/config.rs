// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use std::collections::HashMap;
use std::fmt;
use std::path::PathBuf;
use std::sync::LazyLock;

use anyhow::{Context, Result, bail};
use clap::ValueEnum;
use maplit::hashmap;

use crate::NimbusApp;
use crate::cli::Cli;
use crate::protocol::ios::DEFAULT_SIMULATOR_DEVICE;
use crate::protocol::{AndroidApp, IosApp, LaunchableApp};

#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq, ValueEnum)]
#[allow(non_camel_case_types)]
pub enum App {
    Fenix,
    #[value(name = "firefox_ios")]
    FirefoxIos,
}

impl fmt::Display for App {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            Self::Fenix => "fenix",
            Self::FirefoxIos => "firefox_ios",
        })
    }
}

#[derive(Clone, Copy, Debug, Eq, Hash, PartialEq, ValueEnum)]
pub enum Channel {
    Developer,
    Nightly,
    Beta,
    Release,
}

impl fmt::Display for Channel {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str(match self {
            Self::Developer => "developer",
            Self::Nightly => "nightly",
            Self::Beta => "beta",
            Self::Release => "release",
        })
    }
}

struct ApplicationConfig {
    package_by_channel: HashMap<Channel, &'static str>,
}

static APPLICATIONS: LazyLock<HashMap<App, ApplicationConfig>> = LazyLock::new(|| {
    hashmap! {
        // Firefox for Android defines per channel deeplink schemes in the app/build.gradle.
        // e.g. https://github.com/mozilla-mobile/firefox-android/blob/5d18e7ffe2f3e4505ea815d584d20e66ad10f515/fenix/app/build.gradle#L154
        App::Fenix => ApplicationConfig {
            package_by_channel: hashmap! {
                Channel::Developer => "org.mozilla.fenix.debug",
                Channel::Nightly => "org.mozilla.fenix",
                Channel::Beta =>"org.mozilla.firefox_beta",
                Channel::Release => "org.mozilla.firefox",
            },
        },

        // Firefox for iOS uses MOZ_PUBLIC_URL_SCHEME, which is always
        // [`firefox`](https://github.com/mozilla-mobile/firefox-ios/blob/f1acc8a2232a736e65e235b811372ddbf3e802f8/Client/Configuration/Common.xcconfig#L24)
        // and MOZ_INTERNAL_URL_SCHEME which is different per channel.
        // e.g. https://github.com/mozilla-mobile/firefox-ios/blob/f1acc8a2232a736e65e235b811372ddbf3e802f8/Client/Configuration/Firefox.xcconfig#L12
        // From inspection of the code, there are no different uses for the internal vs
        // public, so very useful for launching the specific app on a phone where you
        // have multiple versions installed.
        App::FirefoxIos => ApplicationConfig {
            package_by_channel: hashmap! {
                Channel::Developer => "org.mozilla.ios.Fennec",
                Channel::Beta =>  "org.mozilla.ios.FirefoxBeta",
                Channel::Release =>  "org.mozilla.ios.Firefox",
            },
        }
    }
});

impl TryFrom<&Cli> for LaunchableApp {
    type Error = anyhow::Error;
    fn try_from(value: &Cli) -> Result<Self> {
        Self::try_from_app_channel_device(value.app, value.channel, value.device_id.as_deref())
    }
}

impl LaunchableApp {
    pub(crate) fn try_from_app_channel_device(
        app: Option<App>,
        channel: Option<Channel>,
        device_id: Option<&str>,
    ) -> Result<Self> {
        let (app, channel) = match (app, channel) {
            (None, None) => anyhow::bail!(
                "A value for --app and --channel must be specified. Supported apps are: fenix, firefox_ios"
            ),
            (None, _) => anyhow::bail!(
                "A value for --app must be specified. Supported apps are: fenix, firefox_ios"
            ),
            (_, None) => anyhow::bail!(
                "A value for --channel must be specified. Supported channels are: developer, nightly, beta and release"
            ),
            (Some(app), Some(channel)) => (app, channel),
        };

        let app_cfg = &(*APPLICATIONS)[&app];
        let Some(package) = app_cfg.package_by_channel.get(&channel).cloned() else {
            let supported_channels = app_cfg
                .package_by_channel
                .keys()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join(", ");
            bail!("Application {app} has no channel `{channel}'. Try one of {supported_channels}");
        };

        Ok(match app {
            App::Fenix => Self::Android(AndroidApp {
                device_id: device_id.map(Into::into),
                package_name: package.into(),
            }),

            App::FirefoxIos => Self::Ios(IosApp::new(
                device_id.unwrap_or(DEFAULT_SIMULATOR_DEVICE).into(),
                package.into(),
            )),
        })
    }
}

impl NimbusApp {
    pub(crate) fn ref_from_version(
        &self,
        version: &Option<String>,
        ref_: &String,
    ) -> Result<String> {
        let app_name = self
            .app_name()
            .context("Either an --app or a --manifest must be specified")?;

        if version.is_none() {
            return Ok(ref_.to_string());
        }

        let v = version.as_ref().unwrap();
        let v = match app_name.as_str() {
            "fenix" => bail!("mozilla-firefox does not have tagged versions, use --ref instead"),
            "firefox_ios" => v,
            _ => bail!("{app_name} is an unsuppoorted application"),
        };

        Ok(match app_name.as_str() {
            "fenix" => format!("releases_v{v}"),
            "firefox_ios" => format!("release/v{v}"),
            _ => bail!("{app_name} is an unsupported application"),
        })
    }

    pub(crate) fn github_repo<'a>(&self) -> Result<&'a str> {
        let app_name = self
            .app_name()
            .context("Either an --app or a --manifest must be specified")?;
        Ok(match app_name.as_str() {
            "fenix" => "mozilla-firefox/firefox",
            "firefox_ios" => "mozilla-mobile/firefox-ios",
            _ => bail!("{app_name} is an unsupported application"),
        })
    }

    pub(crate) fn manifest_location<'a>(&self) -> Result<&'a str> {
        let app_name = self
            .app_name()
            .context("Either an --app or a --manifest must be specified")?;
        Ok(match app_name.as_str() {
            "fenix" => "mobile/android/fenix/app/nimbus.fml.yaml",
            "firefox_ios" => "firefox-ios/nimbus.fml.yaml",
            _ => bail!("{app_name} is an unsupported application"),
        })
    }
}

pub(crate) fn rs_production_server() -> String {
    std::env::var("NIMBUS_URL")
        .unwrap_or_else(|_| "https://firefox.settings.services.mozilla.com".to_string())
}

pub(crate) fn rs_stage_server() -> String {
    std::env::var("NIMBUS_URL_STAGE")
        .unwrap_or_else(|_| "https://firefox.settings.services.allizom.org".to_string())
}

pub(crate) fn api_v6_production_server() -> String {
    std::env::var("NIMBUS_API_URL")
        .unwrap_or_else(|_| "https://experimenter.services.mozilla.com".to_string())
}

pub(crate) fn api_v6_stage_server() -> String {
    std::env::var("NIMBUS_API_URL_STAGE")
        .unwrap_or_else(|_| "https://stage.experimenter.nonprod.webservices.mozgcp.net".to_string())
}

pub(crate) fn manifest_cache_dir() -> Option<PathBuf> {
    match std::env::var("NIMBUS_MANIFEST_CACHE") {
        Ok(s) => {
            let cwd = std::env::current_dir().expect("Current Working Directory is not set");
            Some(cwd.join(s))
        }
        // We let the Nimbus FML define its own cache.
        _ => None,
    }
}
