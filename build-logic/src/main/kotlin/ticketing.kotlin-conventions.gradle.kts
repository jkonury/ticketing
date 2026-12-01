plugins {
    kotlin("jvm")
}

val libs = versionCatalogs.named("libs")

group = "io.github.ticketing"
version = "0.0.1-SNAPSHOT"

kotlin {
    jvmToolchain(libs.findVersion("java").get().requiredVersion.toInt())
    compilerOptions {
        // Java 어노테이션의 null 정보를 Kotlin 타입에 엄격하게 반영한다
        freeCompilerArgs.addAll("-Xjsr305=strict", "-Xannotation-default-target=param-property")
    }
}

dependencies {
    testImplementation(kotlin("test-junit5"))
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

tasks.withType<Test> {
    useJUnitPlatform()
    // Gradle 기본값 512MB에서는 캐시된 Spring 컨텍스트가 쌓여 Full GC가 반복됐다(core: 420회, 일시 정지 58초).
    maxHeapSize = "2g"
}
