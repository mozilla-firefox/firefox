# This Source Code Form is subject to the terms of the Mozilla Public
# License, v. 2.0. If a copy of the MPL was not distributed with this
# file, You can obtain one at http://mozilla.org/MPL/2.0/.

"""Drive Firefox's AI features from Python.

``mozai`` hands Python code a live Firefox and a set of commands for driving the
AI features inside it. This makes it easy for the Python ecosystem, which has
rich ML tooling, to integrate with the Gecko AI Runtime.

Requires Nightly or a local build. Other channels do not ship the driver.

See ``browser/components/ai/driver/python/README.md`` for installing it and a
usage example.
"""

from __future__ import annotations

import logging
import subprocess
from importlib import resources
from pathlib import Path
from typing import Any

from selenium import webdriver
from selenium.common.exceptions import NoSuchWindowException

__all__ = ["AIDriver", "Conversation", "DriverVersionError", "Tab"]

logger = logging.getLogger("mozai")

# Bumped in lockstep with AI_DRIVER_API_VERSION in the in-tree AIDriver.sys.mjs. A build
# reporting a different major version has removed or reshaped commands this client calls.
SUPPORTED_API_VERSION = 1


class DriverVersionError(RuntimeError):
    """The Firefox build speaks a different driver API version than this package."""


def _load_bootstrap_js() -> str:
    """Return the contents of bootstrap.js bundled with the package."""
    return resources.files(__package__).joinpath("bootstrap.js").read_text()


