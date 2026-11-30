package io.github.ticketing.settlement.adapter.provided.web

import io.github.ticketing.DomainException
import io.github.ticketing.settlement.application.port.provided.AdminSettlementFilter
import io.github.ticketing.settlement.application.port.provided.AdminSettlementQuery
import io.github.ticketing.settlement.application.port.provided.SettlementCursor
import io.github.ticketing.settlement.application.port.provided.SettlementQueryUseCase
import io.swagger.v3.oas.annotations.Parameter
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import org.springframework.http.HttpStatus
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate
import java.time.format.DateTimeParseException

@RestController
@RequestMapping("/api/v1/admin/settlements")
@PreAuthorize("hasRole('ADMIN')")
class AdminSettlementController(private val queries: SettlementQueryUseCase) {
    @GetMapping
    fun findAdminSettlements(
        @Parameter(required = true)
        @RequestParam(required = false) from: String?,
        @Parameter(required = true)
        @RequestParam(required = false) to: String?,
        @RequestParam(required = false) organizerId: Long?,
        @RequestParam(required = false) performanceId: Long?,
        @RequestParam(required = false) cursor: String?,
        @RequestParam(defaultValue = "$DEFAULT_PAGE_SIZE") @Min(1) @Max(MAX_PAGE_SIZE) size: Int,
    ): AdminSettlementResponse {
        val filter = AdminSettlementFilter(parseSettlementDate(from), parseSettlementDate(to), organizerId, performanceId)
        val result = queries.findAdminSettlements(AdminSettlementQuery(filter, cursor?.let(::parseCursor), size))

        return AdminSettlementResponse(
            items = result.items.map(AdminSettlementItemResponse::from),
            nextCursor = result.nextCursor?.let { "${it.date}:${it.performanceId}" },
            totals = result.totals,
        )
    }

    private fun parseCursor(cursor: String): SettlementCursor {
        val parts = cursor.split(':', limit = 2)
        val performanceId = parts.getOrNull(1)?.toLongOrNull()?.takeIf { it > 0 } ?: throw InvalidSettlementCursorException()
        val date = try {
            LocalDate.parse(parts.first())
        } catch (exception: DateTimeParseException) {
            throw InvalidSettlementCursorException()
        }

        return SettlementCursor(date, performanceId)
    }
}

private const val DEFAULT_PAGE_SIZE = 50
private const val MAX_PAGE_SIZE = 100L

private class InvalidSettlementCursorException :
    DomainException("INVALID_SETTLEMENT_CURSOR", HttpStatus.BAD_REQUEST, "정산 조회 커서가 올바르지 않습니다.")
