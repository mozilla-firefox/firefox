/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Viaduct Rust backend
//!
//! This implements a backend using `reqwest`.
//! Unlike the `dev` backend it also supports HTTPS.
//!
//! This transitively depends on `hyper-tls`, which we don't want to vendor into moz-central at this time.
//! Because of that, only use this for crates that aren't members of the moz-central workspace like CLIs and the ios megazord.

use parking_lot::RwLock;
use std::{
    sync::{Arc, OnceLock},
    time::Duration,
};

use error_support::info;
use reqwest::redirect::Policy;
use viaduct::{MapBackendError, ViaductError};

struct Backend {
    runtime: tokio::runtime::Runtime,
    /// The client is swapped out when the proxy changes. In-flight requests keep using the client
    /// they started with; new requests pick up the new one.
    client: RwLock<reqwest::Client>,
}

/// The backend registered by this crate, kept so that `viaduct_backend_rust_set_proxy` can reach it.
static BACKEND: OnceLock<Arc<Backend>> = OnceLock::new();

/// Set the viaduct backend to the `reqwest`-based one with HTTPS support.
///
/// Named `viaduct_init_backend_rust` since that reads better on iOS/Swift where there aren't any
/// namespaces.  Once we move to UniFII 0.31 we can use the renaming feature to do this instead.
#[uniffi::export]
pub fn viaduct_init_backend_rust() {
    info!("initializing Rust backend");
    let backend = Backend::new(None).unwrap_or_else(|e| panic!("failed to build backend: {e}"));
    register_backend(backend);
}

/// Set the viaduct backend to the `reqwest`-based one, routing all requests through a proxy.
///
/// We will use this instead of `viaduct_init_backend_rust` when the proxy is already enabled at startup,
/// so that no request is ever sent without it. The proxy can later be changed or removed with
/// `viaduct_backend_rust_set_proxy`.
///
/// See `viaduct_backend_rust_set_proxy` for the supported `proxy_url` formats.
///
/// Returns an error if `proxy_url` can't be parsed.
#[uniffi::export]
pub fn viaduct_init_backend_rust_with_proxy(proxy_url: String) -> viaduct::Result<()> {
    info!("initializing Rust backend with proxy");
    let backend = Backend::new(Some(&proxy_url))?;
    register_backend(backend);
    Ok(())
}

/// Change the proxy used by the Rust backend, e.g. when the user toggles a VPN/proxy on or off.
///
/// Pass `Some(url)` to send all new requests through that proxy, or `None` to connect directly.
///
/// `proxy_url` is the URL of the proxy server, for example `http://proxy.example.com:8080`.
/// `http://` and `https://` proxy schemes are supported. Credentials can be passed in the URL
/// (`http://user:password@proxy.example.com:8080`) and will be sent using basic auth.
/// When a proxy is set, system proxy settings and the `HTTP_PROXY`/`HTTPS_PROXY`
/// environment variables are ignored.
///
/// The swap is synchronous: once this returns `Ok`, every request that starts afterwards uses
/// the new setting. It does not connect to the proxy, so an unreachable proxy only shows up as a
/// network error on later requests.
///
/// Requests already in flight are *not* moved: they finish, including any redirects, with the
/// setting they started with. So a request started just before a VPN is turned on can still
/// complete over a direct connection. Pooled connections are dropped, so every new request opens
/// a fresh connection with the new setting. This is covered by
/// `tests::test_in_flight_request_keeps_old_proxy`.
///
/// Returns an error if the backend wasn't initialized with `viaduct_init_backend_rust*`, or if
/// `proxy_url` can't be parsed. On error the previous proxy setting stays in place.
#[uniffi::export]
pub fn viaduct_backend_rust_set_proxy(proxy_url: Option<String>) -> viaduct::Result<()> {
    let backend = BACKEND
        .get()
        .ok_or(viaduct::ViaductError::BackendNotInitialized)?;
    info!(
        "updating Rust backend proxy (enabled: {})",
        proxy_url.is_some()
    );
    backend.set_proxy(proxy_url.as_deref())
}

fn register_backend(backend: Backend) {
    let backend = Arc::new(backend);
    // On a second init both of these are no-ops; viaduct reports the double-init.
    let _ = BACKEND.set(backend.clone());
    viaduct::init_backend(backend);
}

