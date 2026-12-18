// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use std::process::Command;

use anyhow::Result;
use serde_json::json;

pub const PACKAGE_NAME: &str = "package.name";
pub const DEVICE_ID: &str = "DEVICE_ID";

pub fn empty_experiments() -> serde_json::Value {
    json!({ "data": [] })
}

pub fn experiments() -> serde_json::Value {
    json!({
        "data": [
            {
                "slug": "foo's experiment",
            },
        ],
    })
}

pub fn assert_command_args<'a>(
    cmd: &Command,
    expected_program: &str,
    expected_args: impl Iterator<Item = &'a str>,
) -> Result<()> {
    assert_eq!(cmd.get_program().to_str().unwrap(), expected_program);

    assert_eq!(
        cmd.get_args()
            .map(|s| s.to_str().unwrap())
            .collect::<Vec<&str>>(),
        expected_args.collect::<Vec<&str>>()
    );

    Ok(())
}
