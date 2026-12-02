package io.github.ticketing.booking.adapter.provided.web

import io.github.ticketing.IntegrationTestSupport
import io.github.ticketing.MutableClock
import io.github.ticketing.booking.application.port.provided.RegisterScheduleSeatsCommand
import io.github.ticketing.booking.application.port.provided.RegisterScheduleSeatsUseCase
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.assertj.MockMvcTester
import ticketing.jooq.booking.tables.references.BOOKING_SEAT
import ticketing.jooq.booking.tables.references.SOLD_SEAT
import tools.jackson.databind.json.JsonMapper
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.UUID
import ticketing.jooq.booking.tables.references.BOOKING_ as BOOKING

class BookingReadApiIntegrationTests(
    private val mockMvcTester: MockMvcTester,
    private val dsl: DSLContext,
    private val clock: MutableClock,
    private val register: RegisterScheduleSeatsUseCase,
) : IntegrationTestSupport() {
    private val json = JsonMapper.builder().build()
    private val now = Instant.now().truncatedTo(ChronoUnit.SECONDS)

    @BeforeEach
    fun fixClock() {
        clock.now = now
    }

    private fun member(role: String = "USER"): Pair<Long, String> {
        val email = "booking-read-${UUID.randomUUID()}@example.com"
        val signup = mockMvcTester.post().uri("/api/v1/members").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(mapOf("email" to email, "password" to "password123", "name" to "회원", "role" to role)))
            .exchange()
        assertThat(signup).hasStatus(HttpStatus.CREATED)
        val login = mockMvcTester.post().uri("/api/v1/auth/tokens").contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(mapOf("email" to email, "password" to "password123")))
            .exchange()
        assertThat(login).hasStatus(HttpStatus.OK)
        return (json.readValue(signup.response.contentAsString, Map::class.java)["id"] as Number).toLong() to
            (json.readValue(login.response.contentAsString, Map::class.java)["accessToken"] as String)
    }

    private fun schedule(performanceId: Long, organizerId: Long, startsAt: Instant = now.plusSeconds(86400)): Long {
        val id = System.nanoTime()
        register.register(
            RegisterScheduleSeatsCommand(
                id,
                performanceId,
                "공연",
                organizerId,
                startsAt,
                (1L..6L).map { RegisterScheduleSeatsCommand.SeatInfo(it, "R", "좌석 $it", BigDecimal(100)) },
            ),
        )
        return id
    }

    private fun booking(memberId: Long, scheduleId: Long, seat: Long, state: String, expiry: Instant, payment: Boolean = false): Long {
        val record = dsl.insertInto(BOOKING)
            .set(BOOKING.MEMBER_ID, memberId).set(BOOKING.SCHEDULE_ID, scheduleId).set(BOOKING.STATUS, state)
            .set(BOOKING.TOTAL_AMOUNT, 100L).set(BOOKING.HOLD_TOKEN, UUID.randomUUID().toString())
            .set(BOOKING.IDEMPOTENCY_KEY, UUID.randomUUID().toString()).set(BOOKING.EXPIRES_AT, expiry.atOffset(ZoneOffset.UTC))
            .set(BOOKING.PAYMENT_REQUESTED_AT, if (payment) now.minusSeconds(60).atOffset(ZoneOffset.UTC) else null)
            .set(BOOKING.CREATED_AT, now.atOffset(ZoneOffset.UTC)).set(BOOKING.VERSION, 0L)
            .returning(BOOKING.ID).fetchOne()
        val id = requireNotNull(record?.id)
        dsl.insertInto(BOOKING_SEAT).set(BOOKING_SEAT.BOOKING_ID, id).set(BOOKING_SEAT.SEAT_ID, seat)
            .set(BOOKING_SEAT.PRICE, 100L).execute()
        if (state == "CONFIRMED") {
            dsl.insertInto(SOLD_SEAT).set(SOLD_SEAT.SCHEDULE_ID, scheduleId).set(SOLD_SEAT.SEAT_ID, seat)
                .set(SOLD_SEAT.BOOKING_ID, id).set(SOLD_SEAT.SOLD_AT, now.atOffset(ZoneOffset.UTC)).execute()
        }
        return id
    }

    @Test
    fun `잔여 좌석은 판매와 유효한 예매를 제외하고 만료와 결제 유예를 반영한다`() {
        val scheduleId = schedule(System.nanoTime(), 3)
        booking(1, scheduleId, 1, "CONFIRMED", now.plusSeconds(60))
        booking(1, scheduleId, 2, "PENDING", now.plusSeconds(60))
        booking(1, scheduleId, 3, "PENDING", now.minusSeconds(1))
        booking(1, scheduleId, 4, "PENDING", now.minusSeconds(60), payment = true)
        booking(1, scheduleId, 5, "PENDING", now.minusSeconds(1800), payment = true)

        assertThat(mockMvcTester.get().uri("/api/v1/schedules/availability").param("scheduleIds", "$scheduleId,${scheduleId + 1}"))
            .hasStatus(HttpStatus.OK)
            .bodyJson().apply {
                extractingPath("$.length()").isEqualTo(1)
                extractingPath("$[0].totalSeats").isEqualTo(6)
                extractingPath("$[0].availableSeats").isEqualTo(3)
            }
        assertThat(mockMvcTester.get().uri("/api/v1/schedules/availability").param("scheduleIds", (1..51).joinToString(",")))
            .hasStatus(HttpStatus.BAD_REQUEST)
            .bodyJson().extractingPath("$.code").isEqualTo("INVALID_REQUEST")
    }

    private fun myIds(token: String, vararg params: Pair<String, String>): List<Long> {
        val request = mockMvcTester.get().uri("/api/v1/bookings/me").header("Authorization", "Bearer $token")
        params.forEach { (name, value) -> request.param(name, value) }
        val response = request.exchange()
        assertThat(response).hasStatus(HttpStatus.OK)
        val items = json.readValue(response.response.contentAsString, Map::class.java)["items"] as List<*>
        return items.map { ((it as Map<*, *>)["bookingId"] as Number).toLong() }
    }

    @Test
    fun `view로 다가오는 공연, 지난 공연, 취소·만료 예매를 나눠 조회하고 생략하면 전부 반환한다`() {
        val (memberId, token) = member()
        val performance = System.nanoTime()
        val future = schedule(performance, 1, now.plusSeconds(3600))
        val past = schedule(performance + 1, 1, now.minusSeconds(3600))
        val upcomingPending = booking(memberId, future, 1, "PENDING", now.plusSeconds(60))
        val upcomingConfirmed = booking(memberId, future, 2, "CONFIRMED", now.plusSeconds(60))
        val pastConfirmed = booking(memberId, past, 1, "CONFIRMED", now.plusSeconds(60))
        val pastPending = booking(memberId, past, 2, "PENDING", now.plusSeconds(60))
        val cancelled = booking(memberId, future, 3, "CANCELLED", now.plusSeconds(60))
        val expired = booking(memberId, past, 3, "EXPIRED", now.plusSeconds(60))

        assertThat(myIds(token, "view" to "UPCOMING")).containsExactly(upcomingConfirmed, upcomingPending)
        assertThat(myIds(token, "view" to "PAST")).containsExactly(pastConfirmed)
        assertThat(myIds(token, "view" to "CANCELLED")).containsExactly(expired, cancelled)
        assertThat(myIds(token)).containsExactly(expired, cancelled, pastPending, pastConfirmed, upcomingConfirmed, upcomingPending)
    }

    @Test
    fun `회차 시작이 현재와 같으면 지난 공연이고 1초 뒤면 다가오는 공연이다`() {
        val (memberId, token) = member()
        val performance = System.nanoTime()
        val atNow = schedule(performance, 1, now)
        val afterNow = schedule(performance + 1, 1, now.plusSeconds(1))
        val started = booking(memberId, atNow, 1, "CONFIRMED", now.plusSeconds(60))
        val notStarted = booking(memberId, afterNow, 1, "CONFIRMED", now.plusSeconds(60))

        assertThat(myIds(token, "view" to "PAST")).containsExactly(started)
        assertThat(myIds(token, "view" to "UPCOMING")).containsExactly(notStarted)
    }

    @Test
    fun `view는 공연 필터와 커서와 함께 동작하고 다른 회원 예매는 포함하지 않는다`() {
        val (memberId, token) = member()
        val (otherId, _) = member()
        val performance = System.nanoTime()
        val future = schedule(performance, 1, now.plusSeconds(3600))
        val otherPerformance = schedule(performance + 1, 1, now.plusSeconds(3600))
        val first = booking(memberId, future, 1, "CONFIRMED", now.plusSeconds(60))
        val second = booking(memberId, future, 2, "CONFIRMED", now.plusSeconds(60))
        booking(memberId, otherPerformance, 1, "CONFIRMED", now.plusSeconds(60))
        booking(otherId, future, 3, "CONFIRMED", now.plusSeconds(60))

        assertThat(myIds(token, "view" to "UPCOMING", "performanceId" to "$performance")).containsExactly(second, first)
        assertThat(myIds(token, "view" to "UPCOMING", "performanceId" to "$performance", "cursor" to "$second"))
            .containsExactly(first)
        assertThat(myIds(token, "view" to "UPCOMING", "performanceId" to "$performance", "size" to "1")).containsExactly(second)
    }

    @Test
    fun `잘못된 view는 400 INVALID_REQUEST로 거부한다`() {
        val (_, token) = member()

        assertThat(mockMvcTester.get().uri("/api/v1/bookings/me").param("view", "upcoming").header("Authorization", "Bearer $token"))
            .hasStatus(HttpStatus.BAD_REQUEST)
            .bodyJson().extractingPath("$.code").isEqualTo("INVALID_REQUEST")
    }

    @Test
    fun `내 예매에 공연 ID가 있으며 공연별로 필터한다`() {
        val (memberId, token) = member()
        val firstPerformance = System.nanoTime()
        val first = schedule(firstPerformance, 1)
        val second = schedule(firstPerformance + 1, 1)
        val id = booking(memberId, first, 1, "PENDING", now.plusSeconds(60))
        booking(memberId, second, 1, "PENDING", now.plusSeconds(60))

        assertThat(
            mockMvcTester.get().uri(
                "/api/v1/bookings/me",
            ).param("performanceId", "$firstPerformance").header("Authorization", "Bearer $token"),
        )
            .hasStatus(HttpStatus.OK)
            .bodyJson().apply {
                extractingPath("$.items.length()").isEqualTo(1)
                extractingPath("$.items[0].bookingId").convertTo(Long::class.java).isEqualTo(id)
                extractingPath("$.items[0].performanceId").convertTo(Long::class.java).isEqualTo(firstPerformance)
            }
    }

    @Test
    fun `내 예매 목록에 선점 만료 시각과 결제 요청 시각이 나타난다`() {
        val (memberId, token) = member()
        val scheduleId = schedule(System.nanoTime(), 1)
        val expiresAt = now.plusSeconds(60)
        booking(memberId, scheduleId, 1, "PENDING", expiresAt)
        booking(memberId, scheduleId, 2, "PENDING", expiresAt, payment = true)

        val response = mockMvcTester.get().uri("/api/v1/bookings/me").header("Authorization", "Bearer $token").exchange()

        assertThat(response).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.items[0].expiresAt").isEqualTo(expiresAt.toString())
            extractingPath("$.items[0].paymentRequestedAt").isEqualTo(now.minusSeconds(60).toString())
            extractingPath("$.items[1].expiresAt").isEqualTo(expiresAt.toString())
            extractingPath("$.items[1].paymentRequestedAt").isNull()
        }
    }

    @Test
    fun `내 예매 상세에 회차와 결제 요청 시각이 나타난다`() {
        val (memberId, token) = member()
        val scheduleId = schedule(System.nanoTime(), 1)
        val expiresAt = now.plusSeconds(60)
        val unpaid = booking(memberId, scheduleId, 1, "PENDING", expiresAt)
        val requested = booking(memberId, scheduleId, 2, "PENDING", expiresAt, payment = true)

        val unpaidResponse = mockMvcTester.get().uri("/api/v1/bookings/$unpaid").header("Authorization", "Bearer $token").exchange()
        val requestedResponse = mockMvcTester.get().uri("/api/v1/bookings/$requested").header("Authorization", "Bearer $token").exchange()

        assertThat(unpaidResponse).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.scheduleId").convertTo(Long::class.java).isEqualTo(scheduleId)
            extractingPath("$.paymentRequestedAt").isNull()
        }
        assertThat(requestedResponse).hasStatus(HttpStatus.OK).bodyJson().apply {
            extractingPath("$.scheduleId").convertTo(Long::class.java).isEqualTo(scheduleId)
            extractingPath("$.paymentRequestedAt").isEqualTo(now.minusSeconds(60).toString())
        }
    }

    @Test
    fun `판매 현황은 본인 회차만 보이고 주최자만 접근한다`() {
        val (organizerId, organizer) = member("ORGANIZER")
        val (otherId, _) = member("ORGANIZER")
        val (_, user) = member()
        val performanceId = System.nanoTime()
        val mine = schedule(performanceId, organizerId)
        val others = schedule(performanceId + 1, otherId)
        booking(1, mine, 1, "CONFIRMED", now.plusSeconds(60))
        booking(1, mine, 2, "PENDING", now.plusSeconds(60))

        // 다른 테스트가 고정 organizerId로 등록한 회차와 생성된 회원 id가 겹칠 수 있어 건수 대신 회차 id로 검증한다
        val mineRow = "$[?(@.scheduleId == $mine)]"
        assertThat(mockMvcTester.get().uri("/api/v1/organizer/sales").header("Authorization", "Bearer $organizer"))
            .hasStatus(HttpStatus.OK)
            .bodyJson().apply {
                extractingPath(mineRow).asArray().hasSize(1)
                extractingPath("$[?(@.scheduleId == $others)]").isEmpty()
                extractingPath("$mineRow.totalSeats").asArray().containsExactly(6)
                extractingPath("$mineRow.soldSeats").asArray().containsExactly(1)
                extractingPath("$mineRow.confirmedAmount").asArray().containsExactly(100)
            }
        assertThat(mockMvcTester.get().uri("/api/v1/organizer/sales").header("Authorization", "Bearer $user"))
            .hasStatus(HttpStatus.FORBIDDEN)
            .bodyJson().extractingPath("$.code").isEqualTo("FORBIDDEN")
        assertThat(mockMvcTester.get().uri("/api/v1/organizer/sales"))
            .hasStatus(HttpStatus.UNAUTHORIZED)
            .bodyJson().extractingPath("$.code").isEqualTo("UNAUTHORIZED")
    }
}
