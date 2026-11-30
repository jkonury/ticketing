package io.github.ticketing.gateway.route

import io.github.ticketing.gateway.admission.AdmissionTokenFilter
import io.github.ticketing.gateway.auth.GatewayAttributes
import io.github.ticketing.gateway.auth.MEMBER_HEADER
import io.github.ticketing.gateway.auth.MEMBER_ROLE_HEADER
import io.github.ticketing.gateway.ratelimit.RateLimitFilter
import io.github.ticketing.gateway.sse.SseTicketFilter
import io.github.ticketing.gateway.support.writeProblem
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.cloud.gateway.filter.GatewayFilter
import org.springframework.cloud.gateway.route.RouteLocator
import org.springframework.cloud.gateway.route.builder.RouteLocatorBuilder
import org.springframework.cloud.gateway.route.builder.routes
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpStatus

private const val DEFAULT_BOOKING_BODY_MAX_BYTES = 16384

@ConfigurationProperties("ticketing.gateway")
data class GatewayProperties(
    val coreUri: String = "http://localhost:18080",
    val realtimeUri: String = "http://localhost:18081",
    val paymentUri: String = "http://localhost:18085",
    val settlementUri: String = "http://localhost:18086",
    val bookingBodyMaxBytes: Int = DEFAULT_BOOKING_BODY_MAX_BYTES,
)

private const val QUEUE_ROUTE_ORDER = -2
private const val SERVICE_ROUTE_ORDER = -1

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(GatewayProperties::class)
class GatewayRoutes {
    @Bean
    fun routes(
        builder: RouteLocatorBuilder,
        properties: GatewayProperties,
        admissionTokenFilter: AdmissionTokenFilter,
        sseTicketFilter: SseTicketFilter,
        rateLimitFilter: RateLimitFilter,
    ): RouteLocator {
        val requireMember = GatewayFilter { exchange, chain ->
            val memberId = exchange.getAttribute<Long>(GatewayAttributes.MEMBER_ID)
            if (memberId == null) {
                exchange.writeProblem(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "인증이 필요합니다.")
            } else {
                val request = exchange.request.mutate().header(MEMBER_HEADER, memberId.toString())
                exchange.getAttribute<String>(GatewayAttributes.MEMBER_ROLE)?.let { request.header(MEMBER_ROLE_HEADER, it) }
                chain.filter(exchange.mutate().request(request.build()).build())
            }
        }
        val requireBookingMember = GatewayFilter { exchange, chain ->
            if (exchange.getAttribute<Long>(GatewayAttributes.MEMBER_ID) == null) {
                exchange.writeProblem(HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "인증이 필요합니다.")
            } else {
                chain.filter(exchange)
            }
        }
        return builder.routes {
            route(id = "realtime-queues", order = QUEUE_ROUTE_ORDER, uri = properties.realtimeUri) {
                path("/api/v1/queues/**").filters { filters -> filters.filter(requireMember).filter(rateLimitFilter) }
            }
            route(id = "realtime-admin-queues", order = QUEUE_ROUTE_ORDER, uri = properties.realtimeUri) {
                path("/api/v1/admin/queues/**").filters { filters -> filters.filter(requireMember).filter(rateLimitFilter) }
            }
            // 웹훅 차단은 RequestPathGuardFilter가 라우트 선택 전에 한다
            route(id = "payment-api", order = SERVICE_ROUTE_ORDER, uri = properties.paymentUri) {
                path("/api/v1/payments/**", "/api/v1/admin/payments").filters { filters -> filters.filter(rateLimitFilter) }
            }
            route(id = "settlement-api", order = SERVICE_ROUTE_ORDER, uri = properties.settlementUri) {
                path("/api/v1/settlements", "/api/v1/admin/settlements", "/api/v1/admin/sales-stats/**")
                    .filters { filters -> filters.filter(rateLimitFilter) }
            }
            route(id = "realtime-streams", order = -1, uri = properties.realtimeUri) {
                path("/api/v1/streams/**").filters { filters -> filters.filter(sseTicketFilter) }
            }
            route(id = "core-bookings-create", order = -1, uri = properties.coreUri) {
                path("/api/v1/bookings").and().method(org.springframework.http.HttpMethod.POST)
                    .filters { filters -> filters.filter(requireBookingMember).filter(rateLimitFilter).filter(admissionTokenFilter) }
            }
            route(id = "core-coupon-claims", order = -1, uri = properties.coreUri) {
                path("/api/v1/coupons/*/claims").and().method(org.springframework.http.HttpMethod.POST)
                    .filters { filters -> filters.filter(requireBookingMember).filter(rateLimitFilter) }
            }
            route(id = "core-api", order = 0, uri = properties.coreUri) {
                path("/api/v1/**").filters { filters -> filters.filter(rateLimitFilter) }
            }
        }
    }
}
