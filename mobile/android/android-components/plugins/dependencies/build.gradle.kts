/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

plugins {
    `kotlin-dsl`
    alias(libs.plugins.android.lint.plugin)
    alias(libs.plugins.dependency.analysis)
}

val topobjdir = extra["topobjdir"] as String

layout.buildDirectory.set(file("$topobjdir/gradle/build/mobile/android/android-components/plugins/dependencies"))

gradlePlugin {
    plugins.register("mozac.DependenciesPlugin") {
        id = "mozac.DependenciesPlugin"
        implementationClass = "DependenciesPlugin"
    }
}

tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinCompile>().configureEach {
    compilerOptions {
        allWarningsAsErrors.set(true)
    }
}

dependencies {
    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.platform.launcher)

    lintChecks(libs.androidx.lint)
}

tasks.test {
    useJUnitPlatform()
}
