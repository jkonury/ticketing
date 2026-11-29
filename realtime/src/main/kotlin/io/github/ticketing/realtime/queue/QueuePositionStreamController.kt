package io.github.ticketing.realtime.queue

import io.github.ticketing.realtime.support.RealtimeException
import io.github.ticketing.realtime.support.memberId
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.channelFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.springframework.http.MediaType
import org.springframework.http.codec.ServerSentEvent
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RestController
import java.time.Instant

@RestController
class QueuePositionStreamController(private val service: QueueService, private val properties: QueueProperties) {
    @GetMapping("/api/v1/streams/queues/{scheduleId}", produces = [MediaType.TEXT_EVENT_STREAM_VALUE])
    suspend fun stream(
        @PathVariable scheduleId: Long,
        @RequestHeader("X-Member-Id", required = false) member: String?,
    ): Flow<ServerSentEvent<Any>> {
        val memberId = memberId(member)
        val initial = service.status(scheduleId, memberId)
        // flowOn: Redis 응답 이후의 계속(continuation)이 Lettuce I/O 스레드(연결 1개당 1스레드)에서 돌지 않게 분리한다.
        return channelFlow {
            val streamFinished = CompletableDeferred<Unit>()
            launch {
                while (true) {
                    withTimeoutOrNull(properties.heartbeatInterval.toMillis()) { streamFinished.await() }
                    if (streamFinished.isCompleted) break
                    try {
                        service.status(scheduleId, memberId)
                    } catch (exception: RealtimeException) {
                        if (exception.code != "QUEUE_ENTRY_NOT_FOUND") throw exception
                    }
                    send(ServerSentEvent.builder<Any>().comment("heartbeat").build())
                }
            }
            try {
                var current: QueueStatus? = initial
                var previousPosition: Long? = null
                while (current != null) {
                    when (current) {
                        is QueueStatus.Waiting -> if (current.position != previousPosition) {
                            send(ServerSentEvent.builder<Any>(PositionData(current.position)).event("position").build())
                            previousPosition = current.position
                        }

                        is QueueStatus.Admitted -> {
                            send(
                                ServerSentEvent.builder<Any>(
                                    AdmissionData(current.admissionToken, current.expiresAt),
                                ).event("admitted").build(),
                            )
                        }

                        null -> Unit
                    }
                    current = if (current is QueueStatus.Admitted) {
                        null
                    } else {
                        delay(properties.positionPollInterval.toMillis())
                        try {
                            service.status(scheduleId, memberId, updateSeen = false, verifySchedule = false)
                        } catch (exception: RealtimeException) {
                            if (exception.code != "QUEUE_ENTRY_NOT_FOUND") throw exception
                            send(ServerSentEvent.builder<Any>().event("removed").build())
                            null
                        }
                    }
                }
            } finally {
                // 정상 종료 시 Lettuce 추적 초기화 도중 Redis 명령이 취소되지 않도록 진행 중인 조회를 마친다.
                streamFinished.complete(Unit)
            }
        }.flowOn(Dispatchers.Default)
    }
}

data class PositionData(val position: Long)

data class AdmissionData(val admissionToken: String, val expiresAt: Instant)
