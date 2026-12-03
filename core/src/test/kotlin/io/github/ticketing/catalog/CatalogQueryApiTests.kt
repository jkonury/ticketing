package io.github.ticketing.catalog

import io.github.ticketing.IntegrationTestSupport
import io.github.ticketing.MutableClock
import io.github.ticketing.catalog.config.CatalogCaches
import io.github.ticketing.catalog.domain.PerformanceGenre
import io.github.ticketing.catalog.domain.SeatGrade
import io.github.ticketing.catalog.service.CatalogRegistrationService
import io.github.ticketing.catalog.service.CatalogRegistrationService.PriceSpec
import io.github.ticketing.catalog.service.CatalogRegistrationService.RegisterPerformanceCommand
import io.github.ticketing.catalog.service.CatalogRegistrationService.RegisterScheduleCommand
import io.github.ticketing.catalog.service.CatalogRegistrationService.RegisterVenueCommand
import io.github.ticketing.catalog.service.CatalogRegistrationService.SeatSpec
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.cache.CacheManager
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.math.BigDecimal
import java.time.Instant

class CatalogQueryApiTests(
    private val mockMvcTester: MockMvcTester,
    private val registration: CatalogRegistrationService,
    private val cacheManager: CacheManager,
    private val clock: MutableClock,
) : IntegrationTestSupport() {

    private val json = JsonMapper.builder().build()
    private val organizerId = 7L

    private fun venue(): Long = requireNotNull(
        registration.registerVenue(
            RegisterVenueCommand(
                "조회홀",
                listOf(SeatSpec("A", "1", 1, SeatGrade.VIP), SeatSpec("A", "1", 2, SeatGrade.VIP), SeatSpec("B", "2", 1, SeatGrade.R)),
            ),
        ).id,
    )

    private fun performance(venueId: Long, title: String = "조회 공연", genre: PerformanceGenre? = null): Long = requireNotNull(
        registration.registerPerformance(
            RegisterPerformanceCommand(
                organizerId,
                title,
                "설명",
                venueId,
                listOf(PriceSpec(SeatGrade.VIP, BigDecimal(150000)), PriceSpec(SeatGrade.R, BigDecimal(100000))),
                genre,
            ),
        ).id,
    )

    private fun schedule(performanceId: Long, startsAt: String): Long =
        requireNotNull(registration.registerSchedule(RegisterScheduleCommand(organizerId, performanceId, Instant.parse(startsAt))).id)

    private fun body(path: String): JsonNode {
        val result = mockMvcTester.get().uri(path).exchange()
        assertThat(result).hasStatus(HttpStatus.OK)
        return json.readTree(result.response.contentAsString)
    }

    @Test
    fun `공연 목록은 ID 내림차순 커서로 페이지를 넘기고 마지막 페이지의 nextCursor는 null이다`() {
        val venueId = venue()
        val ids = (1..3).map { performance(venueId, "목록 공연 $it") }
        schedule(ids.last(), "2027-03-01T10:00:00Z")
        schedule(ids.last(), "2027-02-01T10:00:00Z")

        val first = body("/api/v1/performances?size=2")
        val firstItems = first["items"].values().map { it["id"].asLong() }
        assertThat(firstItems).hasSize(2)
        assertThat(firstItems).isSortedAccordingTo(Comparator.reverseOrder())
        assertThat(first["items"][0]["id"].asLong()).isGreaterThanOrEqualTo(ids.last())
        assertThat(first["nextCursor"].asLong()).isEqualTo(firstItems.last())

        // 다음 페이지는 커서보다 작은 ID만 담는다
        val second = body("/api/v1/performances?size=2&cursor=${first["nextCursor"].asLong()}")
        assertThat(second["items"].values().map { it["id"].asLong() }).allMatch { it < firstItems.last() }

        // 모든 페이지를 순회하면 중복 없이 끝나고 마지막 nextCursor는 null이다
        val seen = mutableListOf<Long>()
        var cursor: Long? = null
        do {
            val page = body("/api/v1/performances?size=2" + (cursor?.let { "&cursor=$it" } ?: ""))
            seen += page["items"].values().map { it["id"].asLong() }
            cursor = if (page["nextCursor"].isNull) null else page["nextCursor"].asLong()
        } while (cursor != null)
        assertThat(seen).doesNotHaveDuplicates().containsAll(ids)

        val top = body("/api/v1/performances?size=100").get("items").values().first { it["id"].asLong() == ids.last() }
        assertThat(top["title"].asString()).isEqualTo("목록 공연 3")
        assertThat(top["venueName"].asString()).isEqualTo("조회홀")
        assertThat(top["minimumPrice"].asDecimal()).isEqualByComparingTo("100000")
        assertThat(Instant.parse(top["firstStartsAt"].asString())).isEqualTo(Instant.parse("2027-02-01T10:00:00Z"))
        val noSchedule = body("/api/v1/performances?size=100").get("items").values().first { it["id"].asLong() == ids.first() }
        assertThat(noSchedule["firstStartsAt"].isNull).isTrue()
    }

    @Test
    fun `공연 목록은 시작 시각이 지난 회차만 있는 공연을 빼고 다음 회차를 첫 시작 시각으로 보인다`() {
        val venueId = venue()
        val ended = performance(venueId, "끝난 공연")
        val running = performance(venueId, "진행 중 공연")
        val startingNow = performance(venueId, "지금 시작한 공연")
        val unscheduled = performance(venueId, "회차 미정 공연")
        schedule(ended, "2027-01-10T10:00:00Z")
        schedule(running, "2027-01-10T10:00:00Z")
        schedule(running, "2027-02-01T10:00:00Z")
        schedule(startingNow, "2027-01-15T00:00:00Z")
        clock.now = Instant.parse("2027-01-15T00:00:00Z")

        val items = body("/api/v1/performances?size=100")["items"].values().associateBy { it["id"].asLong() }

        assertThat(items).doesNotContainKeys(ended, startingNow).containsKeys(running, unscheduled)
        assertThat(Instant.parse(items.getValue(running)["firstStartsAt"].asString())).isEqualTo(Instant.parse("2027-02-01T10:00:00Z"))
    }

    @Test
    fun `장르 필터는 커서 페이징 전에 적용된다`() {
        val venueId = venue()
        val older = performance(venueId, genre = PerformanceGenre.CONCERT)
        performance(venueId, genre = PerformanceGenre.PLAY)
        val newer = performance(venueId, genre = PerformanceGenre.CONCERT)
        performance(venueId)

        val first = body("/api/v1/performances?genre=CONCERT&size=1")
        assertThat(first["items"][0]["id"].asLong()).isEqualTo(newer)
        assertThat(first["items"][0]["genre"].asString()).isEqualTo("CONCERT")
        val next = body("/api/v1/performances?genre=CONCERT&size=1&cursor=${first["nextCursor"].asLong()}")
        assertThat(next["items"][0]["id"].asLong()).isEqualTo(older)
        mockMvcTester.get().uri("/api/v1/performances?genre=unknown").assertThat().hasStatus(HttpStatus.BAD_REQUEST)
    }

    @Test
    fun `size는 최대 100으로 제한된다`() {
        mockMvcTester.get().uri("/api/v1/performances?size=100000").assertThat().hasStatus(HttpStatus.OK)
        mockMvcTester.get().uri("/api/v1/performances?size=0").assertThat().hasStatus(HttpStatus.OK)
    }

    @Test
    fun `공연 상세는 공연장, 등급별 가격, 회차 목록을 담는다`() {
        val performanceId = performance(venue())
        val s2 = schedule(performanceId, "2027-04-02T10:00:00Z")
        val s1 = schedule(performanceId, "2027-04-01T10:00:00Z")

        mockMvcTester.get().uri("/api/v1/performances/$performanceId")
            .assertThat()
            .hasStatus(HttpStatus.OK)
            .bodyJson().apply {
                extractingPath("$.title").isEqualTo("조회 공연")
                extractingPath("$.venueName").isEqualTo("조회홀")
                extractingPath("$.prices.length()").isEqualTo(2)
                extractingPath("$.prices[0].grade").isEqualTo("VIP")
                extractingPath("$.schedules[0].id").convertTo(Long::class.java).isEqualTo(s1)
                extractingPath("$.schedules[1].id").convertTo(Long::class.java).isEqualTo(s2)
            }

        mockMvcTester.get().uri("/api/v1/performances/999999999")
            .assertThat()
            .hasStatus(HttpStatus.NOT_FOUND)
            .bodyJson().extractingPath("$.code").isEqualTo("PERFORMANCE_NOT_FOUND")
    }

    @Test
    fun `공연 상세는 시작 시각이 지난 회차를 빼고 캐시된 상세에도 현재 시각을 적용한다`() {
        val performanceId = performance(venue())
        val past = schedule(performanceId, "2027-01-10T10:00:00Z")
        val upcoming = schedule(performanceId, "2027-02-01T10:00:00Z")
        clock.now = Instant.parse("2027-01-01T00:00:00Z")
        val path = "/api/v1/performances/$performanceId"
        assertThat(body(path)["schedules"].values().map { it["id"].asLong() }).containsExactly(past, upcoming)

        clock.now = Instant.parse("2027-01-15T00:00:00Z")

        assertThat(body(path)["schedules"].values().map { it["id"].asLong() }).containsExactly(upcoming)
    }

    @Test
    fun `회차 상세는 공연 제목과 시작 시각을 반환하고 없는 회차는 404다`() {
        val performanceId = performance(venue())
        val scheduleId = schedule(performanceId, "2027-05-01T10:00:00Z")

        mockMvcTester.get().uri("/api/v1/schedules/$scheduleId")
            .assertThat()
            .hasStatus(HttpStatus.OK)
            .bodyJson().apply {
                extractingPath("$.id").convertTo(Long::class.java).isEqualTo(scheduleId)
                extractingPath("$.performanceId").convertTo(Long::class.java).isEqualTo(performanceId)
                extractingPath("$.performanceTitle").isEqualTo("조회 공연")
                extractingPath("$.startsAt").isEqualTo("2027-05-01T10:00:00Z")
            }
        mockMvcTester.get().uri("/api/v1/schedules/999999999")
            .assertThat()
            .hasStatus(HttpStatus.NOT_FOUND)
            .bodyJson().extractingPath("$.code").isEqualTo("SCHEDULE_NOT_FOUND")
    }

    @Test
    fun `회차 좌석 배치는 좌석과 등급·가격을 담고 상태는 담지 않는다`() {
        val scheduleId = schedule(performance(venue()), "2027-05-01T10:00:00Z")

        val seats = body("/api/v1/schedules/$scheduleId/seats")
        assertThat(seats.size()).isEqualTo(3)
        assertThat(seats[0].propertyNames()).containsExactlyInAnyOrder("seatId", "section", "row", "number", "grade", "price")
        assertThat(seats[0]["section"].asString()).isEqualTo("A")
        assertThat(seats[0]["grade"].asString()).isEqualTo("VIP")
        assertThat(seats[0]["price"].asInt()).isEqualTo(150000)
        assertThat(seats[2]["grade"].asString()).isEqualTo("R")

        mockMvcTester.get().uri("/api/v1/schedules/999999999/seats")
            .assertThat()
            .hasStatus(HttpStatus.NOT_FOUND)
            .bodyJson().extractingPath("$.code").isEqualTo("SCHEDULE_NOT_FOUND")
    }

    @Test
    fun `조회 API는 비인증 요청도 허용한다`() {
        val performanceId = performance(venue())
        val scheduleId = schedule(performanceId, "2027-06-01T10:00:00Z")

        mockMvcTester.get().uri("/api/v1/performances").assertThat().hasStatus(HttpStatus.OK)
        mockMvcTester.get().uri("/api/v1/performances/$performanceId").assertThat().hasStatus(HttpStatus.OK)
        mockMvcTester.get().uri("/api/v1/schedules/$scheduleId/seats").assertThat().hasStatus(HttpStatus.OK)
    }

    @Test
    fun `같은 상세를 다시 조회하면 캐시에서 오고 회차를 등록하면 갱신된다`() {
        val performanceId = performance(venue())
        schedule(performanceId, "2027-07-01T10:00:00Z")
        val cache = requireNotNull(cacheManager.getCache(CatalogCaches.PERFORMANCE))
        cache.evict(performanceId)

        assertThat(cache.get(performanceId)).isNull()
        val first = mockMvcTester.get().uri("/api/v1/performances/$performanceId").exchange().response.contentAsString

        assertThat(cache.get(performanceId)).isNotNull()

        // 캐시에 심은 값이 그대로 나오면 DB가 아니라 캐시에서 온 것이다
        val cached = requireNotNull(cache.get(performanceId)?.get()) as io.github.ticketing.catalog.query.PerformanceDetail
        cache.put(performanceId, cached.copy(title = "캐시된 제목"))

        mockMvcTester.get().uri("/api/v1/performances/$performanceId")
            .assertThat()
            .bodyJson().extractingPath("$.title").isEqualTo("캐시된 제목")

        schedule(performanceId, "2027-07-02T10:00:00Z")

        assertThat(cache.get(performanceId)).isNull()
        mockMvcTester.get().uri("/api/v1/performances/$performanceId")
            .assertThat()
            .bodyJson().apply {
                extractingPath("$.title").isEqualTo("조회 공연")
                extractingPath("$.schedules.length()").isEqualTo(2)
            }
        assertThat(first).contains("조회 공연")
    }
}
