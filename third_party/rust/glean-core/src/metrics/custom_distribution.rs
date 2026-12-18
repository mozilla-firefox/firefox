// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

use std::mem;
use std::sync::Arc;

use crate::common_metric_data::{CommonMetricDataInternal, MetricLabel};
use crate::error_recording::{test_get_num_recorded_errors, ErrorType};
use crate::histogram::{Bucketing, Histogram, HistogramType, LinearOrExponential};
use crate::metrics::{DistributionData, Metric, MetricType};
use crate::Glean;
use crate::{CommonMetricData, TestGetValue};

/// A custom distribution metric.
#[derive(Clone, Debug)]
pub struct CustomDistributionMetric {
    meta: Arc<CommonMetricDataInternal>,
    range_min: u64,
    range_max: u64,
    bucket_count: u64,
    histogram_type: HistogramType,
}

/// Create a snapshot of the histogram.
///
/// The snapshot can be serialized into the payload format.
pub(crate) fn snapshot<B: Bucketing>(hist: &Histogram<B>) -> DistributionData {
    DistributionData {
        values: hist.snapshot_values(),
        sum: hist.sum(),
        count: hist.count(),
    }
}

impl MetricType for CustomDistributionMetric {
    fn meta(&self) -> &CommonMetricDataInternal {
        &self.meta
    }

    fn with_name(&self, name: String) -> Self {
        let mut meta = (*self.meta).clone();
        meta.inner.name = name;
        Self {
            meta: Arc::new(meta),
            range_min: self.range_min,
            range_max: self.range_max,
            bucket_count: self.bucket_count,
            histogram_type: self.histogram_type,
        }
    }

    fn with_label(&self, label: MetricLabel) -> Self {
        let mut meta = (*self.meta).clone();
        meta.inner.label = Some(label);
        Self {
            meta: Arc::new(meta),
            range_min: self.range_min,
            range_max: self.range_max,
            bucket_count: self.bucket_count,
            histogram_type: self.histogram_type,
        }
    }
}

// IMPORTANT:
//
// When changing this implementation, make sure all the operations are
// also declared in the related trait in `../traits/`.
impl CustomDistributionMetric {
    /// Creates a new memory distribution metric.
    pub fn new(
        meta: CommonMetricData,
        range_min: u64,
        range_max: u64,
        bucket_count: u64,
        histogram_type: HistogramType,
    ) -> Self {
        Self {
            meta: Arc::new(meta.into()),
            range_min,
            range_max,
            bucket_count,
            histogram_type,
        }
    }

    /// Accumulates the provided signed samples in the metric.
    ///
    /// This is required so that the platform-specific code can provide us with
    /// 64 bit signed integers if no `u64` comparable type is available.
    ///
    /// # Arguments
    ///
    /// - `samples` - The vector holding the samples to be recorded by the metric.
    pub fn accumulate_samples(&self, samples: Vec<u64>) {
        let metric = self.clone();
        crate::launch_with_glean(move |glean| metric.accumulate_samples_sync(glean, &samples))
    }

    /// Accumulates precisely one signed sample and appends it to the metric.
    ///
    /// Signed is required so that the platform-specific code can provide us with a
    /// 64 bit signed integer if no `u64` comparable type is available. This
    /// will take care of filtering and reporting errors.
    ///
    /// # Arguments
    ///
    /// - `sample` - The singular sample to be recorded by the metric.
    pub fn accumulate_single_sample(&self, sample: u64) {
        let metric = self.clone();
        crate::launch_with_glean(move |glean| metric.accumulate_samples_sync(glean, &[sample]))
    }

    /// Accumulates the provided sample in the metric synchronously.
    ///
    /// See [`accumulate_samples`](Self::accumulate_samples) for details.
    #[doc(hidden)]
    pub fn accumulate_samples_sync(&self, glean: &Glean, samples: &[u64]) {
        if !self.should_record(glean) {
            return;
        }

        // Generic accumulation function to handle the different histogram types.
        fn accumulate<B: Bucketing, F>(samples: &[u64], mut hist: Histogram<B>, metric: F) -> Metric
        where
            F: Fn(Histogram<B>) -> Metric,
        {
            for &sample in samples.iter() {
                hist.accumulate(sample);
            }
            metric(hist)
        }

        glean
            .storage()
            .record_with(glean, &self.meta, |old_value| match self.histogram_type {
                HistogramType::Linear => {
                    let hist = if let Some(Metric::CustomDistributionLinear(hist)) = old_value {
                        hist
                    } else {
                        Histogram::linear(
                            self.range_min,
                            self.range_max,
                            self.bucket_count as usize,
                        )
                    };
                    accumulate(samples, hist, Metric::CustomDistributionLinear)
                }
                HistogramType::Exponential => {
                    let hist = if let Some(Metric::CustomDistributionExponential(hist)) = old_value
                    {
                        hist
                    } else {
                        Histogram::exponential(
                            self.range_min,
                            self.range_max,
                            self.bucket_count as usize,
                        )
                    };
                    accumulate(samples, hist, Metric::CustomDistributionExponential)
                }
            });
    }

