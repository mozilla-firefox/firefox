import mozunit

LINTER = "header-guards"


def test_lint_header_guards(lint, paths):
    results = lint(paths("pragma_once.h"))
    assert not results

    results = lint(paths("ifndef.h"))
    assert not results

    results = lint(paths("ifnotdefined.h"))
    assert not results

    results = lint(paths("missing.h"))
    assert len(results) == 1
    assert "missing header guard" in results[0].message

    results = lint(paths("reserved_double_underscore.h"))
    assert len(results) == 1
    assert "'__'" in results[0].message
    assert results[0].lineno == 5

    results = lint(paths("reserved_leading_underscore.h"))
    assert len(results) == 1
    assert "leading underscore" in results[0].message
    assert results[0].lineno == 4


if __name__ == "__main__":
    mozunit.main()
