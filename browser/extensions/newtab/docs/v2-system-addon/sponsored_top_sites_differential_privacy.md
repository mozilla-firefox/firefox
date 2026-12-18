---
myst:
  enable_extensions: ["dollarmath", "amsmath"]
---

<script>window.MathJax = { options: { processHtmlClass: "math" } };</script>
<style>
  div.math:has(> span.eqno) { display: flex; align-items: center; }
  div.math > span.eqno { order: 1; }
  div.math:has(> span.eqno) > mjx-container { flex: 1; margin: 0; }
</style>

# Relevant Tiles Differential Privacy

This document provides the technical differential privacy details of our relevant tiles implementation, in particular the choice of privacy unit and the privacy composition. We first introduce our notation and connect it to the parameters in the codebase and remote settings. Next, we apply this notation to define the implemented algorithm. Finally, we define our privacy unit and give the privacy accounting of the algorithm, using zCDP as the privacy measure.

## Notation

Let $\mathcal{X}$ denote a user's browsing history, a list of domain visits and their corresponding timestamps. Our implementation only uses non-sensitive domains according to Mozilla policies, but for simplicity of exposition we do not distinguish between domain types here.

The values of these parameters are delivered to the client through remote settings. Each advertiser is scored with a strategy, a set of scoring parameters that can be shared by many advertisers or specific to one. We first connect them to the simpler variable names used throughout this document, where the parameters of advertiser $a_i$ are those of its strategy.

| Remote setting | Notation |
| --- | --- |
| `targets` | $\{\, a_i : D_i = \{d^i_1, \dots, d^i_{n_i}\} \,\}$ |
| *Strategy of advertiser $a_i$* | |
| `lookback_days` | $\ell_i$ |
| `recency_halflife_days` | $\ln(2) / \lambda_i$ |
| `repeat_visit_weight` | $p_i \in [0, 1)$ |
| `normalization_cap` | $n_{c,i}$ |
| `privacy_parameter` | $\eta_i$ |

Each target is an advertiser $a_i$ together with its list of related sites $D_i = \{d^i_1, \dots, d^i_{n_i}\}$. The top-level strategy fields of the remote settings record form the default strategy, `strategies` defines named strategies that override some of these fields, and `target_strategies` assigns an advertiser to a named strategy; advertisers that are not assigned use the default strategy.

For a domain $d$, let $A(d) = \{\, i : d \in D_i \,\}$ denote the advertisers whose related sites lists contain $d$. Next, we define the overlap of advertiser $a_i$, $\kappa_i$, to be the most any domain in its related sites list appears across the related sites lists,

$$
\kappa_i = \max\Bigl(1,\; \max_{d \in D_i} |A(d)|\Bigr).
$$

More plainly, $\kappa_i$ is the maximum number of advertiser relevance scores that can be affected by visits to a single domain in the related sites list of $a_i$.

Finally, for a domain $d$, let $N_j(\mathcal{X}, d)$ denote the number of visits to $d$ made $j$ days ago, where a visit to $d$ means a visit to any URL with prefix $d$, so all links within it are included. Days are UTC calendar days, with $j = 0$ denoting the current day, which is included, so that $j < \ell_i$ ranges over $j = 0, 1, \dots, \ell_i - 1$.

## Relevance scoring

We now define the implemented algorithm using this notation. It proceeds in three steps: score each domain, aggregate domain scores into an advertiser score, and add noise before release. Each step uses the parameters of the advertiser being scored.

**Domain relevance.** For a domain $d$ and advertiser $a_i$, the relevance score $r_i(\mathcal{X}, d)$ is a recency-weighted measure of how often the domain was visited over the advertiser's lookback window,

$$
r_i(\mathcal{X}, d) = \frac{\sum_{j < \ell_i} e^{-\lambda_i \cdot j}\,\bigl(1 - p_i^{N_j(\mathcal{X}, d)}\bigr)}{\sum_{j < \ell_i} e^{-\lambda_i \cdot j}}.
$$

