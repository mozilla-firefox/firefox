# Any copyright is dedicated to the Public Domain.
# http://creativecommons.org/publicdomain/zero/1.0/

from fluent.migrate.helpers import transforms_from


def migrate(ctx):
    """Bug 2101867 - Migrate sitePermissions.properties to Fluent, part {index}."""

    source = "browser/chrome/browser/sitePermissions.properties"
    target = "browser/browser/sitePermissions.ftl"
    ctx.add_transforms(
        target,
        target,
        transforms_from(
            """
site-permissions-state-allowed = {COPY(from_path, "state.current.allowed")}
site-permissions-state-allowed-for-session = {COPY(from_path, "state.current.allowedForSession")}
site-permissions-state-allowed-temporarily = {COPY(from_path, "state.current.allowedTemporarily")}
site-permissions-state-blocked-temporarily = {COPY(from_path, "state.current.blockedTemporarily")}
site-permissions-state-blocked = {COPY(from_path, "state.current.blocked")}
site-permissions-state-always-ask = {COPY(from_path, "state.current.prompt")}
site-permissions-option-always-ask =
    .label = {COPY(from_path, "state.multichoice.alwaysAsk")}
site-permissions-option-allow =
    .label = {COPY(from_path, "state.multichoice.allow")}
site-permissions-option-allow-for-session =
    .label = {COPY(from_path, "state.multichoice.allowForSession")}
site-permissions-option-block =
    .label = {COPY(from_path, "state.multichoice.block")}
site-permissions-option-autoplay-block-audio =
    .label = {COPY(from_path, "state.multichoice.autoplayblock")}
site-permissions-option-autoplay-block-all =
    .label = {COPY(from_path, "state.multichoice.autoplayblockall")}
site-permissions-option-autoplay-allow-all =
    .label = {COPY(from_path, "state.multichoice.autoplayallow")}
site-permissions-option-clear-data-on-shutdown =
    .label = {COPY(from_path, "state.multichoice.clearDataOnShutdown")}
site-permissions-option-persist-data-on-shutdown =
    .label = {COPY(from_path, "state.multichoice.persistDataOnShutdown")}
site-permissions-name-autoplay = {COPY(from_path, "permission.autoplay.label")}
site-permissions-name-cookie = {COPY(from_path, "permission.cookie.label")}
site-permissions-name-desktop-notification = {COPY(from_path, "permission.desktop-notification3.label")}
site-permissions-name-camera = {COPY(from_path, "permission.camera.label")}
site-permissions-name-microphone = {COPY(from_path, "permission.microphone.label")}
site-permissions-name-screen = {COPY(from_path, "permission.screen.label")}
site-permissions-name-speaker = {COPY(from_path, "permission.speaker.label")}
site-permissions-name-install = {COPY(from_path, "permission.install.label")}
site-permissions-name-popup-only = {COPY(from_path, "permission.popup-only.label")}
site-permissions-name-popup-and-framebusting = {COPY(from_path, "permission.popup-and-framebusting.label")}
site-permissions-name-framebusting-only = {COPY(from_path, "permission.framebusting-only.label")}
site-permissions-name-geo = {COPY(from_path, "permission.geo.label")}
site-permissions-name-clipboard-read = {COPY(from_path, "permission.clipboard-read.label")}
site-permissions-name-localhost = {COPY(from_path, "permission.localhost.label")}
site-permissions-name-local-network = {COPY(from_path, "permission.local-network.label")}
site-permissions-name-xr = {COPY(from_path, "permission.xr.label")}
site-permissions-name-shortcuts = {COPY(from_path, "permission.shortcuts.label")}
site-permissions-name-focus-tab-by-prompt = {COPY(from_path, "permission.focus-tab-by-prompt.label")}
site-permissions-name-persistent-storage = {COPY(from_path, "permission.persistent-storage.label")}
site-permissions-name-persist-data-on-shutdown = {COPY(from_path, "permission.persist-data-on-shutdown.label")}
site-permissions-name-canvas = {COPY(from_path, "permission.canvas.label")}
site-permissions-name-midi = {COPY(from_path, "permission.midi.label")}
site-permissions-name-midi-sysex = {COPY(from_path, "permission.midi-sysex.label")}
site-permissions-name-serial = {COPY(from_path, "permission.serial.label")}
site-permissions-name-open-protocol-handler = {COPY(from_path, "permission.open-protocol-handler.label")}
site-permissions-name-register-protocol-handler = {COPY(from_path, "permission.register-protocol-handler.label")}
""",
            from_path=source,
        ),
    )
