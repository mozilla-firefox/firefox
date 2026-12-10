# Contributing to Layout/Style

## General

Check out the general {doc}`guidance </contributing/reviews>`.

## Performance optimizations

If you’d like to contribute a patch that optimizes the style & layout performance,
that’s great! However, optimization patches tend to take significantly longer
to review. Below is the list of questions and considerations that would help us
complete an optimization review - please consider them and try to directly address
them in your review. If you aren’t sure what to write, we welcome you to discuss it
on the [Layout team channel on Matrix](https://matrix.to/#/#layout:mozilla.org) -
discussing design intention directly is easier than decoding it through code.

### Benefits

What are we gaining?

* Is it:
  * A well-known benchmark (e.g. Speedometer)?
  * User-reported perf bottleneck in the field?
  * Synthetic microbenchmark?
* How big is the gain? Is it above the noise threshold?
  * 0.1%?, 3%?
  * Quadratic/Exponential behaviour to linear behaviour?
    * When does the quadratic cost kick in? With e.g. 1000 elements (realistic), or
      1 million (less realistic)?
  * Does it address a noticeable performance issue on a real website?
* How general is the gain?
  * We avoid optimizing for hyper-specific scenarios, even if it’s for a well-known
    benchmark.
  * If the trigger condition for the optimization to activate carries many conditionals,
    try reducing them.
  * If you believe that the combination of conditions is in fact common out in the field,
    please provide examples in the field. E.g. Is it a pattern employed by a popular
    component library?

### Correctness

Perf gain means nothing if it generates wrong results. We need to be convinced of this.

* A {doc}`try run </tools/try/index>` with relevant tests is a given.
  * There are useful layout/style focused {doc}`presets </tools/try/presets>`.
  * However, while passing existing tests is encouraging, it is not proof of correctness.
  * We regularly discover bugs that slip through the tests, and create new tests.
* Attempt to break the optimization:
  * Check conditionals that the optimization adds.
  * Also check conditionals that the surrounding code does.
  * Then, create testcases with permutations of those conditionals, and ensure that the
    output is as expected.
  * It is often helpful for reviewers to see test cases used for verifying correctness, to
    build confidence and/or identify missing coverage.
* Attempt to corroborate the optimization:
  * Does a similar optimization get carried out elsewhere in the codebase?
  * Can the optimization hold against the prescriptive definitions in the related spec?
    * Searching MDN for related properties can be helpful because it often links the spec.
    * This is hard, since the spec text tends to be dense, but it gives us a big confidence
      boost.

### Cost & Ownership

Most optimizations, unfortunately, aren't free. A landable optimization must have benefits
that outweigh the cost.

* Maintainability is often the main issue.
  * Optimizations add assumptions about data they’re handling.
  * Unspoken assumptions are costly to discover down the line.
  * Documentation of assumptions tends to help, but to a limited degree.
    * Comments that describe the design intention are more helpful than those that repeat
      what the code does.
* Consider the possibility of regressions and their costs. Nobody’s perfect - both the patch
  author and the reviewer may miss something.
  * Ideally, everyone would understand every submitted patch to fix regressions in it, but this is hard.
  * So, it's likely that we will reach out to you for help.
  * We’d like to resolve any real site breakage as soon as possible.
    * A high severity regression may cause the patch to be backed out, if it is not fixed in
      a timely manner.
  * A note of caution: Adding more special casing is not a plan.
    * This may kill the optimization.
    * It also aggravates maintainability issues.

### Volume

While timely reviews are important, we have many (long) queues to process through these days,
so please avoid submitting many patches at once - Prioritize patches with significant wins and
high confidence.