    /// Gets the currently stored histogram.
    #[doc(hidden)]
    pub fn get_value<'a, S: Into<Option<&'a str>>>(
        &self,
        glean: &Glean,
        ping_name: S,
    ) -> Option<DistributionData> {
        let queried_ping_name = ping_name
            .into()
            .unwrap_or_else(|| &self.meta().inner.send_in_pings[0]);

        match glean.storage().get_metric(
            #[cfg(not(feature = "sqlite"))]
            glean,
            self.meta(),
            queried_ping_name,
        ) {
            Some(Metric::CustomDistributionExponential(hist)) => Some(snapshot(&hist)),
            Some(Metric::CustomDistributionLinear(hist)) => Some(snapshot(&hist)),
            _ => None,
        }
    }

    /// **Exported for test purposes.**
    ///
    /// Gets the number of recorded errors for the given metric and error type.
    ///
    /// # Arguments
    ///
    /// * `error` - The type of error
    ///
    /// # Returns
    ///
    /// The number of errors reported.
    pub fn test_get_num_recorded_errors(&self, error: ErrorType) -> u32 {
        crate::block_on_dispatcher();

        crate::core::with_glean(|glean| {
            test_get_num_recorded_errors(glean, self.meta(), error).unwrap_or(0)
        })
    }

    /// **Experimental:** Start a new histogram buffer associated with this custom distribution metric.
    ///
    /// A histogram buffer accumulates in-memory.
    /// Data is recorded into the metric on drop.
    pub fn start_buffer(&self) -> LocalCustomDistribution<'_> {
        LocalCustomDistribution::new(self)
    }

    fn commit_histogram(&self, histogram: Histogram<LinearOrExponential>) {
        let metric = self.clone();
        crate::launch_with_glean(move |glean| {
            glean
                .storage()
                .record_with(glean, &metric.meta, move |old_value| {
                    match metric.histogram_type {
                        HistogramType::Linear => {
                            let mut hist =
                                if let Some(Metric::CustomDistributionLinear(hist)) = old_value {
                                    hist
                                } else {
                                    Histogram::linear(
                                        metric.range_min,
                                        metric.range_max,
                                        metric.bucket_count as usize,
                                    )
                                };

                            hist._merge(&histogram);
                            Metric::CustomDistributionLinear(hist)
                        }
                        HistogramType::Exponential => {
                            let mut hist = if let Some(Metric::CustomDistributionExponential(
                                hist,
                            )) = old_value
                            {
                                hist
                            } else {
                                Histogram::exponential(
                                    metric.range_min,
                                    metric.range_max,
                                    metric.bucket_count as usize,
                                )
                            };

                            hist._merge(&histogram);
                            Metric::CustomDistributionExponential(hist)
                        }
                    }
                });
        });
    }
}

impl TestGetValue for CustomDistributionMetric {
    type Output = DistributionData;

    /// **Test-only API (exported for FFI purposes).**
    ///
    /// Gets the currently stored value as an integer.
    ///
    /// This doesn't clear the stored value.
    ///
    /// # Arguments
    ///
    /// * `ping_name` - the optional name of the ping to retrieve the metric
    ///                 for. Defaults to the first value in `send_in_pings`.
    ///
    /// # Returns
    ///
    /// The stored value or `None` if nothing stored.
    fn test_get_value(&self, ping_name: Option<String>) -> Option<DistributionData> {
        crate::block_on_dispatcher();
        crate::core::with_glean(|glean| self.get_value(glean, ping_name.as_deref()))
    }
}

/// **Experimental:** A histogram buffer associated with a specific instance of a [`CustomDistributionMetric`].
///
/// Accumulation happens in-memory.
/// Data is merged into the metric on [`Drop::drop`].
pub struct LocalCustomDistribution<'a> {
    histogram: Histogram<LinearOrExponential>,
    metric: &'a CustomDistributionMetric,
}

impl<'a> LocalCustomDistribution<'a> {
    /// Create a new histogram buffer referencing the custom distribution it will record into.
    fn new(metric: &'a CustomDistributionMetric) -> Self {
        let histogram = match metric.histogram_type {
            HistogramType::Linear => Histogram::<LinearOrExponential>::_linear(
                metric.range_min,
                metric.range_max,
                metric.bucket_count as usize,
            ),
            HistogramType::Exponential => Histogram::<LinearOrExponential>::_exponential(
                metric.range_min,
                metric.range_max,
                metric.bucket_count as usize,
            ),
        };
        Self { histogram, metric }
    }

    /// Accumulates one sample into the histogram.
    ///
    /// The provided sample must be in the "unit" declared by the instance of the metric type
    /// (e.g. if the instance this method was called on is using [`crate::TimeUnit::Second`], then
    /// `sample` is assumed to be in seconds).
    ///
    /// Accumulation happens in-memory only.
    pub fn accumulate(&mut self, sample: u64) {
        self.histogram.accumulate(sample)
    }

    /// Abandon this histogram buffer and don't commit accumulated data.
    pub fn abandon(mut self) {
        self.histogram.clear();
    }
}

impl Drop for LocalCustomDistribution<'_> {
    fn drop(&mut self) {
        if self.histogram.is_empty() {
            return;
        }

        // We want to move that value.
        // A `0/0` histogram doesn't allocate.
        let empty = Histogram::_linear(0, 0, 0);
        let buffer = mem::replace(&mut self.histogram, empty);
        self.metric.commit_histogram(buffer);
    }
}
