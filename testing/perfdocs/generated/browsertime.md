# Raptor Browsertime

```{contents}
:depth: 2
:local: true
```

Browsertime is a harness for running performance tests, similar to Mozilla's Raptor testing framework. Browsertime is written in Node.js and uses Selenium WebDriver to drive multiple browsers including Safari, Safari Technology Preview, Chrome, Chrome for Android, Firefox, and Firefox for Android and GeckoView-based browsers.

Source code:

- Our current Browsertime version uses the canonical repo.
- In-tree: {searchfox}`tools/browsertime` and {searchfox}`taskcluster/scripts/misc/browsertime.sh`

## Running Locally

**Prerequisites**

- A local Mozilla Repository clone with a [successful Firefox build](/setup/index.md) completed

## Running on Firefox Desktop

## Vanilla Browsertime tests

If you want to run highly customized tests, you can make use of our customizable `browsertime` test.

With this test, you can customize the page to test, test script to use, and anything else required. It will make use of default settings that Raptor uses in browsertime but these can be overridden with `--browsertime-arg` settings.

For example, here's a test on `https://www.sitespeed.io` using this custom test:

```
./mach raptor -t browsertime --browsertime-arg test_script=pageload --browsertime-arg browsertime.url=https://www.sitespeed.io --browsertime-arg iterations=3
```

That test will perform 3 iterations of the given url. Note also that we can use simplified names to make use of test scripts that are built into Raptor. You can use `pageload`, `interactive`, or provide a path to another test script.

This custom test is only available locally.

## Page-load tests

There are two ways to run performance tests through Browsertime listed below.

**Note that** `./mach browsertime` **should not be used when debugging performance issues with profiles as it does not do symbolication.**

- Raptor-Browsertime (recommended):

```
./mach raptor -t google-search
```

- Browsertime-"native":

```
./mach browsertime https://www.sitespeed.io --firefox.binaryPath '/Users/{userdir}/moz_src/mozilla-unified/obj-x86_64-apple-darwin18.7.0/dist/Nightly.app/Contents/MacOS/firefox'
```

## Benchmark tests

- Raptor-wrapped:

```
./mach raptor -t speedometer3
```

## Running on Android