Each day contributes at most its weight $e^{-\lambda_i \cdot j}$, and repeat visits within a day have diminishing returns governed by $p_i$.

**Advertiser relevance.** Given an advertiser $a_i$ with related sites list $D_i$, we sum the domain scores over the list, cap the total at $n_{c,i}$, and normalize to $[0,1]$,

$$
r(\mathcal{X}, a_i) = \frac{\min\bigl(r_i(\mathcal{X}, d^i_1) + r_i(\mathcal{X}, d^i_2) + \dots + r_i(\mathcal{X}, d^i_{n_i}),\; n_{c,i}\bigr)}{n_{c,i}}.
$$

**Released scores.** At most once every 24 hours, and so at most once per day, we return

$$
r(\mathcal{X}, a_i) + \mathrm{Lap}(\sigma_i) \quad \text{for all } i, \qquad \text{where} \quad \sigma_i = \frac{\sqrt{\kappa_i}}{n_{c,i} \cdot \ell_i \cdot \eta_i}.
$$ (mechanism)

Everything after this step, including the trend fitting over previously released scores and the restriction to only returning top relevance scores, is post-processing. It may improve privacy as a whole but does not impact our rigorous differential privacy guarantees.

## Differential privacy

With the algorithm defined, we now specify the privacy unit it protects and account for the resulting privacy loss.

### Privacy unit

Mozilla never wants to learn your browsing history, hence the use of differential privacy in our relevant tiles implementation. Measuring privacy loss starts by defining the privacy unit. Recall, we defined the dataset $\mathcal{X}$ as an individual's browsing history. Our relevance scores are specific to users and there is no aggregation. If we were to define the privacy unit at the user-level, it would be the entire dataset $\mathcal{X}$. A common alternative to user-level privacy in the differential privacy literature is event-level. If we interpret that in the relevant sites context, that would mean we obscure each visit to a given site.

We felt that this definition would be too granular, and with enough data for a given user, Mozilla could begin to learn browsing history. To balance creating a relevant experience for users, and ensuring browsing history stays private, we define the privacy unit at the domain-level.
As with all other differential privacy implementations that update releases, measuring privacy loss in perpetuity becomes impractical. Over time, what is relevant to a user evolves. Our relevant tiles also need to evolve. To allow metrics to update over time, differential privacy implementations will only compose privacy loss over a set cadence. Instead, we bake this refresh cadence into the privacy unit itself and we measure the privacy loss in perpetuity. As a result, the privacy loss incurred by using more days in our lookback windows, $\ell_i$, will be better accounted for in our composition. Ultimately, this leads to our privacy unit as all visits to a domain over the course of a day.

### Differential privacy composition

We use [zCDP](https://arxiv.org/pdf/1605.02065) to measure our privacy loss. The accounting has three parts: bound how much a change in the privacy unit can move each relevance score (sensitivity), translate the noise we add into a per-score privacy loss, and then compose over the scores and days affected.

**Neighboring datasets.** Since the privacy unit is all visits to a domain over the course of a day, neighboring datasets $\mathcal{X}$ and $\mathcal{X}'$ differ by adding or removing this unit: there is a domain $d$ and a day $j$ for which $N_j(\mathcal{X}, d) \neq N_j(\mathcal{X}', d)$, and these counts can differ arbitrarily much. Different days carry different weights, which also differ between advertisers,

$$
w_{i,j} = \begin{cases} \dfrac{e^{-\lambda_i \cdot j}}{\sum_{j' < \ell_i} e^{-\lambda_i \cdot j'}} & \text{if } j < \ell_i, \\[1em] 0 & \text{otherwise,} \end{cases}
$$

so a worst-case analysis that treats all days and advertisers alike would not give tight privacy accounting. Without loss of generality, let $d$ and $j$ denote the domain and day on which $\mathcal{X}$ and $\mathcal{X}'$ differ.

