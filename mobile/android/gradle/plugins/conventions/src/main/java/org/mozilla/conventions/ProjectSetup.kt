/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

package org.mozilla.conventions

import com.charleskorn.kaml.Yaml
import com.charleskorn.kaml.YamlMap
import com.charleskorn.kaml.YamlScalar
import org.gradle.api.GradleException
import org.gradle.api.IsolatedAction
import org.gradle.api.Project
import org.gradle.api.initialization.Settings
import org.gradle.api.tasks.testing.Test
import org.tomlj.Toml
import org.tomlj.TomlParseResult
import java.io.File

// Synchronized library configuration for all modules
// This "componentsVersion" number is defined in "version.txt" and should follow
// semantic versioning (MAJOR.MINOR.PATCH). See https://semver.org/
data class ComponentsConfig(
    val componentsVersion: String,
    val componentsGroupId: String,
    val appServicesGroupId: String,
    val compileSdkMajorVersion: Int,
    val compileSdkMinorVersion: Int,
    val minSdkVersion: Int,
    val targetSdkVersion: Int,
    val ndkVersion: String,
)

data class Library(val module: String, val version: String)

data class Formatters(val ktfmt: Library, val googleJavaFormat: Library)

data class ProjectSnapshot(
    val mozconfig: Map<String, Any?>,
    val localProperties: Map<String, String>,
    val config: ComponentsConfig,
    val buildConfig: BuildConfig,
    val rootBuildExtras: Map<String, Any?>,
    val formatters: Formatters,
    val disableAndroidComponentsTasks: Boolean,
)

class ProjectSetupAction(private val snapshot: ProjectSnapshot) : IsolatedAction<Project> {
    override fun execute(project: Project) {
        val extra = project.extensions.extraProperties
        extra["mozconfig"] = snapshot.mozconfig
        snapshot.localProperties.forEach { (key, value) -> extra[key] = value }
        // Since this is set on every project's ext, build files can just access
        // "config.<value>", and it'll function properly
        extra["config"] = snapshot.config
        extra["buildConfig"] = snapshot.buildConfig
        extra["formatters"] = snapshot.formatters
        snapshot.rootBuildExtras.forEach { (key, value) -> extra[key] = value }
        snapshot.buildConfig.projects[project.path.removePrefix(":")]?.description?.let {
            extra["description"] = it
        }

        project.pluginManager.apply(MozsearchPlugin::class.java)
        project.pluginManager.apply(ProjectPlugin::class.java)
        if (snapshot.disableAndroidComponentsTasks &&
            project.projectDir.absolutePath.replace('\\', '/').contains("/android-components/")
        ) {
            project.tasks.configureEach {
                if (this is Test || name.contains("lint")) {
                    logger.debug("Disabling task $path")
                    enabled = false
                }
            }
        }
        if (project.path == ":") {
            project.pluginManager.apply(BuildConfigPlugin::class.java)
        }
    }
}

private fun plainCopy(value: Any?): Any? = when (value) {
    is Map<*, *> -> value.entries.associateTo(LinkedHashMap()) { (k, v) -> k.toString() to plainCopy(v) }
    is List<*> -> value.mapTo(ArrayList()) { plainCopy(it) }
    else -> value
}

internal fun projectSnapshot(
    settings: Settings,
    buildConfig: BuildConfig,
    disableAndroidComponentsTasks: Boolean,
): ProjectSnapshot {
    val extra = settings.gradle.extensions.extraProperties
    @Suppress("UNCHECKED_CAST")
    val mozconfig = plainCopy(extra["mozconfig"]) as Map<String, Any?>
    val topsrcdir = mozconfig["topsrcdir"] as String

    val localProperties = extra.properties
        .filterKeys { it.startsWith("localProperties.") }
        .mapValues { it.value.toString() }
    val isTopLevelBuild = File(topsrcdir).canonicalFile == settings.rootDir.canonicalFile
    val catalog = Toml.parse(File(topsrcdir, "gradle/libs.versions.toml").readText())
    if (catalog.hasErrors()) {
        throw GradleException("Failed to parse gradle/libs.versions.toml: ${catalog.errors().joinToString()}")
    }

    return ProjectSnapshot(
        mozconfig,
        localProperties,
        componentsConfig(settings, mozconfig, localProperties),
        buildConfig,
        if (isTopLevelBuild) rootBuildExtras(mozconfig) else emptyMap(),
        Formatters(
            ktfmt = catalogLibrary(catalog, "ktfmt"),
            googleJavaFormat = catalogLibrary(catalog, "google-java-format"),
        ),
        disableAndroidComponentsTasks,
    )
}

private fun catalogLibrary(catalog: TomlParseResult, name: String): Library {
    fun get(key: String) = catalog.getString(key)
        ?: throw GradleException("gradle/libs.versions.toml has no `$key`")
    return Library(get("libraries.$name.module"), get("versions.${get("libraries.$name.version.ref")}"))
}

private fun tryInt(value: Any?): Any? = (value as? String)?.toIntOrNull() ?: value

