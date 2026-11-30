package io.github.ticketing.realtime.queue

import kotlinx.coroutines.reactor.awaitSingle
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.data.redis.core.script.DefaultRedisScript
import org.springframework.stereotype.Repository
import java.time.Instant

data class QueueWindow(val startsAt: Instant, val endsAt: Instant)

@Repository
class QueueWindowStore(private val redis: ReactiveStringRedisTemplate) {
    suspend fun find(scheduleId: Long): QueueWindow? = readWindow(
        redis.opsForHash<String, String>().multiGet(QueueKeys.window(scheduleId), listOf("startsAt", "endsAt")).awaitSingle(),
    )

    suspend fun save(scheduleId: Long, window: QueueWindow, ttlMillis: Long) {
        redis.execute(
            saveScript,
            listOf(QueueKeys.window(scheduleId)),
            listOf(window.startsAt.toEpochMilli().toString(), window.endsAt.toEpochMilli().toString(), ttlMillis.toString()),
        ).next().awaitSingle()
    }

    suspend fun delete(scheduleId: Long): QueueWindow? =
        readWindow(redis.execute(deleteScript, listOf(QueueKeys.window(scheduleId)), emptyList<Any>()).next().awaitSingle())

    private fun readWindow(fields: List<*>): QueueWindow? {
        val (startsAt, endsAt) = fields
        if (startsAt == null && endsAt == null) return null
        return QueueWindow(
            Instant.ofEpochMilli(checkNotNull(startsAt).toString().toLong()),
            Instant.ofEpochMilli(checkNotNull(endsAt).toString().toLong()),
        )
    }

    companion object {
        private val saveScript = DefaultRedisScript(loadQueueScript("save-window.lua"), Long::class.java)
        private val deleteScript = DefaultRedisScript(loadQueueScript("delete-window.lua"), List::class.java)
    }
}