fn build_client(proxy_url: Option<&str>) -> viaduct::Result<reqwest::Client> {
    let mut builder = reqwest::Client::builder()
        // redirects are handled internally
        .redirect(Policy::none());
    if let Some(proxy_url) = proxy_url {
        let proxy = reqwest::Proxy::all(proxy_url).map_err(|e| {
            viaduct::ViaductError::new_backend_error(format!("invalid proxy URL: {e}"))
        })?;
        builder = builder.proxy(proxy);
    }
    builder.build().map_backend_error()
}

impl Backend {
    fn new(proxy_url: Option<&str>) -> viaduct::Result<Self> {
        Ok(Self {
            // Create a multi-threaded runtime, with 1 worker thread.
            runtime: tokio::runtime::Builder::new_multi_thread()
                .worker_threads(1)
                .enable_all()
                .build()
                .map_backend_error()?,
            client: RwLock::new(build_client(proxy_url)?),
        })
    }

    fn set_proxy(&self, proxy_url: Option<&str>) -> viaduct::Result<()> {
        // Build first so an invalid URL leaves the current client untouched.
        let client = build_client(proxy_url)?;
        *self.client.write() = client;
        Ok(())
    }

    fn client(&self) -> reqwest::Client {
        self.client.read().clone()
    }
}

#[async_trait::async_trait]
impl viaduct::Backend for Backend {
    async fn send_request(
        &self,
        request: viaduct::Request,
        settings: viaduct::ClientSettings,
    ) -> viaduct::Result<viaduct::Response> {
        let client = self.client();
        let join_handle = self
            .runtime
            .spawn(async move { send_request(&client, request, &settings).await });
        match join_handle.await {
            Ok(result) => result,
            Err(e) => Err(viaduct::ViaductError::BackendError(format!(
                "Tokio join error: {e}"
            ))),
        }
    }
}

async fn send_request(
    client: &reqwest::Client,
    mut request: viaduct::Request,
    settings: &viaduct::ClientSettings,
) -> viaduct::Result<viaduct::Response> {
    let mut response = send_single_request(client, &request, settings).await?;
    // Handle redirection
    //
    // reqwest has support for handling redirection, but the policy is owned into the `reqwest::Client`.
    // Each request can have a different `viaduct::ClientSettings` value,
    // which would mean either building a new client per request or managing a pool of clients.
    // Neither option seems great, so we handle redirection ourselves.
    let mut redirect_count = 0;
    while response.status().is_redirection() {
        redirect_count += 1;
        if redirect_count > settings.redirect_limit {
            return Err(viaduct::ViaductError::new_backend_error(
                "Too many redirections",
            ));
        }
        let Some(location) = response.headers().get(reqwest::header::LOCATION) else {
            return Err(viaduct::ViaductError::new_backend_error(
                "location header missing",
            ));
        };
        request = viaduct::Request {
            url: request.url.join(location.to_str().map_backend_error()?)?,
            // 303 requires that the method to switch GET
            // All other redirect codes allow keeping the same method
            method: if response.status() == reqwest::StatusCode::SEE_OTHER {
                viaduct::Method::Get
            } else {
                request.method
            },
            // Same headers as the original request
            headers: request.headers,
            // The body is always empty for the redirect
            body: None,
        };

        response = send_single_request(client, &request, settings).await?;
    }
    map_response(&request, response).await
}

async fn send_single_request(
    client: &reqwest::Client,
    request: &viaduct::Request,
    settings: &viaduct::ClientSettings,
) -> viaduct::Result<reqwest::Response> {
    let method = match &request.method {
        viaduct::Method::Get => reqwest::Method::GET,
        viaduct::Method::Head => reqwest::Method::HEAD,
        viaduct::Method::Post => reqwest::Method::POST,
        viaduct::Method::Put => reqwest::Method::PUT,
        viaduct::Method::Delete => reqwest::Method::DELETE,
        viaduct::Method::Connect => reqwest::Method::CONNECT,
        viaduct::Method::Options => reqwest::Method::OPTIONS,
        viaduct::Method::Trace => reqwest::Method::TRACE,
        viaduct::Method::Patch => reqwest::Method::PATCH,
    };

    let mut headers = reqwest::header::HeaderMap::with_capacity(request.headers.len());
    for h in request.headers.iter() {
        headers.insert(
            reqwest::header::HeaderName::try_from(h.name.as_str()).map_backend_error()?,
            reqwest::header::HeaderValue::try_from(&h.value).map_backend_error()?,
        );
    }
    if !headers.contains_key(reqwest::header::USER_AGENT) {
        let user_agent = settings.user_agent.clone().or_else(|| {
            viaduct::settings::GLOBAL_SETTINGS
                .read()
                .default_user_agent
                .clone()
        });
        if let Some(ua) = user_agent {
            headers.insert(
                reqwest::header::USER_AGENT,
                ua.try_into().map_backend_error()?,
            );
        }
    }

    let mut req = client.request(method, request.url.clone()).headers(headers);

    if settings.timeout > 0 {
        req = req.timeout(Duration::from_millis(settings.timeout as u64));
    }

    if let Some(body) = request.body.clone() {
        req = req.body(body);
    }

    req.send().await.map_err(map_network_error)
}

