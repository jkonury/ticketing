package io.github.ticketing.settlement.adapter.provided.web

import io.github.ticketing.settlement.application.port.provided.AdminSalesStatsQuery
import io.github.ticketing.settlement.application.port.provided.InvalidSalesStatsPeriodException
import io.github.ticketing.settlement.application.port.provided.SalesStatsPeriod
import io.swagger.v3.oas.annotations.Parameter
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.time.format.DateTimeParseException

@RestController
@RequestMapping("/api/v1/admin/sales-stats")
@PreAuthorize("hasRole('ADMIN')")
class AdminSalesStatsController(private val queries: AdminSalesStatsQuery) {
    @GetMapping("/daily")
    fun findAdminDailySalesStats(
        @Parameter(required = true) @RequestParam(required = false) from: String?,
        @Parameter(required = true) @RequestParam(required = false) to: String?,
        @RequestParam(required = false) performanceId: Long?,
    ): AdminDailySalesStatsResponse {
        val result = queries.findDaily(period(from, to), performanceId)
        return AdminDailySalesStatsResponse(
            result.items.map(DatedSalesStatsResponse::from),
            result.schedules.map(ScheduleSalesStatsResponse::from),
        )
    }

    @GetMapping("/performances")
    fun rankAdminSalesStatsPerformances(
        @Parameter(required = true) @RequestParam(required = false) from: String?,
        @Parameter(required = true) @RequestParam(required = false) to: String?,
        @RequestParam(defaultValue = "$DEFAULT_LIMIT") @Min(1) @Max(MAX_LIMIT) limit: Int,
    ): AdminPerformanceSalesStatsResponse =
        AdminPerformanceSalesStatsResponse(queries.rankPerformances(period(from, to), limit).map(PerformanceSalesStatsResponse::from))

    private fun period(from: String?, to: String?) = SalesStatsPeriod(parseDate(from), parseDate(to))

    private fun parseDate(value: String?): LocalDate = try {
        LocalDate.parse(value ?: throw InvalidSalesStatsPeriodException())
    } catch (exception: DateTimeParseException) {
        throw InvalidSalesStatsPeriodException()
    }

    private companion object {
        const val DEFAULT_LIMIT = 10
        const val MAX_LIMIT = 50L
    }
}
