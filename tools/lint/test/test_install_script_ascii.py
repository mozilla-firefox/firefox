import mozunit
import pytest

LINTER = "shellcheck"


@pytest.mark.lint_config(name="install-script-ascii")
def test_install_script_ascii(lint, tmp_path):
    path = tmp_path / "install-firefox.sh"
    path.write_text(
        "#!/bin/sh\n"
        "# Plain ASCII - fine\n"
        "# An em dash — here\n"
        "echo 'café à la carte'\n",
        encoding="utf-8",
        newline="\n",
    )

    results = lint([str(path)])

    assert [(r.lineno, r.column) for r in results] == [(3, 14), (4, 10), (4, 13)]
    for r in results:
        assert r.level == "error"
        assert "ASCII" in r.message


@pytest.mark.lint_config(name="install-script-ascii")
def test_install_script_ascii_invalid_utf8(lint, tmp_path):
    path = tmp_path / "install-firefox.sh"
    path.write_bytes(b"#!/bin/sh\necho 'caf\xe9'\n")

    results = lint([str(path)])

    assert [(r.lineno, r.column) for r in results] == [(2, 10)]


if __name__ == "__main__":
    mozunit.main()