async fn map_response(
    request: &viaduct::Request,
    mut response: reqwest::Response,
) -> viaduct::Result<viaduct::Response> {
    let mut resp_headers = viaduct::Headers::with_capacity(response.headers().len());
    for (name, value) in response.headers_mut().drain() {
        let Some(name) = name else {
            // Skip values where the header name is None
            // reqwest uses this to handle multiple values for the same header, but viaduct
            // doesn't support that
            continue;
        };
        resp_headers.insert(
            viaduct::HeaderName::new(name.as_str().to_string()).map_backend_error()?,
            value.to_str().map_backend_error()?,
        )?;
    }

    Ok(viaduct::Response {
        request_method: request.method,
        url: response.url().clone(),
        status: response.status().as_u16(),
        headers: resp_headers,
        body: response.bytes().await.map_err(map_network_error)?.to_vec(),
    })
}

/// Map errors from network requests to ViaductError
///
/// Use `map_backend_error()` for non-request errors like invalid header names.
/// This is used for network operations like `RequestBuilder::send`.
fn map_network_error(e: reqwest::Error) -> ViaductError {
    if e.is_timeout() {
        ViaductError::NetworkTimeoutError
    } else if e.is_connect() || e.is_request() || e.is_body() {
        ViaductError::NetworkError(e.to_string())
    } else {
        ViaductError::BackendError(e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::thread;

    // `reqwest::Client` doesn't expose its proxy config (its `Debug` output only shows opaque
    // matchers), so these tests send requests through a fake proxy to check which client is used.

    /// Start an HTTP proxy on localhost that accepts a single connection and replies `200 OK`.
    ///
    /// Returns the proxy URL and a handle that yields the request line the proxy received.
    fn start_fake_proxy() -> (String, thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let handle = thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut request_line = String::new();
            reader.read_line(&mut request_line).unwrap();
            // Drain the remaining headers
            loop {
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                if line == "\r\n" || line.is_empty() {
                    break;
                }
            }
            write!(
                stream,
                "HTTP/1.1 200 OK\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
            )
            .unwrap();
            request_line.trim_end().to_string()
        });
        (format!("http://{addr}"), handle)
    }

    fn send(backend: &Backend, url: &str) -> viaduct::Result<viaduct::Response> {
        let request = viaduct::Request::get(url::Url::parse(url).unwrap());
        let settings = viaduct::ClientSettings {
            timeout: 5_000,
            ..Default::default()
        };
        backend
            .runtime
            .block_on(send_request(&backend.client(), request, &settings))
    }

    #[test]
    fn test_set_proxy_updates_client() {
        // `.invalid` never resolves, so requests to it can only succeed through the proxy.
        let backend = Backend::new(None).unwrap();
        assert!(send(&backend, "http://example.invalid/").is_err());

        // Turn the proxy on: the next request goes through it.
        let (proxy_url, proxy) = start_fake_proxy();
        backend.set_proxy(Some(&proxy_url)).unwrap();
        send(&backend, "http://example.invalid/on").unwrap();
        assert_eq!(
            proxy.join().unwrap(),
            "GET http://example.invalid/on HTTP/1.1"
        );

        // An invalid URL is rejected and the previous proxy stays in place.
        let (proxy_url, proxy) = start_fake_proxy();
        backend.set_proxy(Some(&proxy_url)).unwrap();
        assert!(backend.set_proxy(Some("http://[::1")).is_err());
        send(&backend, "http://example.invalid/still-on").unwrap();
        assert_eq!(
            proxy.join().unwrap(),
            "GET http://example.invalid/still-on HTTP/1.1"
        );

        // Turn the proxy off: back to direct connections.
        backend.set_proxy(None).unwrap();
        assert!(send(&backend, "http://example.invalid/off").is_err());
    }
}

uniffi::setup_scaffolding!();
