package io.github.ticketing.realtime.queue

import io.github.ticketing.realtime.support.RealtimeException
import io.github.ticketing.realtime.support.memberId
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/v1/admin/queues/{scheduleId}/window")
class QueueWindowController(private val service: QueueWindowService) {
    @GetMapping
    suspend fun get(
        @PathVariable scheduleId: Long,
        @RequestHeader("X-Member-Id", required = false) member: String?,
        @RequestHeader("X-Member-Role", required = false) role: String?,
    ): QueueWindow {
        requireAdministrator(member, role)
        return service.get(scheduleId)
    }

    @PutMapping
    suspend fun put(
        @PathVariable scheduleId: Long,
        @RequestHeader("X-Member-Id", required = false) member: String?,
        @RequestHeader("X-Member-Role", required = false) role: String?,
        @RequestBody window: QueueWindow,
    ): QueueWindow = service.put(scheduleId, requireAdministrator(member, role), window)

    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    suspend fun delete(
        @PathVariable scheduleId: Long,
        @RequestHeader("X-Member-Id", required = false) member: String?,
        @RequestHeader("X-Member-Role", required = false) role: String?,
    ) {
        service.delete(scheduleId, requireAdministrator(member, role))
    }

    private fun requireAdministrator(member: String?, role: String?): Long {
        val id = memberId(member)
        if (role != "ADMIN") throw RealtimeException(HttpStatus.FORBIDDEN, "FORBIDDEN")
        return id
    }
}
