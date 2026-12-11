#!/bin/bash
set -x -e -v

source ${GECKO_PATH}/taskcluster/scripts/misc/wr-macos-cross-build-setup.sh

export UPLOAD_DIR="${HOME}/artifacts"
mkdir -p "${UPLOAD_DIR}"

# Do a cross-build for cargo test run
pushd "${GECKO_PATH}/gfx/wr"
CARGOFLAGS="-vv --frozen --target=${TARGET_TRIPLE}" \
    CARGOTESTFLAGS="--no-run" \
    ci-scripts/macos-debug-tests.sh
# Package up the test binaries
cd "target/${TARGET_TRIPLE}"
mkdir -p cargo-test-binaries/debug/deps
# Cargo suffixes each test executable with its build directory's hash.
find debug/build -regextype posix-extended -mindepth 4 -maxdepth 4 \
    -type f -executable -regex 'debug/build/[^/]+/([[:xdigit:]]+)/out/[^/]+-\1' \
    -exec cp -t cargo-test-binaries/debug/deps {} +
if ! compgen -G 'cargo-test-binaries/debug/deps/*' > /dev/null; then
    echo "No Cargo test executables found under debug/build" >&2
    exit 1
fi
tar cjf cargo-test-binaries.tar.bz2 cargo-test-binaries
mv cargo-test-binaries.tar.bz2 "${UPLOAD_DIR}"
# Clean the build
cd "${GECKO_PATH}/gfx/wr"
rm -rf target
popd