class AIDriver:
    """High-level helper for driving Firefox's AI features via Selenium."""

    driver: webdriver.Firefox
    bootstrap_js: str

    def __init__(
        self,
        headless: bool = False,
        firefox_bin: Path | None = None,
        log_firefox: bool = False,
        prefs: dict[str, Any] | None = None,
        check_version: bool = True,
    ) -> None:
        if not logger.handlers:
            logging.basicConfig(level=logging.INFO, format="[%(name)s] %(message)s")
        logger.setLevel(logging.INFO)

        self.driver = AIDriver.setup_driver(headless, firefox_bin, log_firefox, prefs)
        self.bootstrap_js = _load_bootstrap_js()
        self._commands: set[str] | None = None
        self._home_window_handle = self.driver.current_window_handle
        self._home_tab: Tab | None = None

        if check_version:
            self._check_version()

    @staticmethod
    def setup_driver(
        headless: bool,
        firefox_bin: Path | None,
        log_firefox: bool,
        prefs: dict[str, Any] | None = None,
    ) -> webdriver.Firefox:
        options = webdriver.FirefoxOptions()
        if headless:
            options.add_argument("-headless")

        if firefox_bin:
            if not firefox_bin.exists():
                raise FileNotFoundError(f"Firefox binary not found: {firefox_bin}")
            options.binary_location = str(firefox_bin)

        service_args = ["--allow-system-access"]
        if log_firefox:
            service_args.append("--log-no-truncate")
        service = webdriver.FirefoxService(
            log_output=subprocess.STDOUT if log_firefox else None,
            service_args=service_args,
        )

        defaults = {
            "browser.ml.enable": True,
            "browser.ml.logLevel": "All",
            "browser.smartwindow.enabled": True,
        }
        if prefs:
            defaults.update(prefs)

        for pref, value in defaults.items():
            options.set_preference(pref, value)

        return webdriver.Firefox(options=options, service=service)

    def _check_version(self) -> None:
        """Fail early and legibly when the build's command surface has moved."""
        described = self.describe()
        api_version = described["apiVersion"]
        self._commands = set(described["commands"])

        if api_version != SUPPORTED_API_VERSION:
            raise DriverVersionError(
                f"This Firefox build uses AI driver API version {api_version}, but "
                f"mozai supports version {SUPPORTED_API_VERSION}. Update Firefox if it "
                "is older than this package, or `pip install -U mozai` if it is newer."
            )

    def _send(self, command: str, *args: Any) -> Any:
        """Forward a command to the in-tree binding layer."""
        if self._commands is not None and command not in self._commands:
            raise DriverVersionError(
                f"This Firefox build does not support {command!r}. It supports: "
                f"{', '.join(sorted(self._commands))}."
            )

        with self.driver.context(self.driver.CONTEXT_CHROME):
            response = self.driver.execute_async_script(
                self.bootstrap_js, command, *args
            )

        response_name = response and response.get("name")
        if response_name == "success":
            return response["result"]

        if response_name == "error":
            error_details = response.get("error") or {}
            message = error_details.get("message") or response.get("error")
            raise RuntimeError(f"{command} failed: {message}")

        raise RuntimeError(f"{command} failed with no response: {response}")

    def _send_after_navigation(self, url: str, command: str, *args: Any) -> Any:
        logger.info("Loading page for %s -> %s", command, url)
        self.driver.get(url)
        self._send("wait_for_page_ready")
        return self._send(command, *args)

    def describe(self) -> dict[str, Any]:
        """Return the build's ``{apiVersion, commands}``, bypassing the command check."""
        with self.driver.context(self.driver.CONTEXT_CHROME):
            response = self.driver.execute_async_script(self.bootstrap_js, "describe")
        if not response or response.get("name") != "success":
            error_details = (response or {}).get("error") or {}
            raise RuntimeError(
                f"describe failed: {error_details.get('message') or response}"
            )
        return response["result"]

    def supports(self, command: str) -> bool:
        """Whether the build this driver is attached to exposes ``command``."""
        if self._commands is None:
            self._commands = set(self.describe()["commands"])
        return command in self._commands

    def get_page_text(
        self, url: str, options: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        """Navigate to a page and extract its text with the PageExtractor."""
        return self._send_after_navigation(url, "get_page_text", options or {})

    def get_page_metadata(self, url: str) -> dict[str, Any]:
        """Navigate to a page and return its PageExtractor metadata."""
        return self._send_after_navigation(url, "get_page_metadata")

    def get_headless_page_text(
        self,
        url: str,
        options: dict[str, Any] | None = None,
        anonymous_fetch: bool = False,
    ) -> dict[str, Any]:
        """Extract text from a page loaded in a hidden browser."""
        return self._send("get_headless_page_text", url, options or {}, anonymous_fetch)

    def login_fxa(self, email: str, uid: str, session_token: str) -> dict[str, Any]:
        """Login to an existing Firefox Account using a session token."""
        return self._send("login_fxa", email, uid, session_token)

    def open_tab(self, url: str) -> Tab:
        """Open a new tab, navigate it to ``url``, and make it the active tab.
        On failure, closes the tab and switches back to the previous one, so
        a failed open never leaves a stray tab behind."""
        self.driver.switch_to.new_window("tab")
        handle = self.driver.current_window_handle
        try:
            logger.info("Loading page in new tab -> %s", url)
            self.driver.get(url)
            self._send("wait_for_page_ready")
        except Exception:
            self.driver.close()
            self.driver.switch_to.window(self._home_window_handle)
            raise
        return Tab(self, handle)

    @property
    def home_tab(self) -> Tab:
        """The tab Firefox started with, as a Tab. Its close() is a no-op:
        that window has to outlive the session."""
        if self._home_tab is None:
            self._home_tab = Tab(self, self._home_window_handle, closable=False)
        return self._home_tab

    def open_sidebar(self) -> dict[str, Any]:
        """Open the real Smart Window sidebar on the current tab."""
        return self._send("open_sidebar")

    def submit_chat_turn(self, text: str) -> dict[str, Any]:
        """Submit a real chat turn through the smartbar, opening the sidebar first."""
        return self._send("submit_chat_turn", text)

    def wait_for_turn_complete(self, timeout_ms: int = 60000) -> dict[str, Any]:
        """Block until the in-flight chat turn finishes generating and its reply
        has rendered, so the get_*_messages readers are immediately usable.

        Returns {"ok": True, "assistantRendered": bool}. assistantRendered is
        False when the turn stopped without producing a reply (a provider
        error, say) rather than when it merely rendered slowly."""
        # Apply the timeout to the driver, plus a small 5s buffer to ensure
        # the AIDriver's script always wins.
        self.driver.set_script_timeout((timeout_ms / 1000) + 5)
        return self._send("wait_for_turn_complete", {"timeoutMs": timeout_ms})

    def get_rendered_messages(self) -> list[dict[str, Any]]:
        """Read back the chat turns rendered in the sidebar, as the user sees them."""
        return self._send("get_rendered_messages")

    def get_last_turn_usage(self) -> dict[str, Any]:
        """Return {"usage": {...}} for the most recently completed chat turn, summed
        across every request the turn made, or {"usage": None} if none has completed
        yet or the response omitted usage."""
        return self._send("get_last_turn_usage")

    def get_last_turn_messages(self) -> list[dict[str, Any]]:
        """Return the most recent chat turn in OpenAI chat-completions format:
        the user message plus everything the assistant did in response to it
        (text, tool_calls, and tool results), or [] if no turn has started yet.
        If a turn is still in flight, this returns only what has streamed in
        so far. Call wait_for_turn_complete() first to get the full turn."""
        return self._send("get_last_turn_messages")["messages"]

    def get_last_turn_tools(self) -> list[dict[str, Any]]:
        """Return the tool definitions offered to the model for the most
        recently completed (or in-flight) turn, or [] if no turn has made a
        request yet."""
        return self._send("get_last_turn_tools")["tools"]

    def get_system_prompt(self) -> str | None:
        """Return the active conversation's system prompt, or None if it has
        no system message yet."""
        return self._send("get_system_prompt")["systemPrompt"]

    def set_system_prompt_override(self, text: str | None) -> None:
        """Override the chat system prompt sent on every subsequent model
        request. Applies browser-wide, not just to the active conversation.
        Must be called before the active conversation's first
        submit_chat_turn; raises if that conversation has already started a
        turn. Pass None to restore the real prompt."""
        self._send("set_system_prompt_override", text)

    def is_profiler_active(self) -> bool:
        """Whether the Gecko Profiler is currently recording."""
        return bool(self._send("is_profiler_active")["active"])

    def start_profiler(
        self,
        entries: int | None = None,
        interval_ms: float | None = None,
        features: list[str] | None = None,
        threads: list[str] | None = None,
        preset: str | None = None,
    ) -> None:
        """Start the Gecko Profiler. Pass `preset` (see prefs-presets.sys.mjs,
        e.g. "web-developer") instead of the other args to use a built-in preset."""
        if preset is not None:
            if any(
                value is not None for value in (entries, interval_ms, features, threads)
            ):
                raise ValueError(
                    "preset cannot be combined with entries/interval_ms/features/threads"
                )
            self._send("start_profiler", {"preset": preset})
            return
        options = {
            "entries": entries,
            "interval": interval_ms,
            "features": features,
            "threads": threads,
        }
        self._send(
            "start_profiler",
            {key: value for key, value in options.items() if value is not None},
        )

    def add_profiler_marker(
        self, name: str, data: dict[str, Any] | None = None
    ) -> None:
        """Add an instant marker to the running profile, e.g. to tag the start of
        one eval row's work within a profile spanning the whole run."""
        self._send("add_profiler_marker", name, data)

    def stop_and_capture_profile(self, file_path: str | Path) -> Path:
        """Stop the profiler and dump the recorded profile to ``file_path``.
        A relative path is resolved against this process's working directory."""
        absolute_path = Path(file_path).resolve()
        result = self._send("stop_and_capture_profile", str(absolute_path))
        return Path(result["path"])

    def quit(self) -> None:
        """Exit Firefox at the end of a session."""
        self.driver.quit()


class Tab:
    """A handle to one browser tab. Calls on it act on this tab specifically,
    even if another tab is currently selected.

    Construct with AIDriver.open_tab(url) or use AIDriver.home_tab for the
    tab Firefox started with.
    """

    def __init__(self, driver: AIDriver, handle: str, *, closable: bool = True) -> None:
        self.driver = driver
        self.handle = handle
        self._closable = closable
        self._closed = False

    def _ensure_selected(self) -> None:
        if self.driver.driver.current_window_handle != self.handle:
            self.driver.driver.switch_to.window(self.handle)

    def open_sidebar(self) -> dict[str, Any]:
        """Open the real Smart Window sidebar on this tab."""
        self._ensure_selected()
        return self.driver.open_sidebar()

    def get_conversation(self) -> Conversation:
        """Return a handle to the conversation currently open in this tab's
        sidebar."""
        self._ensure_selected()
        result = self.driver._send("get_conversation_id")
        return Conversation(self.driver, result["conversationId"], tab=self)

    def close(self) -> None:
        """Close this tab. No-op if already closed or if this is
        AIDriver.home_tab. Closing the active tab returns to the home tab;
        otherwise the current selection is left alone."""
        if self._closed or not self._closable:
            return
        try:
            previous = self.driver.driver.current_window_handle
        except NoSuchWindowException:
            self.driver.driver.switch_to.window(self.driver._home_window_handle)
            self._closed = True
            return
        try:
            self.driver.driver.switch_to.window(self.handle)
        except NoSuchWindowException:
            self._closed = True
            return
        self.driver.driver.close()
        self._closed = True
        restore = (
            self.driver._home_window_handle if previous == self.handle else previous
        )
        self.driver.driver.switch_to.window(restore)


class Conversation:
    """A handle to one Smart Window conversation, scoped to the calls that only
    make sense in relation to it. conversation_id is for the caller to
    correlate with other results, not something sent back to Firefox.
    """

    def __init__(
        self, driver: AIDriver, conversation_id: str, *, tab: Tab | None = None
    ) -> None:
        self.driver = driver
        self.conversation_id = conversation_id
        self._tab = tab

    def _ensure_tab_selected(self) -> None:
        if self._tab is not None:
            self._tab._ensure_selected()

    def submit_chat_turn(self, text: str) -> dict[str, Any]:
        """Submit a real chat turn through the smartbar."""
        self._ensure_tab_selected()
        return self.driver.submit_chat_turn(text)

    def wait_for_turn_complete(self, timeout_ms: int = 60000) -> dict[str, Any]:
        """Block until the in-flight chat turn finishes generating and its reply
        has rendered, so the get_*_messages readers are immediately usable.

        Returns {"ok": True, "assistantRendered": bool}. assistantRendered is
        False when the turn stopped without producing a reply (a provider
        error, say) rather than when it merely rendered slowly."""
        self._ensure_tab_selected()
        return self.driver.wait_for_turn_complete(timeout_ms)

    def get_rendered_messages(self) -> list[dict[str, Any]]:
        """Read back the chat turns rendered in the sidebar, as the user sees them."""
        self._ensure_tab_selected()
        return self.driver.get_rendered_messages()

    def get_last_turn_usage(self) -> dict[str, Any]:
        """Return {"usage": {...}} for the most recently completed chat turn, summed
        across every request the turn made, or {"usage": None} if none has completed
        yet or the response omitted usage."""
        self._ensure_tab_selected()
        return self.driver.get_last_turn_usage()

    def get_last_turn_messages(self) -> list[dict[str, Any]]:
        """Return the most recent chat turn in OpenAI chat-completions format:
        the user message plus everything the assistant did in response to it
        (text, tool_calls, and tool results), or [] if no turn has started yet.
        If a turn is still in flight, this returns only what has streamed in
        so far; call wait_for_turn_complete() first to get the full turn."""
        self._ensure_tab_selected()
        return self.driver.get_last_turn_messages()

    def get_last_turn_tools(self) -> list[dict[str, Any]]:
        """Return the tool definitions offered to the model for the most
        recently completed (or in-flight) turn, or [] if no turn has made a
        request yet."""
        self._ensure_tab_selected()
        return self.driver.get_last_turn_tools()

    def get_system_prompt(self) -> str | None:
        """Return the conversation's system prompt, or None if it has no
        system message yet."""
        self._ensure_tab_selected()
        return self.driver.get_system_prompt()
