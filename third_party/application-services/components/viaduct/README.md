# Viaduct

Viaduct is our HTTP request library, which allows components to make HTTP request.
Normally this means bridging to the application HTTP library.

How the request is handled depends on the viaduct backend that the application sets up.
This can either be a Rust crate or foreign code that implements the `Backend` interface.
Here's how it works for different application:

| Application | Backend | Notes |
|-------------|---------|-------|
| Desktop | `viaduct-necko` | Lives in the moz-central repo and forwards requests to the `necko` libary |
| Android | Kotlin-implemented | Also handled by `necko`, but there's a longer chain of bridge code. Kotlin code implements a backend by forwarding requests to the `fetch` library, which then forwards to `GeckoView` and the end result is that `necko` handles the request.|
| iOS | `viaduct-backend-rust` | Forwards requests to the Rust `reqwest` library.  `reqwest` creates and manages a thread to process the requests |
| testing | `viaduct-dev` | Forwards requests to `minireq` |

## Proxy support (iOS)

`viaduct-backend-rust` can send requests through an HTTP/HTTPS proxy, e.g. for an in-app VPN.
(A system VPN needs nothing from viaduct: iOS routes all app traffic through it.)

- `viaduct_init_backend_rust_with_proxy(proxy_url)`: initialize the backend with a proxy already
  enabled, so no request is ever sent without it.
- `viaduct_backend_rust_set_proxy(proxy_url)`: change the proxy at runtime, or pass `None` to go
  back to direct connections.

Behavior when changing the proxy:

- The change is synchronous. Once `viaduct_backend_rust_set_proxy` returns, every new request uses
  the new setting.
- Requests already in flight are not cancelled or rerouted. They finish, including redirects, with
  the setting they started with. A request started just before a VPN is turned on can still
  complete over a direct connection.
- The proxy is not contacted when it is set. An unreachable proxy shows up as network errors on
  later requests.

These behaviors are covered by the tests in `components/support/viaduct-backend-rust/src/lib.rs`
(`test_toggle_proxy`, `test_in_flight_request_keeps_old_proxy`).
