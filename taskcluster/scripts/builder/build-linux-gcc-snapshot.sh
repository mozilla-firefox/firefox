#!/bin/bash
# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

# Install the latest gcc-snapshot from the repositories configured in the
# gcc-snapshot-build docker image, then run the regular build.

set -x -e

apt-get update
apt-get install -t experimental gcc-snapshot
/usr/lib/gcc-snapshot/bin/gcc --version

exec "$GECKO_PATH/taskcluster/scripts/builder/build-linux.sh"
