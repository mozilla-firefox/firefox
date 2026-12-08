# Viaduct

`Viaduct` initialization is required for all platforms and for multiple components. The [README](https://github.com/mozilla/application-services/blob/main/components/viaduct/README.md) explains the component in more detail.

Firefox Desktop, Firefox Android, and Firefox iOS all already initialize viaduct. You only need to
take action if you want to use the Rust components on a new application.

There are 3 different options to use `viaduct`:

* Any `libxul` based can ignore initialization, since it's handled by `libxul`.
* Using the reqwest backend, which uses the `reqwest` library and a `reqwest`-managed thread.
* Implementing a native backend like `viaduct-necko` does (<https://searchfox.org/firefox-main/source/services/application-services/components/viaduct-necko>).

## Viaduct errors

Components that use error-support can use `viaduct::handle_error()` to handle viaduct errors.
For example, [here's how remote-settings does it](https://github.com/mozilla/application-services/blob/9690e4f568675f1380029b5ed90b4bdea2163497/components/remote_settings/src/error.rs#L125-L131).
`viaduct::handle_error` contains the logic to report errors via the error ping vs the expected failures counter.

See [Rust component observability](../developing-rust-components/observability.md) for details on error handling.
