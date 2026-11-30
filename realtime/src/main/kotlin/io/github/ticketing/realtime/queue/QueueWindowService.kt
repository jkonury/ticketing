package io.github.ticketing.realtime.queue

import io.github.ticketing.realtime.support.RealtimeException
import io.micrometer.core.instrument.MeterRegistry
import kotlinx.coroutines.reactor.awaitSingle
import org.slf4j.LoggerFactory
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration
import java.time.temporal.ChronoUnit

@Service
class QueueWindowService(
    private val store: QueueWindowStore,
    private val redis: ReactiveStringRedisTemplate,
    private val clock: Clock,
    private val meters: MeterRegistry,
) {
    suspend fun get(scheduleId: Long): QueueWindow {
        requireSchedule(redis, scheduleId)
        return store.find(scheduleId) ?: throw RealtimeException(HttpStatus.NOT_FOUND, "QUEUE_WINDOW_NOT_FOUND")
    }

    suspend fun put(scheduleId: Long, administrator: Long, request: QueueWindow): QueueWindow {
        val window = QueueWindow(request.startsAt.truncatedTo(ChronoUnit.MILLIS), request.endsAt.truncatedTo(ChronoUnit.MILLIS))
        if (window.startsAt >= window.endsAt) {
            throw RealtimeException(HttpStatus.BAD_REQUEST, "INVALID_REQUEST_BODY")
        }
        requireSchedule(redis, scheduleId)

        val ttl = Duration.between(clock.instant(), window.endsAt.plus(Duration.ofDays(1))).toMillis()
        store.save(scheduleId, window, ttl)
        recordChange("put", administrator, scheduleId, window)
        return window
    }

    suspend fun delete(scheduleId: Long, administrator: Long) {
        requireSchedule(redis, scheduleId)
        store.delete(scheduleId)?.let { recordChange("delete", administrator, scheduleId, it) }
    }

    private fun recordChange(action: String, administrator: Long, scheduleId: Long, window: QueueWindow) {
        logger.atInfo()
            .addKeyValue("action", action)
            .addKeyValue("administratorId", administrator)
            .addKeyValue("scheduleId", scheduleId)
            .addKeyValue("startsAt", window.startsAt)
            .addKeyValue("endsAt", window.endsAt)
            .log("대기열 적용 기간 변경")
        meters.counter("queue.window.change", "action", action).increment()
    }

    companion object {
        private val logger = LoggerFactory.getLogger(QueueWindowService::class.java)
    }
}

internal suspend fun requireSchedule(redis: ReactiveStringRedisTemplate, scheduleId: Long) {
    if (!redis.hasKey(QueueKeys.seats(scheduleId)).awaitSingle()) {
        throw RealtimeException(HttpStatus.NOT_FOUND, "SCHEDULE_NOT_FOUND")
    }
}