private fun rootBuildExtras(mozconfig: Map<String, Any?>): Map<String, Any?> {
    val substs = mozconfig["substs"] as Map<*, *>
    val topobjdir = mozconfig["topobjdir"] as String
    val appVersion = substs["MOZ_APP_VERSION"] as String
    val channel = substs["MOZ_UPDATE_CHANNEL"] as String

    val buildidFile = File(topobjdir, "buildid.h")
    if (!buildidFile.exists()) {
        throw GradleException(
            "A required build file is missing from the object directory:\n" +
                "  - ${buildidFile}\n\n" +
                "This file is produced by a full build, not by Gradle.\n" +
                "Run `./mach build` from the source directory first, then retry your Gradle build."
        )
    }
    val buildId = getBuildId(topobjdir, null)

    // Non-official versions are like "61.0a1" or "61.0b1", where "a1" and "b1"
    // are the milestone.
    // This simply strips that off, leaving "61.0" in this example.
    val appVersionWithoutMilestone = appVersion.replaceFirst(Regex("[ab][0-9]"), "")

    // This converts MOZ_APP_VERSION into an integer
    // version code.
    //
    // We take something like 58.1.2a1 and come out with 5800102
    // This gives us 3 digits for the major number, and 2 digits
    // each for the minor and build number. Beta and Release
    //
    // This must be synchronized with _compute_gecko_version(...) in /taskcluster/gecko_taskgraph/transforms/task.py

    // Split on the dot delimiter, e.g. 58.1.1a1 -> ["58, "1", "1a1"]
    val parts = appVersionWithoutMilestone.split(".")

    check(parts.size == 2 || parts.size == 3)

    // Major
    var versionCode = parts[0].toInt() * 100000

    // Minor
    versionCode += parts[1].toInt() * 100

    // Build
    if (parts.size == 3) {
        versionCode += parts[2].toInt()
    }

    var versionNumber = "${parts[0]}.${parts[1]}.$buildId"
    if (!substs["MOZILLA_OFFICIAL"].isTruthy() && !substs["MOZ_ANDROID_FAT_AAR_ARCHITECTURES"].isTruthy()) {
        // Use -SNAPSHOT versions locally to enable the local GeckoView substitution flow.
        versionNumber += "-SNAPSHOT"
    }

    // Expose the per-object-directory configuration to all projects.
    return mapOf(
        "topsrcdir" to mozconfig["topsrcdir"],
        "topobjdir" to topobjdir,
        // Release artifacts don't specify the channel, for the sake of simplicity.
        "artifactSuffix" to if (channel != "release") "-$channel" else "",
        "versionName" to "$appVersion-$channel",
        "versionCode" to versionCode,
        "versionNumber" to versionNumber,
        "buildId" to buildId,
        "buildToolsVersion" to substs["ANDROID_BUILD_TOOLS_VERSION"],
        "compileSdkMajorVersion" to tryInt(substs["ANDROID_COMPILE_SDK_MAJOR"]),
        "compileSdkMinorVersion" to tryInt(substs["ANDROID_COMPILE_SDK_MINOR"]),
        "minSdkVersion" to tryInt(substs["MOZ_ANDROID_MIN_SDK_VERSION"]),
        "targetSdkVersion" to tryInt(substs["ANDROID_TARGET_SDK"]),
        "manifestPlaceholders" to mapOf(
            "ANDROID_TARGET_SDK" to substs["ANDROID_TARGET_SDK"],
            "MOZ_ANDROID_MIN_SDK_VERSION" to substs["MOZ_ANDROID_MIN_SDK_VERSION"],
        ),
    )
}

private fun componentsConfig(
    settings: Settings,
    mozconfig: Map<String, Any?>,
    localProperties: Map<String, String>,
): ComponentsConfig {
    val topsrcdir = mozconfig["topsrcdir"] as String
    val substs = mozconfig["substs"] as Map<*, *>

    val nightlyVersion = settings.providers.gradleProperty("nightlyVersion").orNull
    val version = when {
        nightlyVersion != null -> nightlyVersion
        // To support local auto-publication workflow, we use a version prefix we wouldn't normally encounter.
        settings.providers.gradleProperty("local").isPresent -> "0.0.1"
        else -> localProperties["localProperties.branchBuild.android-components.version"]
            ?: File(topsrcdir, "mobile/android/version.txt").readText().trimEnd()
    }

    val configFile = "mobile/android/android-components/.config.yml"
    val yaml = Yaml.default.parseToYamlNode(File(topsrcdir, configFile).readText()) as YamlMap
    fun scalar(key: String) = yaml.get<YamlScalar>(key)
        ?: throw GradleException("$configFile has no `$key`")

    return ComponentsConfig(
        componentsVersion = version,
        componentsGroupId = scalar("componentsGroupId").content,
        appServicesGroupId = scalar("appServicesGroupId").content,
        compileSdkMajorVersion = scalar("compileSdkMajorVersion").toInt(),
        compileSdkMinorVersion = scalar("compileSdkMinorVersion").toInt(),
        minSdkVersion = scalar("minSdkVersion").toInt(),
        targetSdkVersion = scalar("targetSdkVersion").toInt(),
        // get the ndk version from the external build environment.
        ndkVersion = "${substs["ANDROID_NDK_MAJOR_VERSION"]}.${substs["ANDROID_NDK_MINOR_VERSION"]}",
    )
}
