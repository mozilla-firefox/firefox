# The bfcache is an optional optimization per the HTML specification and
# browsers are not required to restore pages from it. As such this test cannot
# be upstreamed to the public web-platform-tests.

from tests.support.classic.asserts import assert_success


def element_click(session, element):
    return session.transport.send(
        "POST",
        f"session/{session.session_id}/element/{element.id}/click",
    )


def test_page_is_restored_from_bfcache_after_click(session, inline):
    page = inline("""
        <button onclick="window.clicked = true">click</button>
        <script>
          window.persisted = null;
          window.addEventListener("pageshow", e => {
            window.persisted = e.persisted;
          });
        </script>
    """)
    session.url = page

    element = session.find.css("button", all=False)
    response = element_click(session, element)
    assert_success(response)
    assert session.execute_script("return window.clicked") is True

    session.url = inline("<p>foo")
    session.back()

    assert session.url == page
    assert session.execute_script("return window.persisted") is True
