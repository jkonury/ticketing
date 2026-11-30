package io.github.ticketing.settlement.adapter.provided.batch

import io.github.ticketing.settlement.application.port.required.SalesStatsCommandPort
import org.springframework.batch.core.job.Job
import org.springframework.batch.core.job.builder.JobBuilder
import org.springframework.batch.core.repository.JobRepository
import org.springframework.batch.core.step.Step
import org.springframework.batch.core.step.builder.StepBuilder
import org.springframework.batch.infrastructure.repeat.RepeatStatus
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Profile
import org.springframework.transaction.PlatformTransactionManager
import java.time.Clock

@Configuration
@Profile("batch")
class DailySalesStatsJobConfig {
    @Bean
    fun dailySalesStatsJob(repository: JobRepository, dailySalesStatsStep: Step): Job = JobBuilder("dailySalesStatsJob", repository)
        .validator(targetDateValidator)
        .start(dailySalesStatsStep)
        .build()

    @Bean
    fun dailySalesStatsStep(
        repository: JobRepository,
        manager: PlatformTransactionManager,
        commandPort: SalesStatsCommandPort,
        clock: Clock,
    ): Step = StepBuilder("dailySalesStatsStep", repository).tasklet({ _, context ->
        val targetDate = parseTargetDate(requireNotNull(context.stepContext.jobParameters["targetDate"]))
        commandPort.replaceDailyStats(targetDate, clock.instant())
        RepeatStatus.FINISHED
    }, manager).build()
}
