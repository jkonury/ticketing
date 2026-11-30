package io.github.ticketing.settlement.application.service

import io.github.ticketing.settlement.application.port.provided.AdminSettlementPage
import io.github.ticketing.settlement.application.port.provided.AdminSettlementQuery
import io.github.ticketing.settlement.application.port.provided.DailySettlementQuery
import io.github.ticketing.settlement.application.port.provided.DailySettlementView
import io.github.ticketing.settlement.application.port.provided.InvalidSettlementPeriodException
import io.github.ticketing.settlement.application.port.provided.SettlementQueryUseCase
import io.github.ticketing.settlement.application.port.required.SettlementQueryPort
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Isolation
import org.springframework.transaction.annotation.Transactional
import java.time.LocalDate
import java.time.temporal.ChronoUnit

@Service
@Transactional(readOnly = true)
class SettlementQueryService(private val queryPort: SettlementQueryPort) : SettlementQueryUseCase {
    companion object {
        private const val MAX_PERIOD_DAYS_DIFFERENCE = 30L
    }

    override fun findDailySettlements(query: DailySettlementQuery): List<DailySettlementView> {
        validatePeriod(query.from, query.to)
        return queryPort.findDailySettlements(query.organizerId, query.from, query.to)
    }

    // 배치가 정산 결과를 갱신해도 페이지 행과 전체 합계는 같은 스냅샷에서 읽는다.
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    override fun findAdminSettlements(query: AdminSettlementQuery): AdminSettlementPage {
        validatePeriod(query.filter.from, query.filter.to)

        val rows = queryPort.findAdminSettlements(query.filter, query.cursor, query.size + 1)
        val items = rows.take(query.size)
        val nextCursor = if (rows.size > query.size) items.last().cursor() else null
        val totals = queryPort.sumAdminSettlements(query.filter)

        return AdminSettlementPage(items, nextCursor, totals)
    }

    private fun validatePeriod(from: LocalDate, to: LocalDate) {
        val days = ChronoUnit.DAYS.between(from, to)
        if (days !in 0..MAX_PERIOD_DAYS_DIFFERENCE) throw InvalidSettlementPeriodException()
    }
}
