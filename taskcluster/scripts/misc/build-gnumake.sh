#!/bin/bash
set -x -e -v

export PATH="$MOZ_FETCHES_DIR/clang/bin:$PATH"

case "$1" in
x86_64-unknown-linux-gnu)
    CC="clang --sysroot=$MOZ_FETCHES_DIR/sysroot-x86_64-linux-gnu"
    ;;
aarch64-unknown-linux-gnu)
    TARGET=$1
    CC="clang --target=$TARGET --sysroot=$MOZ_FETCHES_DIR/sysroot-aarch64-linux-gnu"
    ;;
*-apple-darwin)
    TARGET=$1
    MACOS_TARGET=$TARGET
    . $GECKO_PATH/taskcluster/scripts/misc/macos-setup.sh
    CC="$MACOS_CC $MACOS_CFLAGS"
    ;;
esac

cd $MOZ_FETCHES_DIR/make
# --disable-nls builds make without message translations, and --without-guile
# builds it without GNU Guile scripting support.
./configure CC="$CC" AR=llvm-ar RANLIB=llvm-ranlib LDFLAGS=-fuse-ld=lld \
    --disable-nls --without-guile ${TARGET:+--host=$TARGET}
make -j$(nproc)

mkdir mozmake
cp make mozmake/gmake

tar -acvf mozmake.tar.zst mozmake
mkdir -p $UPLOAD_DIR
cp mozmake.tar.zst $UPLOAD_DIR
