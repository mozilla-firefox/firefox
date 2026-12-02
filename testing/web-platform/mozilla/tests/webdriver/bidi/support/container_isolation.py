import pytest

# Restrict the WebDriver BiDi session to a dedicated container.
container_isolation = pytest.mark.capabilities({
    "moz:firefoxOptions": {
        "prefs": {
            "remote.experimental.dynamicstart.containerisolation.enabled": True,
            # Forces container restriction even for regular sessions.
            # Allows testing container isolation without dynamic sessions.
            "remote.experimental.dynamicstart.force-container": True,
        }
    }
})
