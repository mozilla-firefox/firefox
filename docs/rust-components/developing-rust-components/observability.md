# Rust Component Observability

Rust components can record metrics using [Glean](https://mozilla.github.io/glean/book/index.html).
Several support crates exist to facilitate this by defining generic pings that can be used with any
component. In particular, the error-support crate can be used to record component errors. Finally
the `generate-rust-dashboards` tool can be used to generate
[Yardstick](https://yardstick.mozilla.org) dashboards for your team.

## Glean Metrics

Glean metrics can be recorded from Rust code with the help of the metrics-support crate.
Firefox Android, iOS and Desktop are all supported using the same API.

To add Glean metric support to your crate:

* Create a `metrics.yaml` file in your crate root if it doesn't exist and add new entries to it.
  See the [Glean book](https://mozilla.github.io/glean/book/user/metrics/adding-new-metrics.html) for details.
  It's often helpful to use an existing `metrics.yaml` file from another component as a template.
* Open a PR to get [data review](https://wiki.mozilla.org/Data_Collection) for your metrics.
* If you created a new `metrics.yaml` file, you may need to hook it up to `probe-scraper` so that it's available there.
  See <https://bugzilla.mozilla.org/show_bug.cgi?id=2019535> for discussion.
  This issue will probably go away when we move the application-services code into moz-central.
* Add your new `metrics.yaml` file to the list in the [metrics-support `build.rs`](https://github.com/mozilla/application-services/blob/9690e4f568675f1380029b5ed90b4bdea2163497/components/support/metrics/build.rs)
* Start recording metrics in your Rust code
  ([example](https://github.com/mozilla/application-services/blob/9690e4f568675f1380029b5ed90b4bdea2163497/components/logins/src/db.rs#L1128)).
  The [Glean book](https://mozilla.github.io/glean/book/reference/metrics/index.html) contains
  Rust API documentation for all metric types.

## Error handling

Use the error-support crate and framework to handle errors.
This expects components to define two different error enums:

* The `Error` enum is used internally by the crate, which means it's used for most of the code.
* The `ApiError` enum is returned from the public API.
  This consists of a thin layer that forwards to an internal function and converts `Error` to `ApiError`.
  Public errors generally have fewer variants and fields,
  since they only expose data that consumers care about.

Crates should implement the `error_support::GetErrorHandling` trait
which defines how internal errors get converted to public errors.
This conversion is also an opportunity for crates to log errors and/or report them to our error tracking system.
error-support also provides the `handle_error` macro, which can be used to auto-convert the error types.

The `example` crate shows how this looks in practice:

* [error.rs](https://github.com/mozilla/application-services/blob/main/components/example/src/error.rs)
  defines the `Error` and `ApiError` enums and has the `GetErrorHandling` implementation.
* [lib.rs](https://github.com/mozilla/application-services/blob/main/components/example/src/lib.rs)
  defines the `ExampleComponent` type which shows how `handle_error` can be used for top-level public functions.
  The bodies of each function evaluate to the `Result<T, Error>` type and that macro converts this to `Result<T, ApiError>`

### Unexpected errors vs expected failures

error-support classifies errors into two categories:

*Unexpected errors* point to potential bugs in the code.
These are reported via the [`rust_component_errors` Glean ping](https://dictionary.telemetry.mozilla.org/apps/fenix/pings/rust-component-errors).
That ping includes extra context for the error, including breadcrumbs
and the text of the error value (`error.to_string()`)

*Expected failures* happen in the real world with correct code, for example network timeouts, disk corruption, etc.
These do not generally indicate bugs in the code,
although significant changes to these counts may indicate deeper issues.
These are tracked using the [`rust_component_errors.expected_failures` counter](https://dictionary.telemetry.mozilla.org/apps/fenix/metrics/rust_component_errors_expected_failures) which provides a simple counter for each (component, error type) pair.

Expected failures can be high-volume compared to unexpected errors.
By tracking them separately, we avoid expected failure counts from dominating the unexpected error counts.
Also, the `expected_failures` counter has less overhead than `rust_component_errors`.

### Reporting errors directly

Use `error_support::report_error!` to record errors directly, outside the error conversion process.
It uses the same formatting as `println!`.

### Breadcrumbs

Use `error_support::breadcrumb!` macro to record error breadcrumbs to provide error context.
Error reports will include the most recent 20 breadcrumbs.
`breadcrumb!` also uses the same formatting as `println!`.

## Generating dashboards

The [generate-rust-dashboards tool](https://github.com/mozilla/application-services/tree/main/tools/generate-rust-dashboards)
can be used to generate dashboards for your team's Rust components.
The dashboards can track both component errors and metrics in a single page.

### Rust code setup

* Add configuration for your team to
  [the `generate_rust_dashboards::teams` module](https://github.com/mozilla/application-services/tree/9690e4f568675f1380029b5ed90b4bdea2163497/tools/generate-rust-dashboards/src/teams).
* Also, add your team to [mod.rs](https://github.com/mozilla/application-services/blob/9690e4f568675f1380029b5ed90b4bdea2163497/tools/generate-rust-dashboards/src/teams/mod.rs).
* You can copy and paste from other team's `.rs` to get started. An LLM can also be helpful.
* Run `cargo generate-rust-dashboards [team-slug] [output-dir]` to test if your changes work.
  `team-slug` is your team name in lower-case, with spaces replaced by dashes.
  The tool should generate several `.json` files in `output-dir`.
  These can be uploaded to yardstick once you've set everything up.

### bigquery-etl

Before metrics can be graphed on a dashboard, you'll need to add them to our `bigquery-etl` configuration.
This greatly improves performance by aggregating metrics on a daily basis to a new table
The dashboard code uses the aggregate tables in it's `FROM` statements,
so you won't see anything until you complete this step.

* Clone the [bigquery-etl](https://github.com/mozilla/bigquery-etl) repository
* Update [rust_component_metrics/__init__.py](https://github.com/mozilla/bigquery-etl/blob/154c7942574adbd8d798162d04a139c3db9b397a/sql_generators/rust_component_metrics/__init__.py#L16) and add entries for your metrics
* Open a `bigquery-etl` PR and wait for it to be merged.
  On success, aggregate tables will start being populated the following day.
  On failure, the sync team will get an Airflow failure notification and should be able to help you fix the error.

### Creating a dashboard on Yardstick

* Ensure you have a yardstick account by going to [Yardstick](https://yardstick.mozilla.org/) and logging in using Mozilla SSO.
  You should have “editor” access and can create, edit, and delete dashboards and alerts.
  If not, go to the [Yardstick Grafana User Guide](https://mozilla-hub.atlassian.net/wiki/spaces/SRE/pages/886866077/Yardstick+Grafana+Service+User+Guide).
* Run `cargo generate-rust-dashboards [team-slug] [output-dir]`.
  This will generate a set of JSON files for each dashboard page in `[output-dir]`
* Log in to [https://yardstick.mozilla.org/](https://yardstick.mozilla.org/)
* Highly recommended: create a folder in yardstick for your team
* From that folder, use the `New` button, select `Import`, and upload each of the generated JSON files to create the dashboards.

Congratulations, you now have a dashboard for your team's components!

In the future you can edit the Rust code and re-import the JSON files to update your dashboards.
Grafana will ensure this modifies the current dashboards rather than creating a new one.

### Currently supported metrics

Dashboards currently support the following metrics:

* counter and labeled counter
* distribution and labeled distribution
* event

If you want to use another metric please open a bugzilla ticket in `Application services / General`.
It's likely that it will be easy to implement, we just haven't done it yet.
