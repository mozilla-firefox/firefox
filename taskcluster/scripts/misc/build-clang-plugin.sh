#!/bin/sh
set -x -e -v

# This script is for building the clang plugin for the target given as
# argument, against the clang toolchain for that target. That toolchain is in
# $MOZ_FETCHES_DIR/target-clang/clang when cross-compiling, and is the one in
# $MOZ_FETCHES_DIR/clang otherwise.

target=$1

if [ -d "$MOZ_FETCHES_DIR/target-clang" ]; then
  clang=$MOZ_FETCHES_DIR/target-clang/clang
else
  clang=$MOZ_FETCHES_DIR/clang
fi

EXTRA_CMAKE_FLAGS="-DLLVM_DIR=$clang/lib/cmake/llvm"

# build-llvm-common.sh only sets the linker flags for executables and shared
# libraries, and the plugin is a module.
case "$target" in
*-linux-gnu)
  # The mozsearch indexer doesn't build for other targets, and Searchfox only
  # uses the plugin built for Linux.
  EXTRA_CMAKE_FLAGS="$EXTRA_CMAKE_FLAGS -DENABLE_MOZSEARCH_PLUGIN=ON -DCMAKE_MODULE_LINKER_FLAGS=-fuse-ld=lld"
  ;;
*-apple-darwin)
  EXTRA_CMAKE_FLAGS="$EXTRA_CMAKE_FLAGS -DCMAKE_MODULE_LINKER_FLAGS=-fuse-ld=lld -DCMAKE_INSTALL_NAME_TOOL=$MOZ_FETCHES_DIR/clang/bin/llvm-install-name-tool"
  ;;
esac

export EXTRA_CMAKE_FLAGS
exec $(dirname $0)/build-llvm-common.sh $GECKO_PATH/build/clang-plugin install "$target"
