package io.github.ticketing.gateway.auth

import io.github.ticketing.gateway.support.timedStage
import io.github.ticketing.gateway.support.writeProblem
import io.micrometer.core.instrument.MeterRegistry
import org.springframework.cloud.gateway.filter.GatewayFilterChain
import org.springframework.cloud.gateway.filter.GlobalFilter
import org.springframework.core.Ordered
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.security.oauth2.jwt.ReactiveJwtDecoder
import org.springframework.stereotype.Component
import org.springframework.web.server.ServerWebExchange
import reactor.core.publisher.Mono

object GatewayAttributes {
    const val MEMBER_ID = "gateway.memberId"
    const val MEMBER_ROLE = "gateway.memberRole"
    const val STARTUP_WARMUP = "gateway.startupWarmup"
}

const val MEMBER_HEADER = "X-Member-Id"
const val MEMBER_ROLE_HEADER = "X-Member-Role"

@Component
class JwtAuthenticationFilter(private val decoder: ReactiveJwtDecoder, private val registry: MeterRegistry) :
    GlobalFilter,
    Ordered {
    // 예열 자격 헤더 정리(StartupWarmupIngressFilter)가 먼저 실행되어야 한다
    override fun getOrder(): Int = Ordered.HIGHEST_PRECEDENCE + 1

    override fun filter(exchange: ServerWebExchange, chain: GatewayFilterChain): Mono<Void> {
        val request = exchange.request.mutate().headers {
            it.remove(MEMBER_HEADER)
            it.remove(MEMBER_ROLE_HEADER)
        }.build()
        val sanitized = exchange.mutate().request(request).build()
        val authorization = request.headers.getFirst(HttpHeaders.AUTHORIZATION)
        val token = bearerToken(authorization) ?: return chain.filter(sanitized)
        return authenticate(sanitized, chain, token)
    }

    private fun authenticate(sanitized: ServerWebExchange, chain: GatewayFilterChain, token: String): Mono<Void> {
        if (token.isEmpty()) {
            return sanitized.writeProblem(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "인증이 필요합니다.")
        }
        return decoder.decode(token).timedStage(registry, "jwt-decode")
            .map { jwt ->
                val memberId = jwt.subject?.toLongOrNull() ?: throw IllegalArgumentException("유효하지 않은 회원 ID")
                memberId to (jwt.claims["role"] as? String)
            }
            .onErrorResume { Mono.empty() }
            .flatMap { (memberId, role) ->
                sanitized.attributes[GatewayAttributes.MEMBER_ID] = memberId
                role?.let { sanitized.attributes[GatewayAttributes.MEMBER_ROLE] = it }
                chain.filter(sanitized).thenReturn(true)
            }
            .switchIfEmpty(Mono.defer { sanitized.writeProblem(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "인증이 필요합니다.").thenReturn(false) })
            .then()
    }
}

internal fun bearerToken(authorization: String?): String? {
    if (authorization == null ||
        !(authorization.equals("Bearer", ignoreCase = true) || authorization.startsWith("Bearer ", ignoreCase = true))
    ) {
        return null
    }
    return authorization.substringAfter(' ', "").trim()
}