**Sensitivity.** If $d$ and $j$ are the domain and day at which the datasets differ, then for every advertiser $a_i$,

$$
\bigl| r(\mathcal{X}, a_i) - r(\mathcal{X}', a_i) \bigr| \le \Delta_{i,j} = \begin{cases} w_{i,j} / n_{c,i} & \text{if } i \in A(d), \\ 0 & \text{otherwise.} \end{cases}
$$ (sensitivity)

To see this, only $r_i(\mathcal{X}, d)$ changes, and only for advertisers whose related sites list contains $d$. It changes by at most $w_{i,j}$ since day $j$ contributes a value in $[0, w_{i,j}]$ to the numerator of the domain score, and nothing once the day is outside the advertiser's lookback window. The cap and the division by $n_{c,i}$ in the advertiser score can only shrink this change, giving $w_{i,j} / n_{c,i}$.

**Privacy loss per score.** Recall that the Laplace mechanism adds noise $\mathrm{Lap}(\Delta/\varepsilon)$ and is $\varepsilon$-DP, where $\Delta$ is the sensitivity. The mechanism in {eq}`mechanism` adds noise $\mathrm{Lap}(\sigma_i)$ to the score of advertiser $a_i$, so combined with the sensitivity in {eq}`sensitivity`, the score of each advertiser $i \in A(d)$ is $\varepsilon_{i,j}$-DP for visits made $j$ days ago, where

$$
\varepsilon_{i,j} = \frac{\Delta_{i,j}}{\sigma_i} = \frac{w_{i,j} \cdot \ell_i \cdot \eta_i}{\sqrt{\kappa_i}}.
$$ (epsilon)

Note that $\varepsilon_{i,j}$ does not depend on $n_{c,i}$ or $p_i$, so only the lookback window, the half-life, and the privacy parameter of a strategy affect the privacy loss.

**Composition over scores and days.** The [exact translation](https://arxiv.org/pdf/2510.25746) of $\varepsilon$-DP Laplace is equivalent to $f(\varepsilon)$-zCDP, where $f(\varepsilon) = \varepsilon + e^{-\varepsilon} - 1$, so the score of each advertiser $i \in A(d)$ is $f(\varepsilon_{i,j})$-zCDP. Since zCDP composes additively, the privacy loss from visits to $d$ made $j$ days ago in a single release is $\rho_j(d)$-zCDP, where

$$
\rho_j(d) = \sum_{i \in A(d)} f(\varepsilon_{i,j}).
$$ (rhoj)

These visits are made $j$ days ago in the release $j$ days after they were made, and contribute to the score of advertiser $a_i$ while they remain in its lookback window, for $\ell_i$ days. Summing over those days, the total privacy loss of the privacy unit for domain $d$ is

$$
\rho(d) = \sum_{j} \rho_j(d) = \sum_{i \in A(d)} \rho_i, \qquad \text{where} \quad \rho_i = \sum_{j < \ell_i} f(\varepsilon_{i,j})
$$ (rhod)

is the total privacy loss through the score of advertiser $a_i$. Since the privacy unit can be the visits to any domain, the total privacy loss for the domain-level privacy unit is

$$
\rho = \max_d \rho(d) = \max_d \sum_{i \in A(d)} \rho_i,
$$ (total)

where the maximum is over the domains in the related sites lists, since visits to any other domain do not affect any score.

Since visits to a domain on a given day leave every lookback window after at most $\max_i \ell_i$ days, $\rho$ is the total privacy loss of that privacy unit over all releases, in perpetuity. Deleting browsing history does not reset this accounting, the deleted data is simply no longer used in any future release.

**Remark.** This accounting assumes that all parameters, strategies, and related sites lists remain the same over time. If they change, only {eq}`rhod` and {eq}`total` are affected: we compute $\rho_j(d)$ from {eq}`rhoj` each day using the parameters in effect on that day, and aggregate these daily losses appropriately to obtain the total.
