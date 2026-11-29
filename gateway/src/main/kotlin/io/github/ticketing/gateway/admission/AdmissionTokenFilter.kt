package io.github.ticketing.gateway.admission

import io.github.ticketing.gateway.auth.GatewayAttributes
import io.github.ticketing.gateway.route.GatewayProperties
import io.github.ticketing.gateway.support.timedStage
import io.github.ticketing.gateway.support.writeProblem
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.cloud.gateway.filter.GatewayFilter
import org.springframework.cloud.gateway.filter.GatewayFilterChain
import org.springframework.cloud.gateway.support.ServerWebExchangeUtils
import org.springframework.core.io.buffer.DataBuffer
import org.springframework.core.io.buffer.DataBufferLimitException
import org.springframework.core.io.buffer.DataBufferUtils
import org.springframework.data.redis.core.ReactiveStringRedisTemplate
import org.springframework.http.HttpStatus
import org.springframework.http.server.reactive.ServerHttpRequestDecorator
import org.springframework.stereotype.Component
import org.springframework.web.server.ServerWebExchange
import reactor.core.publisher.Flux
import reactor.core.publisher.Mono
import tools.jackson.databind.json.JsonMapper
import java.time.Clock

private const val ADMISSION_HEADER = "X-Admission-Token"

@Component
class AdmissionTokenFilter(
    private val redis: ReactiveStringRedisTemplate,
    private val jsonMapper: JsonMapper,
    private val properties: GatewayProperties,
    private val registry: MeterRegistry,
    private val clock: Clock,
) : GatewayFilter {
    override fun filter(exchange: ServerWebExchange, chain: GatewayFilterChain): Mono<Void> {
        val token = exchange.request.headers.getFirst(ADMISSION_HEADER)?.takeIf { it.isNotBlank() }
        val decision = if (token == null) {
            val requestedAt = clock.millis()
            validateBody(exchange, chain) { scheduleId -> decideWindow(scheduleId, requestedAt) }
        } else {
            validateToken(exchange, chain, token)
        }
        return decision.onErrorResume(QueuePolicyReadException::class.java) {
            exchange.writeProblem(HttpStatus.SERVICE_UNAVAILABLE, "QUEUE_POLICY_UNAVAILABLE", "대기열 정보를 확인할 수 없습니다.")
        }
    }

    private fun validateToken(exchange: ServerWebExchange, chain: GatewayFilterChain, token: String): Mono<Void> {
        val memberId = exchange.getAttribute<Long>(GatewayAttributes.MEMBER_ID)
        return redis.opsForHash<String, String>().entries("queue:admission:$token").collectMap({ it.key }, { it.value })
            .timedStage(registry, "admission-redis")
            .onErrorMap(::QueuePolicyReadException)
            .flatMap { fields ->
                val scheduleId = fields["scheduleId"]?.toLongOrNull()
                if (memberId == null || fields["memberId"]?.toLongOrNull() != memberId || scheduleId == null) {
                    invalidToken(exchange)
                } else {
                    validateBody(exchange, chain) { requestedSchedule ->
                        Mono.just(if (requestedSchedule == scheduleId) AdmissionDecision.ALLOW else AdmissionDecision.INVALID)
                    }
                }
            }
    }

    private fun decideWindow(scheduleId: Long, requestedAt: Long): Mono<AdmissionDecision> =
        redis.opsForHash<String, String>().multiGet("queue:window:{$scheduleId}", listOf("startsAt", "endsAt"))
            .map { fields: List<String?> ->
                val (start, end) = fields
                if (start == null && end == null) {
                    AdmissionDecision.ALLOW
                } else {
                    val startsAt = start?.toLongOrNull()
                    val endsAt = end?.toLongOrNull()
                    check(startsAt != null && endsAt != null && startsAt < endsAt) { "유효하지 않은 대기열 적용 기간입니다." }
                    if (requestedAt in startsAt until endsAt) AdmissionDecision.REQUIRED else AdmissionDecision.ALLOW
                }
            }.timedStage(registry, "admission-window")
            .onErrorMap(::QueuePolicyReadException)

    private fun validateBody(
        exchange: ServerWebExchange,
        chain: GatewayFilterChain,
        decide: (Long) -> Mono<AdmissionDecision>,
    ): Mono<Void> = DataBufferUtils.join(exchange.request.body, properties.bookingBodyMaxBytes)
        .timedStage(registry, "admission-body")
        .flatMap { buffer ->
            val limitedRequest = object : ServerHttpRequestDecorator(exchange.request) {
                override fun getBody(): Flux<DataBuffer> = Flux.just(buffer)
            }
            val limitedExchange = exchange.mutate().request(limitedRequest).build()
            ServerWebExchangeUtils.cacheRequestBody(limitedExchange) { cachedRequest ->
                val cached = limitedExchange.getAttribute<DataBuffer>(ServerWebExchangeUtils.CACHED_REQUEST_BODY_ATTR)
                val bytes = cached?.let(::readBytes)
                val requestedSchedule = bytes?.let(::parseSchedule)
                if (requestedSchedule == null) {
                    invalidBody(exchange).thenReturn(false)
                } else {
                    decide(requestedSchedule).flatMap { decision ->
                        when (decision) {
                            AdmissionDecision.REQUIRED ->
                                exchange.writeProblem(HttpStatus.FORBIDDEN, "ADMISSION_TOKEN_REQUIRED", "입장 토큰이 필요합니다.")

                            AdmissionDecision.INVALID -> invalidToken(exchange)

                            AdmissionDecision.ALLOW -> {
                                val request = cachedRequest.mutate().headers { it.remove(ADMISSION_HEADER) }.build()
                                chain.filter(limitedExchange.mutate().request(request).build())
                            }
                        }
                    }.thenReturn(true)
                }
            }
        }.switchIfEmpty(Mono.defer { invalidBody(exchange).thenReturn(false) })
        .onErrorResume(DataBufferLimitException::class.java) { invalidBody(exchange).thenReturn(false) }
        .then()

    private fun parseSchedule(bytes: ByteArray): Long? = admissionSchedule(jsonMapper, bytes)

    private fun invalidToken(exchange: ServerWebExchange): Mono<Void> =
        exchange.writeProblem(HttpStatus.FORBIDDEN, "ADMISSION_TOKEN_INVALID", "유효하지 않은 입장 토큰입니다.")

    private fun invalidBody(exchange: ServerWebExchange): Mono<Void> =
        exchange.writeProblem(HttpStatus.BAD_REQUEST, "INVALID_REQUEST_BODY", "유효하지 않은 요청 본문입니다.")
}

private enum class AdmissionDecision { ALLOW, REQUIRED, INVALID }

private class QueuePolicyReadException(cause: Throwable) : RuntimeException(cause)

// readPosition을 옮기지 않도록 readableByteBuffers로 복사해, 뒤 필터가 같은 버퍼를 다시 읽을 수 있게 한다.
private fun readBytes(buffer: DataBuffer): ByteArray {
    val bytes = ByteArray(buffer.readableByteCount())
    var offset = 0
    buffer.readableByteBuffers().use { buffers ->
        buffers.forEach { byteBuffer ->
            val length = byteBuffer.remaining()
            byteBuffer.get(bytes, offset, length)
            offset += length
        }
    }
    return bytes
}

internal fun admissionSchedule(jsonMapper: JsonMapper, bytes: ByteArray): Long? = try {
    val value = jsonMapper.readTree(bytes).get("scheduleId")
    if (value != null && value.isIntegralNumber && value.canConvertToLong()) value.longValue() else null
} catch (_: tools.jackson.core.JacksonException) {
    null
}