To run on Android, the device needs to have Geckoview or Fenix installed on it. Our tests will only work with physical devices, and [bug 1881570](https://bugzilla.mozilla.org/show_bug.cgi?id=1881570) tracks progress for enabling virtual devices (emulators). Running either of the commands below will attempt to install locally built APKs to the device **while uninstalling/removing any existing APKs of the package on the device**, but this can be skipped by setting `MOZ_DISABLE_ADB_INSTALL=1` in your environment. When that environment variable exists, we expect the APK to be pre-installed on the device.

Running on Raptor-Browsertime (recommended):

- Running on Fenix

```
./mach raptor -t amazon --app fenix --binary org.mozilla.fenix
```

- Running on Geckoview

```
./mach raptor -t amazon --app geckoview --binary org.mozilla.geckoview_example
```

Running on vanilla Browsertime:

- Running on Fenix/Firefox Preview

```
./mach browsertime --android --browser firefox --firefox.android.package org.mozilla.fenix.debug --firefox.android.activity org.mozilla.fenix.IntentReceiverActivity https://www.sitespeed.io
```

- Running on the GeckoView Example app

```
./mach browsertime --android --browser firefox https://www.sitespeed.io
```

## Running Power Usage tests on Mobile

To gather power usage tests on mobile, you can pass `--power-test` to `./mach raptor`. This will only work if the phone is hooked up to a [supported USB power meter](https://github.com/fqueze/usb-power-profiling/tree/5a6fc823ea4dd0553f810f29a04c43a3c9c49147?tab=readme-ov-file#supported-devices).

The data output is originally in picoWattHours, but are converted to microWattHours for the Perfherder Data JSON. The power usage is from the start of the pageload until the pageComplete check in Browsertime completes.

## Running on Google Chrome

Chrome releases are tied to a specific version of ChromeDriver -- you will need to ensure the two are aligned.

There are two ways of doing this:

- Download the ChromeDriver that matches the chrome you wish to run from <https://chromedriver.chromium.org/> and specify the path:

```
./mach browsertime https://www.sitespeed.io -b chrome --chrome.chromedriverPath <PATH/TO/VERSIONED/CHROMEDRIVER>
```

- Upgrade the ChromeDriver version in `tools/browsertime/package-lock.json` (see <https://www.npmjs.com/package/@sitespeed.io/chromedriver> for versions).

Run `npm install`.

Launch vanilla Browsertime as follows:

```
./mach browsertime https://www.sitespeed.io -b chrome
```

Or for Raptor-Browsertime (use `chrome` for desktop, and `chrome-m` for mobile):

```
./mach raptor -t amazon --app chrome --browsertime-chromedriver <PATH/TO/CHROMEDRIVER>
```

On desktop, Raptor uses Chrome from its default install location.

## Running on Safari Technology Preview

Safari Technology Preview comes bundled with an appropriate `safaridriver` binary, and Browsertime (via selenium) automatically launches this.

You will need to have installed the most up-to-date application version either by updating an existing installation on your MacOS or downloading it from <https://developer.apple.com/safari/resources/> and ensure you download the one appropriate to your MacOS version

You can launch vanilla Browsertime with Safari Technology Preview as follows:

```
./mach browsertime https://www.sitespeed.io -b safari --safari.useTechnologyPreview
```

Or with Raptor-Browsertime

```
./mach raptor -t speedometer3 --app safari-tp
```

Raptor uses Safari Technology Preview from `/Applications`.

## Running Page-load tests with third party WebExtensions

Page-load tests can also be executed on both Firefox Desktop and Firefox for Android builds with a set of popular
third party extensions installed (similarly to talos-realworld-webextensions, which runs tp5 tests with a set of third
party extensions installed).

Any of the page-load tests can be executed locally with the preselected set of third party extensions installed by just
adding to the base Raptor command the additional `--conditioned-profile settled-webext` command line option.

Launch amazon tp6 page-load test on Firefox Desktop:

```
./mach raptor -t amazon --conditioned-profile settled-webext
```

Launch amazon tp6 mobile page-load test on Firefox for Android (the apk has to be pre-installed, mach raptor does detect if already installed but
it does not install it):

```
./mach raptor -t amazon --app fenix --binary org.mozilla.fenix --conditioned-profile settled-webext
```

To run these jobs on try, make sure to select the tp6 jobs that include the string `webextensions`, as an example (add `--no-push` to force try perf to only
list the jobs selected by the try perf query) to run all tp6 page-load webextensons jobs currently defined:

```
./mach try perf --full -q "'tp6 'webextensions"
```

Similarly for running tp6m (equivalent to tp6 but for mobile) on Firefox for Android builds:

```
./mach try perf --full -q "'tp6m 'webextensions"
```

The set of extensions installed are the ones listed in the `"addons"` property of the condprof customization file
{searchfox}`webext.json <testing/condprofile/condprof/customization/webext.json>` from the `testing/condprofile/condprof/customization/` directory.

All extensions listed in the `webext.json` file are expected to have been predownloaded and included in the `firefox-addons.tar` archive
defined in the CI fetch config named {searchfox}`firefox-addons <taskcluster/kinds/fetch/browsertime.yml>`, but they will be automatically downloaded from the url specified in the `webext.json`
file if they are not.

In a try push we allow to run jobs on new extension XPI files not part of the firefox-addons.tar archive, the new extension needs to be just
added in the {searchfox}`webext.json <testing/condprofile/condprof/customization/webext.json>` condprof customization file in a patch part of the same stack of patches being pushed to try.

On the contrary new extensions added to the {searchfox}`webext.json <testing/condprofile/condprof/customization/webext.json>` condprof customization file in patches for the Firefox repository will require the XPI file to be
added to the `firefox-addons.tar` archive and the {searchfox}`firefox-addons <taskcluster/kinds/fetch/browsertime.yml>` CI fetch config updated accordingly (missing to update the archive will
trigger explicit linter errors, {doc}`see condprof-addons linter docs </code-quality/lint/linters/condprof-addons>`).

## TP6-Bench Test

The `tp6-bench` can either be run on desktop, or locally using the following command:

```
./mach raptor -t tp6-bench
```

This test runs through a selection of our tp6 pageload tests as quickly as possible while only measuring loadtime, FCP (First Contentful Paint), and LCP (Largest Contentful Paint). It does not measure visual metrics like our standard tp6 pageload tests do. The test produces 3 overall metrics (fcp, lcp, and loadtime) across all the pages tested that are summarized in two ways: geomean, and mean. The subtests for each of those metrics are the individual metrics produced in each of the pages tested.

To run this test on try and get a compare view link, run the following

```
./mach try perf -q "'Pageload 'Lite"
```

## More Examples

[Browsertime docs](https://www.sitespeed.io/documentation/sitespeed.io/scripting/)

## Passing Additional Arguments to Browsertime

Browsertime has many command line flags to configure its usage, see [Browsertime configuration](https://www.sitespeed.io/documentation/browsertime/configuration/).

There are multiple ways of adding additional arguments to Browsertime from Raptor. The primary method is to use `--browsertime-arg`. For example: `./mach raptor -t amazon --browsertime-arg iterations=10`

Other methods for adding additional arguments are:

- Define additional arguments in {searchfox}`testing/raptor/raptor/browsertime/base.py <testing/raptor/raptor/browsertime/base.py>`.
- Add a `browsertime_args` entry to the appropriate manifest with the desired arguments, i.e. {searchfox}`browsertime-tp6.toml <testing/raptor/raptor/tests/tp6/desktop/browsertime-tp6.toml>` for desktop page load tests. {searchfox}`Example of browsertime_args format <testing/raptor/raptor/tests/custom/browsertime-process-switch.toml>`.
- Add a `chrome_args` array to a manifest test to pass Chrome/Chromium command-line flags for that test. The arguments are applied only to Chrome-family apps. For example, the {searchfox}`WebCodecs manifest <testing/raptor/raptor/tests/custom/browsertime-webcodecs.toml>` uses it to provide a fake camera:

  ```toml
  chrome_args = [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
  ]
  ```

## Running Browsertime on Try

You can run all of our Browsertime pageload tests through `./mach try perf` by selecting the `Pageload` category. We use chimera mode in these tests which means that both cold and warm pageload variants are running at the same time. There are a lot of other tests/categories available as well. Documentation about this tool can be found in {doc}`mach-try-perf`.

For example, the following will select all `Pageload` categories to run on desktop:

```
./mach try perf -q "'Pageload 'desktop"
```

If you exclude the `-q "..."` option, an interface similar to the fuzzy interface will open, and show all available categories.

## Detect Modes

A detect mode tests two builds in the same task, on the same machine: the build being tested, and a base build to compare it against. Both builds are measured on the same hardware, so the difference between them depends less on the machine than a comparison against results from another task does. The detect modes are only available for Firefox on desktop.

The mode is chosen with `--detect-mode`. There is one of them at the moment:

- `sequence`: each test is run on the build being tested, and then on the base build.

Locally, provide the base build with `--base-binary`:

```
./mach raptor -t speedometer3 --detect-mode sequence --base-binary /path/to/base/firefox
```

Once a test has run on the two builds, the replicates of each subtest are compared using the `mwu` CI detector from [mozdetect](https://github.com/mozilla/mozdetect), which is installed into the Raptor virtualenv for these runs from the pinned requirements in `testing/raptor/requirements-detect.txt`. The comparison is logged, and written to `detect-comparison.json` in `testing/mozharness/build` (the `public/test_info/detect-comparison.json` artifact in CI). The Browsertime results of the base build are found in `browsertime-results/detect-base`. The Perfherder data only contains the results of the build being tested, and has the `detect-sequence` extra option.

In CI, a detect mode is requested with the `--detect-mode` mozharness option, or by setting `MOZ_RAPTOR_DETECT_MODE` in the environment of the task (e.g. `./mach try fuzzy --env MOZ_RAPTOR_DETECT_MODE=sequence`). Those tasks run with the mozharness script that tests more than one build, `raptor_multi_build_script.py`, which installs the base build next to the build being tested. The base build is picked by the task:

- On try, it's the closest build to the base revision of the push, on the branch that this revision landed on: autoland, or mozilla-central.
- On the other branches, it's the build that was tested the last time the task ran successfully on an earlier push.

The task fails if the base build can't be found, or downloaded. The exception is a task that has not run successfully on an earlier push in the last 60 days, like a new task on its first run: it has no build to compare against, so a warning is logged and the test runs without the detect mode. A warning is also logged when the build that was found on try is not a build of the base revision itself, since the comparison then includes what changed between the two. Use `--extra-build base=<installer URL>` to provide the installer of a specific base build instead.

Some things to keep in mind with these runs:

- The detector only reports a change when the Mann-Whitney U p-value is at most 0.001, and the Cliff's delta is at least 0.4. It can't find one when either build has fewer than 8 values, so a measurement with fewer than that from either build is reported as `inconclusive` unless a change was found.
- The task fails when the detector reports enough regressions for a test: one measurement by default, or the number that the test sets with `detect_min_regressions` in its manifest (5 for Speedometer 3). The summary of a test counts as a measurement, like each of its subtests, except for `cpuTime`: it changes with what else the machine does, so its regressions are reported without counting towards that number. The regressions that were found are logged either way, and the ones that fail the task are listed under `failures` in `detect-comparison.json`. Improvements never fail the task.
- In CI, a task that fails on regressions ends its log with what to do about them, like the regression bugs filed for the Perfherder alerts do: where to find help, the comparison of the two builds with a link to the `detect-comparison.json` artifact of the task, how to investigate, and how to accept a regression that is expected. There is no PerfCompare link, since the base build is tested in the task itself and its results aren't in Perfherder.
- A regression that is listed in the expected changes (`testing/performance/common/expected_changes.yml`, see [mozperfcommon](mozperfcommon.md)) doesn't count towards that number either. It's still reported as a regression, with the bug of its entry (`expected_change` in `detect-comparison.json`). An entry is matched on the suite, the subtest, the application, the platform of the task, and the extra options without the `detect-sequence` one. It applies to the revisions pushed until the day it expires, like it does for the extreme regression detection: the push date comes from Treeherder, and today's date is used outside of CI, or when Treeherder can't be reached. Outside of CI there is no task platform, so the entries that set a `platform` don't match.
- When a test runs several browser cycles, the median of the replicates of each browser cycle is what gets compared instead of the replicates themselves, since the replicates of a browser cycle all come from the same browser session. A small change is only detected from enough browser cycles, so the tests that restart their browser run at least 25 of them on each build, unless `--browser-cycles` is provided. A test whose browser cycles take long can set another number with `detect_browser_cycles` in its manifest. The first 5 browser cycles of each build are a warm-up that is left out of the comparison: the machine settles while the first build runs them, which would otherwise be taken for a difference between the builds. A run with fewer than 13 browser cycles leaves fewer of them out, so that 8 are left to compare. The tasks that use a detect mode in CI are given a longer max run time for those.
- A test that keeps a single browser session has its replicates compared. Those all come from one session of each build, so a difference between the two sessions can't be told apart from a difference between the builds.
- When a test fails to run on one of the builds, it's only run again on that build. The two builds can't share an install directory.
- Visual metrics that are computed in a separate task are not part of the comparison.
- The `detect-sequence` extra option gives the results of these runs their own signatures in Perfherder. A try push that uses a detect mode can't be compared in PerfCompare against a push that doesn't.

## Visual Metrics

The following visual metrics are collected in all page load tests: `ContentfulSpeedIndex, PerceptualSpeedIndex, SpeedIndex, FirstVisualChange, LastVisualChange`

Further information regarding these metrics can be viewed at [visual-metrics](https://www.sitespeed.io/documentation/sitespeed.io/metrics/#visual-metrics)

## Gecko Profiling with Browsertime

To run gecko profiling using Raptor-Browsertime you can add the `--gecko-profile` flag to any command and you will get profiles from the test (with the profiler page opening in the browser automatically). This method also performs symbolication for you. For example:

```
./mach raptor -t amazon --gecko-profile
```

It's also possible to specify more configuration such as the profiled threads, the sampling interval or the profiler features being enabled. The parameters used in a profiling run can be copied directly from the <about:profiling> page in any Nightly build: click the button at the top of the page, then pick the option "Copy parameters for performance tests".

Note that vanilla Browsertime does support Gecko Profiling but **it does not symbolicate the profiles** so it is **not recommended** to use for debugging performance regressions/improvements.

## Gathering a Chrome trace with Raptor-Browsertime

Browsertime supports the ability to profile Chrome applications and this functionality is now available in Raptor.

If running a Chrome/Chromium/Chromium-as-release test locally, simply add the `--extra-profiler-run` flag to your command line. By default the Chrome trace is run in CI now, and can be opened in the Firefox profiler UI.

On local runs, the Gecko profile or Chrome trace from `--extra-profiler-run` opens in profiler.firefox.com automatically, the same as with `--gecko-profile`. Set `DISABLE_PROFILE_LAUNCH=1` to stop the profiler page from opening.

Equivalent functionality to the `--gecko-profile` flag, i.e. something like `--chrome-trace`, is not yet supported. That is currently tracked in [Bug 1848390](https://bugzilla.mozilla.org/show_bug.cgi?id=1848390)

## Custom profiling with Raptor-Browsertime

With Browsertime you can now use the exposed start/stop commands of the gecko profiler **and** chrome trace. First, one needs to define the `expose_browser_profiler` and `apps` variables appropriately in the {searchfox}`test's configuration file <testing/raptor/raptor/tests/benchmarks/speedometer-desktop.toml>`

If you want to run the test in CI then you will want to ensure you set the `--extra-profiler-run` flag in the mozharness extra options for where your test is defined in the {searchfox}`browsertime desktop yaml file <taskcluster/kinds/browsertime/desktop.yml>`. Otherwise you can just pass the `--extra-profiler-run` flag locally in your command line.

Both of these steps are required to satisfy the `_expose_browser_profiler()` {searchfox}`method <testing/raptor/raptor/browsertime/base.py>` so that the option, {searchfox}`expose_profiler <testing/raptor/raptor/browsertime/base.py>`, is passed into your browsertime script. Finally, it should be as simple as calling the `start()` & `stop()` commands in your {searchfox}`script <testing/raptor/browsertime/speedometer3.js>`.

Interactive tests that use `test_cmds` automatically wrap each `measure.start` and `measure.stop` pair with the exposed profiler when `expose_browser_profiler` is set and profiling is enabled for the run, such as with `--gecko-profile` or the extra profiler run. This produces one profile per measured page; nav-bench uses this mechanism to profile each site and navigation phase separately.

For the gecko profiler, you should also keep in mind these {searchfox}`default parameters <testing/raptor/raptor/browsertime/base.py>`, which you may or may not want to change yourself in your tests configuration file.

Likewise, for chrome trace you will want to be aware of {searchfox}`these defaults. <testing/raptor/raptor/browsertime/base.py>`

## Native profiling with Raptor-Browsertime

Raptor can also support profiling Browsertime tests with the following native (OS-specific) profilers:

- Simpleperf (Android)
- Xperf (Windows)
- Samply (macOS)
- perf (Linux)

To use native profiling in CI, run `./mach try` with the `--full` flag and select any test with the `-native-profiling` suffix. Currently, the following tests support native profiling:

| Test          | App                           | Profiler   | Platform |
| ------------- | ----------------------------- | ---------- | -------- |
| Speedometer 3 | Fenix                         | Simpleperf | Android  |
| Speedometer 3 | Firefox, Chromium as Release  | Xperf      | Windows  |
| Speedometer 3 | Firefox                       | Samply     | macOS    |
| Speedometer 3 | Firefox                       | Perf       | Linux    |

To configure a Browsertime script with Simpleperf profiling, wrap the test script to profile with Browsertime's `commands.simpleperf.start()` and `commands.simpleperf.stop()`. For example:

```
export default async function test(context, commands) {

  // Start Simpleperf profiling.
  await commands.simpleperf.start();

  // Profile a Speedometer 3.1 test
  await commands.measure.start(
    'https://browserbench.org/Speedometer3.1/?iterationCount=1'
  );
  await commands.js.runAndWait(`this.benchmarkClient.start();`);
  await commands.wait.byTime(20000); // prevent early timeout

  // Stop Simpleperf profiling.
  await commands.simpleperf.stop();

}
```

The Simpleperf commands are implemented with Simpleperf's [app_profiler.py](https://android.googlesource.com/platform/system/extras/+/47fec4c00e2556988ec8efe800ba7690a70720f7/simpleperf/scripts/app_profiler.py). `commands.simpleperf.start()` can accept app profiler options and recording (`-r`) options. When creating a CI job with the test script, pass the `--simpleperf` Raptor flag into test configuration as a mozharness extra option (i.e. `--add-option=--simpleperf`).

## Upgrading Browsertime In-Tree

To upgrade the Browsertime version used in-tree you can run, then commit the changes made to `package.json` and `package-lock.json`:

```
./mach browsertime --update-upstream-url <TARBALL-URL>
```

Here is a sample URL that we can update to: <https://github.com/sitespeedio/browsertime/tarball/89771a1d6be54114db190427dbc281582cba3d47>

To test the upgrade, run a Raptor test locally (with and without visual-metrics `--browsertime-visualmetrics` if possible) and test it on try with at least one test on desktop and mobile.

## Updating Benchmark Tests

To upgrade any of our benchmark tests, you will need to change the revision used in the test manifest. There are three fields that you have available to use there: `repository_revision` to denote the revision, `repository_branch` to denote the branch name, and `repository` to provide the link of the Github repo that contains the benchmark.

For instance, with Speedometer 3 (sp3), we can update the revision {searchfox}`by changing the repository_revision field found here <testing/raptor/raptor/tests/benchmarks/speedometer-desktop.toml>`. If the change isn't found on the default branch (master/main branch), then you will need to add an entry for `repository_branch` to specify this.

If the path to the test file changes (the file that is invoked to run the test), then the `test_url` will need to be changed.

## Finding the Geckodriver Being Used

If you're looking for the latest geckodriver being used there are two ways:
\* Find the latest one from here: <https://treeherder.mozilla.org/jobs?repo=mozilla-central&searchStr=geckodriver>
\* Alternatively, if you're trying to figure out which geckodriver a given CI task is using, you can click on the browsertime task in treeherder, and then click on the `Task` id in the bottom left of the pop-up interface. Then in the window that opens up, click on `See more` in the task details tab on the left, this will show you the dependent tasks with the latest toolchain-geckodriver being used. There's an Artifacts drop down on the right hand side for the toolchain-geckodriver task that you can find the latest geckodriver in.

If you're trying to test Browsertime with a new geckodriver, you can do either of the following:
\* Request a new geckodriver build in your try run (i.e. through `./mach try perf --show-all`).
\* Trigger a new geckodriver in a try push, then trigger the Browsertime tests which will then use the newly built version in the try push.

## Comparing Before/After Browsertime Videos

We have some scripts that can produce side-by-side comparison videos for you of the worst pairing of videos. You can find the script here: <https://github.com/mozilla/mozperftest-tools#browsertime-side-by-side-video-comparisons>

Once the side-by-side comparison is produced, the video on the left is the old/base video, and the video on the right is the new video.

## Mach Browsertime Setup

**WARNING**

: Raptor-Browsertime (i.e. `./mach raptor -t <TEST>`) is currently required to be ran first in order to acquire the Node-16 binary. In general, it is also not recommended to use `./mach browsertime` for testing as it will be deprecated soon.

Note that if you are running Raptor-Browsertime then it will get installed automatically and also update itself. Otherwise, you can run:

- `./mach browsertime --clobber --setup --install-vismet-reqs`

This will automatically check your setup and install the necessary dependencies if required. If successful, the output should read as something similar to:

```
browsertime installed successfully!

NOTE: Your local browsertime binary is at <...>/mozilla-unified/tools/browsertime/node_modules/.bin/browsertime
```

- To manually check your setup, you can also run `./mach browsertime --check`

### Known Issues

With the replacement of ImageMagick, former cross platform installation issues have been resolved. The details of this can be viewed in the meta bug tracker
[Bug 1735410](https://bugzilla.mozilla.org/show_bug.cgi?id=1735410)

- For other issues, try deleting the `~/.mozbuild/browsertime` folder and re-running the browsertime setup command or a Raptor-Browsertime test. Alternatively, you may need to delete the `tools/browsertime/node_modules` folder.
- If you plan on running Browsertime on Android, your Android device must already be set up (see more above in the :ref: `Running on Android` section)
- **If you encounter any issues not mentioned here, please** [file a bug](https://bugzilla.mozilla.org/enter_bug.cgi?product=Testing&component=Raptor) **in the** `Testing::Raptor` **component.**
