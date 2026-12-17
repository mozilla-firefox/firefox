FROM $DOCKER_IMAGE_PARENT
MAINTAINER Sylvestre Ledru <sledru@mozilla.com>

VOLUME /builds/worker/checkouts
VOLUME /builds/worker/workspace
VOLUME /builds/worker/tooltool-cache

# Development packages needed to build against the system libraries, as
# gcc-snapshot is used without a sysroot.
RUN apt-get update && \
    apt-get install \
      libasound2-dev \
      libdbus-glib-1-dev \
      libdrm-dev \
      libfontconfig-dev \
      libfreetype-dev \
      libgtk-3-dev \
      libpango1.0-dev \
      libpulse-dev \
      libx11-xcb-dev \
      libxt-dev \
      pkgconf

# gcc-snapshot comes from Debian experimental, which relies on unstable for
# its dependencies. Unstable has a low priority so that it is only used when
# needed. gcc-snapshot itself is installed when the build task runs, so that
# each build uses the latest snapshot.
RUN for s in unstable experimental; do \
      echo "deb http://deb.debian.org/debian/ $s main"; \
    done > /etc/apt/sources.list.d/debian-snapshot.list && \
    ( echo 'Package: *'; \
      echo 'Pin: release a=unstable'; \
      echo 'Pin-Priority: 100'; \
    ) > /etc/apt/preferences.d/debian-snapshot && \
    apt-get update
