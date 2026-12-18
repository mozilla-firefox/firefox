/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

//! Grafana JSON schemas
//!
//! This is an incomplete representation of Grafana's v2 dashboard schema
//! (`dashboard.grafana.app/v2`).
//! It was created by looking at the "JSON Model" settings tab and finding the settings there.
//! Feel free to add new fields/structs if you need additional functionality.

use std::{cmp::max, collections::BTreeMap, fmt::Display, mem};

use anyhow::{bail, Result};
use serde::{Serialize, Serializer};

use crate::{
    config::{Application, TeamConfig},
    util::{dashboard_count_color, slug, Join},
};

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub struct Dashboard {
    pub annotations: Vec<()>,
    pub cursor_sync: String,
    pub editable: bool,
    pub elements: BTreeMap<String, Panel>,
    pub layout: RowsLayout,
    pub links: Vec<()>,
    pub live_now: bool,
    pub preload: bool,
    pub tags: Vec<String>,
    pub time_settings: TimeSettings,
    pub title: String,
    pub variables: Vec<Variable>,
    pub api_version: String,
    pub metadata: Metadata,
}

#[derive(Serialize)]
pub struct Metadata {
    /// Dashboard UID
    pub name: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeSettings {
    pub auto_refresh: String,
    pub auto_refresh_intervals: Vec<String>,
    pub fiscal_year_start_month: u32,
    pub from: String,
    pub hide_timepicker: bool,
    pub timezone: String,
    pub to: String,
}

#[derive(Serialize)]
#[serde(tag = "kind")]
pub struct RowsLayout {
    pub rows: Vec<RowsLayoutRow>,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub struct RowsLayoutRow {
    pub title: String,
    pub collapse: bool,
    pub hide_header: bool,
    pub layout: GridLayout,
}

#[derive(Default, Serialize)]
#[serde(tag = "kind")]
pub struct GridLayout {
    pub items: Vec<GridLayoutItem>,
}

#[derive(Serialize)]
#[serde(tag = "kind")]
pub struct GridLayoutItem {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
    pub element: ElementReference,
}

#[derive(Serialize)]
pub struct ElementReference {
    pub kind: &'static str,
    pub name: String,
}

/// Panel that can be added to a dashboard
#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub struct Panel {
    pub id: usize,
    pub title: String,
    pub description: String,
    pub links: Vec<DataLink>,
    pub data: QueryGroup,
    pub viz_config: VizConfig,
    // Used internally for layout calculations, but not part of the JSON output
    #[serde(skip)]
    pub height: u32,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub struct QueryGroup {
    pub queries: Vec<PanelQuery>,
    pub query_options: QueryOptions,
    pub transformations: Vec<Transformation>,
}

#[derive(Default, Serialize)]
pub struct QueryOptions {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub interval: Option<String>,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub struct PanelQuery {
    pub hidden: bool,
    pub query: DataQuery,
    pub ref_id: String,
}

#[derive(Default, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub struct DataQuery {
    // Plugin ID and version
    pub group: &'static str,
    pub version: &'static str,
    pub format: TargetFormat,
    pub editor_mode: EditorMode,
    pub raw_query: bool,
    pub raw_sql: String,
}

#[derive(Serialize)]
pub struct DatasourceRef {
    /// Datasource UID
    pub name: String,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub struct VizConfig {
    /// Visualization plugin ID
    pub group: &'static str,
    pub version: String,
    pub options: VizOptions,
    pub field_config: FieldConfig,
}

#[derive(Serialize)]
#[serde(untagged)]
pub enum VizOptions {
    Text(TextOptions),
    Logs(LogOptions),
    TimeSeries(TimeseriesOptions),
    PieChart(PieChartOptions),
}

#[derive(Serialize)]
pub struct TextOptions {
    pub content: String,
    pub mode: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogOptions {
    pub dedup_strategy: String,
    pub details_mode: String,
    pub enable_infinite_scrolling: bool,
    pub enable_log_details: bool,
    pub prettify_log_message: bool,
    pub show_common_labels: bool,
    pub show_labels: bool,
    pub show_time: bool,
    pub sort_order: SortOrder,
    pub wrap_log_message: bool,
}

pub enum SortOrder {
    Descending,
    Ascending,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldConfig {
    pub defaults: FieldConfigDefaults,
    pub overrides: Vec<FieldConfigOverride>,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldConfigDefaults {
    // Grafana defines lots more, but this is all we need so far
    pub links: Vec<DataLink>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom: Option<FieldConfigCustom>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit: Option<Unit>,
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Unit {
    #[serde(rename = "s")]
    Seconds,
    #[serde(rename = "ms")]
    Milliseconds,
    #[serde(rename = "µs")]
    Microseconds,
    #[serde(rename = "ns")]
    Nanoseconds,
    #[serde(rename = "sishort")]
    SiShort,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldConfigCustom {
    // Grafana defines lots more, but this is all we need so far
    pub axis_border_show: bool,
    pub axis_centered_zero: bool,
    pub axis_color_mode: String,
    pub axis_label: String,
    pub axis_soft_min: u32,
    pub axis_soft_max: u32,
    pub scale_distribution: ScaleDistribution,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScaleDistribution {
    #[serde(rename = "type")]
    pub type_: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub log: Option<u32>,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataLink {
    pub title: String,
    pub url: String,
    pub target_blank: bool,
    pub one_click: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldConfigOverride {
    pub matcher: FieldConfigOverrideMatcher,
    pub properties: Vec<FieldConfigOverrideProperty>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldConfigOverrideMatcher {
    pub id: String,
    pub options: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
#[serde(tag = "id")]
pub enum FieldConfigOverrideProperty {
    Color { value: FieldConfigOverrideColor },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
#[serde(tag = "mode")]
pub enum FieldConfigOverrideColor {
    #[serde(rename_all = "camelCase")]
    Fixed { fixed_color: String },
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TimeseriesOptions {
    pub legend: Legend,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Legend {
    pub calcs: Vec<String>,
    pub display_mode: String,
    pub placement: String,
    pub show_legend: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PieChartOptions {
    pub display_labels: Vec<String>,
    pub legend: Legend,
    pub pie_type: String,
    pub reduce_options: PieChartReduceOptions,
    pub sort: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PieChartReduceOptions {
    pub calcs: Vec<String>,
    pub fields: String,
    pub values: bool,
}

#[derive(Default)]
pub enum TargetFormat {
    #[default]
    Timeseries,
    Table,
}

#[derive(Serialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum EditorMode {
    #[default]
    Code,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Transformation {
    // Kind matches the transformation ID, i.e. the TransformationKind variant name.
    // Yes, this feels out of place in relation to the rest of the code, but that's how it works.
    kind: String,
    spec: TransformationKind,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
#[serde(tag = "id", content = "options")]
pub enum TransformationKind {
    #[serde(rename_all = "camelCase")]
    PartitionByValues {
        fields: Vec<String>,
        keep_fields: bool,
    },
    #[serde(rename_all = "camelCase")]
    RenameByRegex {
        regex: String,
        rename_pattern: String,
    },
    #[serde(rename_all = "camelCase")]
    CalculateField(CalculateFieldOptions),
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
#[serde(tag = "mode")]
pub enum CalculateFieldOptions {
    #[serde(rename_all = "camelCase")]
    WindowFunctions {
        window: WindowFunctionWindow,
        replace_fields: bool,
    },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowFunctionWindow {
    pub field: String,
    pub reducer: String,
    pub window_alignment: String,
    pub window_size_mode: String,
    pub window_size: f32,
}

#[derive(Serialize)]
#[serde(tag = "kind", content = "spec")]
pub enum Variable {
    CustomVariable(CustomVariable),
    QueryVariable(QueryVariable),
    TextVariable(TextVariable),
    AdhocVariable(AdhocVariable),
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomVariable {
    pub include_all: bool,
    pub name: String,
    pub label: String,
    pub multi: bool,
    pub query: String,
    pub allow_custom_value: bool,
    pub current: CustomVariableSelection,
    /// Grafana generates these from `query`
    pub options: Vec<()>,
    pub hide: VariableHide,
    pub skip_url_sync: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
#[derive(Default)]
pub struct QueryVariable {
    pub name: String,
    pub label: String,
    pub multi: bool,
    pub allow_custom_value: bool,
    pub query: DataQuery,
    pub regex: String,
    pub sort: VariableSortOrder,
    pub refresh: VariableRefresh,
    pub current: CustomVariableSelection,
    /// Grafana generates these from `query`
    pub options: Vec<()>,
    pub hide: VariableHide,
    pub include_all: bool,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub all_value: String,
    pub skip_url_sync: bool,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextVariable {
    pub name: String,
    pub label: String,
    pub query: String,
    pub current: TextBoxSelection,
    pub hide: VariableHide,
    pub skip_url_sync: bool,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TextBoxSelection {
    pub text: String,
    pub value: String,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdhocVariable {
    pub base_filters: Vec<AdHocFilter>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub datasource: Option<DatasourceRef>,
    pub default_keys: Vec<()>,
    pub name: String,
    pub filters: Vec<AdHocFilter>,
    pub hide: VariableHide,
    pub skip_url_sync: bool,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdHocFilter {
    pub key: String,
    pub operator: String,
    pub value: String,
}

#[derive(Default, Serialize)]
pub enum VariableHide {
    #[default]
    #[serde(rename = "dontHide")]
    Nothing,
    #[serde(rename = "hideLabel")]
    Label,
    #[serde(rename = "hideVariable")]
    Variable,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum VariableRefresh {
    #[default]
    OnDashboardLoad,
    OnTimeRangeChanged,
}

/// Current selection for a variable
pub enum CustomVariableSelection {
    Single(String),
    Multiple { value: Vec<String> },
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum VariableSortOrder {
    #[default]
    Disabled,
    AlphabeticalAsc,
    AlphabeticalDesc,
    NumericalAsc,
    NumericalDesc,
    AlphabeticalCaseInsensitiveAsc,
    AlphabeticalCaseInsensitiveDesc,
    NaturalAsc,
    NaturalDesc,
}

impl Dashboard {
    pub fn new(uid: impl Into<String>, title: impl Into<String>) -> Self {
        Self {
            api_version: "dashboard.grafana.app/v2".into(),
            metadata: Metadata { name: uid.into() },
            annotations: vec![],
            cursor_sync: "Off".into(),
            editable: false,
            elements: BTreeMap::new(),
            // Start with a hidden row for panels that come before the first title
            layout: RowsLayout {
                rows: vec![RowsLayoutRow::hidden()],
            },
            links: vec![],
            live_now: false,
            preload: false,
            tags: vec![],
            time_settings: TimeSettings::default(),
            title: title.into(),
            variables: vec![],
        }
    }

    pub fn uid(&self) -> &str {
        &self.metadata.name
    }
}

impl RowsLayoutRow {
    fn new(title: impl Into<String>) -> Self {
        Self {
            title: title.into(),
            collapse: false,
            hide_header: false,
            layout: GridLayout::default(),
        }
    }

    // TODO delete?
    fn hidden() -> Self {
        Self {
            hide_header: true,
            ..Self::new("")
        }
    }
}

impl Default for TimeSettings {
    fn default() -> Self {
        Self {
            auto_refresh: "1h".into(),
            auto_refresh_intervals: vec![
                "5s".into(),
                "10s".into(),
                "30s".into(),
                "1m".into(),
                "5m".into(),
                "15m".into(),
                "30m".into(),
                "1h".into(),
                "2h".into(),
                "1d".into(),
            ],
            fiscal_year_start_month: 0,
            from: "now-2w".into(),
            hide_timepicker: false,
            timezone: "browser".into(),
            to: "now".into(),
        }
    }
}

impl Default for PieChartOptions {
    fn default() -> Self {
        Self {
            display_labels: vec!["percent".into()],
            legend: Legend::default(),
            pie_type: "pie".into(),
            reduce_options: PieChartReduceOptions::default(),
            sort: "desc".into(),
        }
    }
}

impl Default for PieChartReduceOptions {
    fn default() -> Self {
        Self {
            calcs: vec![],
            fields: "".into(),
            values: true,
        }
    }
}

impl Default for Legend {
    fn default() -> Self {
        Self {
            calcs: vec![],
            display_mode: "list".into(),
            placement: "bottom".into(),
            show_legend: true,
        }
    }
}

impl Default for LogOptions {
    fn default() -> Self {
        Self {
            dedup_strategy: "none".into(),
            details_mode: "inline".into(),
            enable_infinite_scrolling: false,
            enable_log_details: false,
            prettify_log_message: false,
            show_common_labels: false,
            show_labels: false,
            show_time: true,
            sort_order: SortOrder::Descending,
            wrap_log_message: true,
        }
    }
}

impl Default for ScaleDistribution {
    fn default() -> Self {
        Self {
            type_: "linear".into(),
            log: None,
        }
    }
}

impl Default for CustomVariableSelection {
    fn default() -> Self {
        Self::single("")
    }
}

impl From<TextVariable> for Variable {
    fn from(v: TextVariable) -> Self {
        Self::TextVariable(v)
    }
}

impl From<AdhocVariable> for Variable {
    fn from(v: AdhocVariable) -> Self {
        Self::AdhocVariable(v)
    }
}

impl From<CustomVariable> for Variable {
    fn from(v: CustomVariable) -> Self {
        Self::CustomVariable(v)
    }
}

impl From<QueryVariable> for Variable {
    fn from(v: QueryVariable) -> Self {
        Self::QueryVariable(v)
    }
}

impl From<TransformationKind> for Transformation {
    fn from(t: TransformationKind) -> Self {
        let kind = match &t {
            TransformationKind::PartitionByValues { .. } => "partitionByValues",
            TransformationKind::RenameByRegex { .. } => "renameByRegex",
            TransformationKind::CalculateField(_) => "calculateField",
        };
        Self {
            kind: kind.into(),
            spec: t,
        }
    }
}

impl Serialize for TargetFormat {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        match self {
            Self::Timeseries => serializer.serialize_i32(0),
            Self::Table => serializer.serialize_i32(1),
        }
    }
}

impl Serialize for SortOrder {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        match self {
            Self::Descending => serializer.serialize_str("Descending"),
            Self::Ascending => serializer.serialize_str("Ascending"),
        }
    }
}

impl Serialize for CustomVariableSelection {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: Serializer,
    {
        #[derive(Serialize)]
        struct Current<'a, T> {
            text: &'a T,
            value: &'a T,
        }

        match self {
            Self::Single(s) => Current { text: s, value: s }.serialize(serializer),
            Self::Multiple { value } => Current { text: value, value }.serialize(serializer),
        }
    }
}

impl CustomVariable {
    pub fn new(
        label: impl Into<String>,
        name: impl Into<String>,
        values: impl IntoIterator<Item = impl Display>,
    ) -> Self {
        Self {
            label: label.into(),
            name: name.into(),
            query: values.into_iter().join(","),
            ..Self::default()
        }
    }

    #[must_use]
    pub fn with_multi_select(self) -> Self {
        Self {
            multi: true,
            ..self
        }
    }

    #[must_use]
    pub fn with_selected(self, selected: impl Iterator<Item = String>) -> Self {
        Self {
            current: CustomVariableSelection::multi(selected),
            ..self
        }
    }

    #[must_use]
    pub fn with_all_selected(self) -> Self {
        Self {
            current: CustomVariableSelection::Multiple {
                value: self.query.split(",").map(str::to_string).collect(),
            },
            ..self
        }
    }
}

impl QueryVariable {
    pub fn new(label: impl Into<String>, name: impl Into<String>, sql: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            name: name.into(),
            query: DataQuery::table(sql),
            ..Self::default()
        }
    }

    #[must_use]
    pub fn with_sort(self, sort: VariableSortOrder) -> Self {
        Self { sort, ..self }
    }

    #[must_use]
    pub fn with_include_all(self) -> Self {
        Self {
            include_all: true,
            ..self
        }
    }

    #[must_use]
    pub fn with_all_option(self) -> Self {
        Self {
            all_value: "'<all>'".into(),
            ..self
        }
    }
}

impl TextVariable {
    pub fn new(label: impl Into<String>, name: impl Into<String>) -> Self {
        Self {
            label: label.into(),
            name: name.into(),
            ..Self::default()
        }
    }
}

impl CustomVariableSelection {
    pub fn single(selected: impl Display) -> Self {
        Self::Single(selected.to_string())
    }

    pub fn multi(selected: impl IntoIterator<Item = impl std::fmt::Display>) -> Self {
        Self::Multiple {
            value: selected.into_iter().map(|s| s.to_string()).collect(),
        }
    }
}

impl DataQuery {
    pub fn timeseries(sql: impl Into<String>) -> Self {
        Self {
            group: "grafana-bigquery-datasource",
            version: "v0",
            format: TargetFormat::Timeseries,
            editor_mode: EditorMode::default(),
            raw_query: true,
            raw_sql: sql.into(),
        }
    }

    pub fn table(sql: impl Into<String>) -> Self {
        Self {
            group: "grafana-bigquery-datasource",
            version: "v0",
            format: TargetFormat::Table,
            editor_mode: EditorMode::default(),
            raw_query: true,
            raw_sql: sql.into(),
        }
    }
}

impl Panel {
    fn new(
        title: impl Into<String>,
        viz_group: &'static str,
        options: VizOptions,
        height: u32,
    ) -> Self {
        Self {
            // The id is set when the panel is added to a dashboard
            id: 0,
            title: title.into(),
            description: String::default(),
            links: vec![],
            data: QueryGroup {
                queries: vec![],
                query_options: QueryOptions::default(),
                transformations: vec![],
            },
            viz_config: VizConfig {
                group: viz_group,
                // Grafana fills this in
                version: String::default(),
                options,
                field_config: FieldConfig::default(),
            },
            height,
        }
    }

    fn new_with_query(title: impl Into<String>, query: DataQuery) -> Self {
        let mut panel = Self::new(
            title,
            "timeseries",
            VizOptions::TimeSeries(TimeseriesOptions::default()),
            8,
        );
        panel.data.queries.push(PanelQuery {
            hidden: false,
            ref_id: "A".into(),
            query,
        });
        panel.data.query_options.interval = Some("1d".into());
        panel
    }

    /// Create a new time series panel
    pub fn new_timeseries(title: impl Into<String>, sql: String) -> Self {
        Self::new_with_query(title, DataQuery::table(sql))
    }

    /// Create a new time series panel from query in timeseries format
    ///
    /// This will create a timeseries panel using the following logic
    ///
    /// * There must be a time column that's in the GROUP BY list.
    ///   This typically comes from the grafana `$__timeGroup` function.
    /// * Other GROUP BY columns are used to group the values.
    /// * The non-GROUP BY columns define values.
    /// * The total number of lines is `distinct_group_by_values * num_non_group_by_columns`
    ///
    /// For example:
    /// ```text
    /// -----------------------------------------------------------
    /// | time       | make | model    | units sold | test drives |
    /// -----------------------------------------------------------
    /// | 2026-01-01 | Honda | Civic   | 10         | 100         |
    /// | 2026-01-01 | Chevy | Blazer  | 20         | 140         |
    /// | 2026-01-01 | Chevy | Equinox | 15         | 200         |
    /// | ...        | ...   | ...     | ...        | ..          |
    /// -----------------------------------------------------------
    /// ```
    ///
    /// Will create 6 lines:
    ///   * Honda Civic units sold
    ///   * Chevy Blazer units sold
    ///   * Chevy Equinox units sold
    ///   * Honda Civic test drives
    ///   * Chevy Blazer test drives
    ///   * Chevy Equinox test drives
    pub fn new_timeseries_from_timeseries_query(title: impl Into<String>, sql: String) -> Self {
        Self::new_with_query(title, DataQuery::timeseries(sql))
    }

    /// Create a new time series panel, grouped using one column value
    pub fn new_grouped_timeseries(
        title: impl Into<String>,
        sql: String,
        value_column: impl Into<String>,
        group_column: impl Into<String>,
    ) -> Self {
        let value_column = value_column.into();
        let mut panel = Self::new_timeseries(title, sql);
        panel.data.transformations = vec![
            TransformationKind::PartitionByValues {
                fields: vec![group_column.into()],
                keep_fields: true,
            }
            .into(),
            // Fixup the field names for better legend labels
            TransformationKind::RenameByRegex {
                regex: format!("{value_column} (.*)"),
                rename_pattern: "$1".into(),
            }
            .into(),
        ];
        panel
    }

    pub fn new_piechart(title: impl Into<String>, sql: String) -> Self {
        let mut panel = Self::new(
            title,
            "piechart",
            VizOptions::PieChart(PieChartOptions::default()),
            8,
        );
        panel.data.queries.push(PanelQuery {
            hidden: false,
            ref_id: "A".into(),
            query: DataQuery::table(sql),
        });
        panel.data.query_options.interval = Some("1d".into());
        panel
    }

    pub fn new_log(title: impl Into<String>, sql: String) -> Self {
        let mut panel = Self::new(title, "logs", VizOptions::Logs(LogOptions::default()), 20);
        panel.data.queries.push(PanelQuery {
            hidden: false,
            ref_id: "A".into(),
            query: DataQuery::table(sql),
        });
        panel
    }

    pub fn new_text(content: impl Into<String>) -> Self {
        Self::new(
            "",
            "text",
            VizOptions::Text(TextOptions {
                content: content.into(),
                mode: "markdown".into(),
            }),
            8,
        )
    }

    fn field_config(&mut self) -> &mut FieldConfigDefaults {
        &mut self.viz_config.field_config.defaults
    }

    fn custom(&mut self) -> &mut FieldConfigCustom {
        self.field_config()
            .custom
            .get_or_insert_with(Default::default)
    }

    #[must_use]
    pub fn with_height(mut self, height: u32) -> Self {
        self.height = height;
        self
    }

    #[must_use]
    pub fn with_interval(mut self, interval: impl Into<String>) -> Self {
        self.data.query_options.interval = Some(interval.into());
        self
    }

    #[must_use]
    pub fn with_axis_label(mut self, label: impl Into<String>) -> Self {
        self.custom().axis_label = label.into();
        self
    }

    #[must_use]
    pub fn with_unit(mut self, unit: Unit) -> Self {
        self.field_config().unit = Some(unit);
        self
    }

    #[must_use]
    pub fn with_log_distribution(mut self, base: u32) -> Self {
        self.custom().scale_distribution = ScaleDistribution {
            type_: "log".into(),
            log: Some(base),
        };
        self
    }

    #[must_use]
    pub fn with_link(mut self, title: impl Into<String>, url: impl Into<String>) -> Self {
        self.field_config().links.push(DataLink {
            url: url.into(),
            target_blank: true,
            one_click: true,
            title: title.into(),
        });
        self
    }

    #[must_use]
    pub fn with_label_color(
        mut self,
        label: impl Into<String>,
        i: usize,
        for_unique_users: bool,
    ) -> Self {
        self.viz_config
            .field_config
            .overrides
            .push(FieldConfigOverride {
                matcher: FieldConfigOverrideMatcher {
                    id: "byName".into(),
                    options: label.into(),
                },
                properties: vec![dashboard_count_color(i, for_unique_users)],
            });
        self
    }

    #[must_use]
    pub fn with_soft_limits(mut self, min: u32, max: u32) -> Self {
        let custom = self.custom();
        custom.axis_soft_min = min;
        custom.axis_soft_max = max;
        self
    }

    #[must_use]
    pub fn with_details(mut self) -> Self {
        if let VizOptions::Logs(options) = &mut self.viz_config.options {
            options.enable_log_details = true;
        }
        self
    }
}

/// All dashboards for a team
pub struct TeamDashboards {
    pub team_name: &'static str,

    /// Main dashboard
    pub main: Dashboard,

    /// Extra dashboards for the team.
    ///
    /// These are typically dashboards with extra details
    /// for the panels on the main dashboard.
    pub extra: Vec<Dashboard>,
}

pub struct TeamDashboardsBuilder {
    pub team_name: &'static str,

    pub main: DashboardBuilder,
    pub extra: Vec<Dashboard>,
}

impl TeamDashboardsBuilder {
    pub fn new(config: &TeamConfig) -> Self {
        Self {
            team_name: config.team_name,
            main: DashboardBuilder::main(config),
            extra: vec![],
        }
    }

    /// Get UID for an extra dashboard
    ///
    /// slug matches the uid without the `[team_slug]-` prefix.
    pub fn extra_dashboard_uid(&self, dashboard_slug: &str) -> Result<String> {
        let prefix = format!("{}-", slug(self.team_name));
        for d in self.extra.iter() {
            match d.uid().strip_prefix(&prefix) {
                Some(remaining) if remaining == dashboard_slug => {
                    return Ok(d.uid().to_string());
                }
                _ => (),
            }
        }
        bail!("Can't find dashboard with slug '{dashboard_slug}'");
    }

    pub fn finish(self) -> TeamDashboards {
        TeamDashboards {
            team_name: self.team_name,
            main: self.main.dashboard,
            extra: self.extra,
        }
    }
}

/// Helper to build a single dashboard
pub struct DashboardBuilder {
    pub dashboard: Dashboard,
    // Position in the current row layout
    col: u32,
    row: u32,
    current_row_height: u32,
}

impl DashboardBuilder {
    /// Start building a new dashboard
    ///
    /// `slug` identifies the dashboard and will be used to generate URLs.
    /// It must be unique among all dashboards for the team.
    pub fn new(config: &TeamConfig, slug: &str, title: &str) -> Self {
        let uid = config.dashboard_slug(slug);
        let title = format!("{} - {title}", config.team_name);

        Self {
            dashboard: Dashboard::new(uid, title),
            col: 0,
            row: 0,
            current_row_height: 0,
        }
    }

    pub fn main(config: &TeamConfig) -> Self {
        DashboardBuilder::new(config, "main", "Main Dashboard")
    }

    pub fn add_variable(&mut self, v: impl Into<Variable>) {
        self.dashboard.variables.push(v.into());
    }

    /// Add an `application` variable that the user can select
    pub fn add_application_variable(&mut self) {
        let first_application = Application::all().next().unwrap();

        self.add_variable(CustomVariable {
            label: "Application".into(),
            name: "application".into(),
            query: Application::all()
                .map(|a| format!("{a} : {}", a.slug()))
                .collect::<Vec<_>>()
                .join(","),
            current: CustomVariableSelection::single(first_application.slug()),
            ..CustomVariable::default()
        });
    }

    /// Add an `channel` variable that the user can select a release channel from
    pub fn add_channel_variable(&mut self) {
        self.add_variable(CustomVariable {
            label: "Channel".into(),
            name: "channel".into(),
            multi: false,
            query: "nightly,beta,release".into(),
            ..CustomVariable::default()
        });
    }

    /// Start a new titled row.  Following panels will be added to it.
    pub fn add_panel_title(&mut self, title: impl Into<String>) {
        let title = title.into();
        let rows = &mut self.dashboard.layout.rows;
        match rows.last_mut() {
            // Reuse the initial hidden row if nothing has been added to it
            Some(row) if row.hide_header && row.layout.items.is_empty() => {
                row.title = title;
                row.hide_header = false;
            }
            _ => rows.push(RowsLayoutRow::new(title)),
        }
        self.col = 0;
        self.row = 0;
        self.current_row_height = 0;
    }

    pub fn add_panel_third(&mut self, p: impl Into<Panel>) {
        if self.col > 16 {
            self.start_new_row();
        }
        let p = p.into();
        self.current_row_height = max(self.current_row_height, p.height);
        self.push_panel(p, self.col, self.row, 8);
        self.col += 8;
    }

    pub fn add_panel_full(&mut self, p: impl Into<Panel>) {
        self.start_new_row();
        let p = p.into();
        let height = p.height;
        self.push_panel(p, self.col, self.row, 24);
        self.row += height;
    }

    pub fn start_new_row(&mut self) {
        self.row += self.current_row_height;
        self.current_row_height = 0;
        self.col = 0;
    }

    /// Add a panel to the current row layout
    fn push_panel(&mut self, mut p: Panel, x: u32, y: u32, width: u32) {
        let id = self.dashboard.elements.len() + 1;
        let name = format!("panel-{id}");
        p.id = id;
        let height = p.height;
        self.dashboard.elements.insert(name.clone(), p);

        let row = self
            .dashboard
            .layout
            .rows
            .last_mut()
            .expect("dashboards always have a row");
        row.layout.items.push(GridLayoutItem {
            x,
            y,
            width,
            height,
            element: ElementReference {
                kind: "ElementReference",
                name,
            },
        });
    }
}

impl Dashboard {
    /// Construct a JSON value from this dashboard
    pub fn to_value(&self) -> Result<serde_json::Value> {
        let mut json = serde_json::to_value(self)?;
        fixup_json(&mut json);
        // Sort objects keys for consistency
        json.sort_all_objects();
        Ok(json)
    }
}

/// Fixup JSON values to match the format that Grafana expects
///
/// This is needed because Grafana uses a Kubernetes-style schema where all objects get a `kind`
/// field and the data is stored in the `spec` field. This is true even for fields that can only
/// store one kind of data, i.e. a struct instead of an enum.
///
/// `serde` can help us a bit by generating the `kind` field using `#[serde(tag="kind")]`.
/// This function does the rest, by moving the other data into a new object in the `spec` field.
///
/// One last wrinkle is that some data stays in the outer struct, next to `kind` and `spec`.
/// This is mainly `group` and `version` which are used to identify plugins.
fn fixup_json(value: &mut serde_json::Value) {
    match value {
        serde_json::Value::Array(values) => {
            for v in values.iter_mut() {
                fixup_json(v);
            }
        }
        serde_json::Value::Object(inner) => {
            // fixup inner values
            for v in inner.values_mut() {
                fixup_json(v);
            }

            // Don't do anything if the `spec` field is already present.
            // This indicates that the object already has the correct format.
            if inner.contains_key("spec") {
                return;
            }
            // Also don't do anything for ElementReference, which has a unique format
            if inner
                .get("kind")
                .is_some_and(|key| key == "ElementReference")
            {
                return;
            }

            if let Some((kind_key, kind)) = inner.remove_entry("kind") {
                let mut outer = serde_json::Map::new();

                // Move `group` and `version` fields, if present to the outer struct.
                move_field(inner, &mut outer, "group");
                move_field(inner, &mut outer, "version");

                if kind == "Dashboard" {
                    // The top-level Dashboard object has a couple more fields that live in the
                    // outer struct.
                    move_field(inner, &mut outer, "apiVersion");
                    move_field(inner, &mut outer, "metadata");
                }

                outer.insert(kind_key, kind);
                outer.insert("spec".into(), mem::take(value));
                *value = serde_json::Value::Object(outer);
            }
        }
        _ => (),
    }
}

fn move_field(
    from: &mut serde_json::Map<String, serde_json::Value>,
    to: &mut serde_json::Map<String, serde_json::Value>,
    key: &str,
) {
    if let Some((key, value)) = from.remove_entry(key) {
        to.insert(key, value);
    }
}
