import base64
import copy
import io
import os
import socket
import zipfile
from pathlib import Path

import pytest
from support.context import using_context
from support.helpers import create_custom_profile, get_pref

pytestmark = pytest.mark.asyncio


@pytest.fixture
def profile_root(tmp_path):
    path = tmp_path / "profile-root"
    path.mkdir()

    return path


@pytest.fixture
def user_dirs(tmp_path):
    return tmp_path / "user-app-data", tmp_path / "user-local-app-data"


@pytest.fixture
def start_session(configuration, geckodriver, profile_root):
    def start_session(args=None, prefs=None, profile=None, extra_args=None, env=None):
        config = copy.deepcopy(configuration)

        # Only use application data directories as set by the test.
        config["browser"]["env"].pop("MOZ_APP_DATA", None)
        config["browser"]["env"].pop("MOZ_LOCAL_APP_DATA", None)

        fx_options = config["capabilities"]["moz:firefoxOptions"]
        fx_options["args"] = args or []

        if prefs is not None:
            fx_options["prefs"] = prefs
        if profile is not None:
            fx_options["profile"] = profile

        driver = geckodriver(
            config=config,
            extra_args=["--allow-system-access", "--profile-root", str(profile_root)]
            + (extra_args or []),
            extra_env=env,
            force_new=True,
        )
        driver.new_session()
        return driver

    return start_session


def get_firefox_dirs(session):
    with using_context(session, "chrome"):
        dirs = session.execute_script(
            """
            const { AppConstants } = ChromeUtils.importESModule(
              "resource://gre/modules/AppConstants.sys.mjs"
            );

            function getFile(key) {
              return Services.dirsvc.get(key, Ci.nsIFile);
            }

            // Only Windows and macOS use a "Profiles" subfolder.
            let localAppData = getFile("DefProfLRt");
            if (["win", "macosx"].includes(AppConstants.platform)) {
              localAppData = localAppData.parent;
            }

            return {
              appData: getFile("UAppData").path,
              localAppData: localAppData.path,
              profile: getFile("ProfD").path,
            };
            """
        )

    return {key: Path(os.path.realpath(value)) for key, value in dirs.items()}


def get_session_dir(profile_root):
    entries = list(profile_root.iterdir())
    assert len(entries) == 1
    session_dir = Path(os.path.realpath(entries[0]))
    assert session_dir.name.startswith("geckodriver")
    return session_dir


def encode_profile(path):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as zip_file:
        for root, _, files in os.walk(path):
            for name in files:
                file_path = os.path.join(root, name)
                zip_file.write(file_path, os.path.relpath(file_path, path))
    return base64.b64encode(data.getvalue()).decode()


async def test_temporary_profile(start_session, default_preferences, profile_root):
    driver = start_session(prefs=default_preferences)

    session_dir = get_session_dir(profile_root)
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == session_dir / "app-data"
    assert dirs["localAppData"] == session_dir / "local-app-data"
    assert dirs["profile"] == session_dir / "profile"

    await driver.delete_session()
    assert list(profile_root.iterdir()) == []


async def test_profile_capability(start_session, default_preferences, profile_root):
    profile = create_custom_profile(None, default_preferences, clone=False)
    profile.set_preferences({"geckodriver.test.profile_capability": True})

    driver = start_session(profile=encode_profile(profile.profile))

    session_dir = get_session_dir(profile_root)
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == session_dir / "app-data"
    assert dirs["localAppData"] == session_dir / "local-app-data"
    assert dirs["profile"] == session_dir / "profile"
    assert get_pref(driver.session, "geckodriver.test.profile_capability") is True

    await driver.delete_session()
    assert list(profile_root.iterdir()) == []


async def test_profile_argument(start_session, create_custom_profile, profile_root):
    profile = create_custom_profile()

    driver = start_session(args=["--profile", profile.profile])

    session_dir = get_session_dir(profile_root)
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == session_dir / "app-data"
    assert dirs["localAppData"] == session_dir / "local-app-data"
    assert dirs["profile"] == Path(os.path.realpath(profile.profile))

    await driver.delete_session()
    assert list(profile_root.iterdir()) == []


async def test_user_app_data(
    start_session, default_preferences, profile_root, user_dirs
):
    app_data, _ = user_dirs

    driver = start_session(
        prefs=default_preferences, env={"MOZ_APP_DATA": str(app_data)}
    )

    session_dir = get_session_dir(profile_root)
    assert not (session_dir / "app-data").exists()
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == Path(os.path.realpath(app_data))
    assert dirs["localAppData"] == session_dir / "local-app-data"
    assert dirs["profile"] == session_dir / "profile"

    await driver.delete_session()
    assert list(profile_root.iterdir()) == []


async def test_user_local_app_data(
    start_session, default_preferences, profile_root, user_dirs
):
    _, local_app_data = user_dirs

    driver = start_session(
        prefs=default_preferences, env={"MOZ_LOCAL_APP_DATA": str(local_app_data)}
    )

    session_dir = get_session_dir(profile_root)
    assert not (session_dir / "local-app-data").exists()
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == session_dir / "app-data"
    assert dirs["localAppData"] == Path(os.path.realpath(local_app_data))
    assert dirs["profile"] == session_dir / "profile"

    await driver.delete_session()
    assert list(profile_root.iterdir()) == []


async def test_user_app_data_with_profile_argument(
    start_session, create_custom_profile, profile_root, user_dirs
):
    app_data, _ = user_dirs
    profile = create_custom_profile()

    driver = start_session(
        args=["--profile", profile.profile], env={"MOZ_APP_DATA": str(app_data)}
    )

    session_dir = get_session_dir(profile_root)
    assert not (session_dir / "app-data").exists()
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == Path(os.path.realpath(app_data))
    assert dirs["localAppData"] == session_dir / "local-app-data"
    assert dirs["profile"] == Path(os.path.realpath(profile.profile))

    await driver.delete_session()
    assert list(profile_root.iterdir()) == []


async def test_user_local_app_data_with_profile_argument(
    start_session, create_custom_profile, profile_root, user_dirs
):
    _, local_app_data = user_dirs
    profile = create_custom_profile()

    driver = start_session(
        args=["--profile", profile.profile],
        env={"MOZ_LOCAL_APP_DATA": str(local_app_data)},
    )

    session_dir = get_session_dir(profile_root)
    assert not (session_dir / "local-app-data").exists()
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == session_dir / "app-data"
    assert dirs["localAppData"] == Path(os.path.realpath(local_app_data))
    assert dirs["profile"] == Path(os.path.realpath(profile.profile))

    await driver.delete_session()
    assert list(profile_root.iterdir()) == []


async def test_user_app_data_and_local_app_data(
    start_session, default_preferences, profile_root, user_dirs
):
    app_data, local_app_data = user_dirs

    driver = start_session(
        prefs=default_preferences,
        env={
            "MOZ_APP_DATA": str(app_data),
            "MOZ_LOCAL_APP_DATA": str(local_app_data),
        },
    )

    session_dir = get_session_dir(profile_root)
    dirs = get_firefox_dirs(driver.session)
    assert [entry.name for entry in session_dir.iterdir()] == [dirs["profile"].name]
    assert dirs["appData"] == Path(os.path.realpath(app_data))
    assert dirs["localAppData"] == Path(os.path.realpath(local_app_data))

    await driver.delete_session()
    assert list(profile_root.iterdir()) == []


async def test_user_app_data_and_local_app_data_with_profile_argument(
    start_session, create_custom_profile, profile_root, user_dirs
):
    app_data, local_app_data = user_dirs
    profile = create_custom_profile()

    driver = start_session(
        args=["--profile", profile.profile],
        env={
            "MOZ_APP_DATA": str(app_data),
            "MOZ_LOCAL_APP_DATA": str(local_app_data),
        },
    )

    assert list(profile_root.iterdir()) == []
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == Path(os.path.realpath(app_data))
    assert dirs["localAppData"] == Path(os.path.realpath(local_app_data))
    assert dirs["profile"] == Path(os.path.realpath(profile.profile))

    await driver.delete_session()


async def test_named_profile(
    start_session, create_custom_profile, profile_root, user_dirs
):
    app_data, local_app_data = user_dirs

    # Preferences for named profiles cannot be set by geckodriver, so the
    # Marionette port has to be known upfront.
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        marionette_port = sock.getsockname()[1]

    profile = create_custom_profile()
    profile.set_preferences({"marionette.port": marionette_port})

    app_data.mkdir()
    (app_data / "profiles.ini").write_text(
        "[General]\n"
        "StartWithLastProfile=1\n"
        "Version=2\n"
        "\n"
        "[Profile0]\n"
        "Name=geckodriver-test\n"
        "IsRelative=0\n"
        f"Path={profile.profile}\n"
    )

    driver = start_session(
        args=["-P", "geckodriver-test"],
        extra_args=["--marionette-port", str(marionette_port)],
        env={
            "MOZ_APP_DATA": str(app_data),
            "MOZ_LOCAL_APP_DATA": str(local_app_data),
        },
    )

    assert list(profile_root.iterdir()) == []
    dirs = get_firefox_dirs(driver.session)
    assert dirs["appData"] == Path(os.path.realpath(app_data))
    assert dirs["localAppData"] == Path(os.path.realpath(local_app_data))
    assert dirs["profile"] == Path(os.path.realpath(profile.profile))

    await driver.delete_session()
