package com.phongtro.backend.service;

import com.phongtro.backend.entity.*;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.repository.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class RoomViewServiceTest {
    @Mock RoomRepository rooms;
    @Mock UserRepository users;
    @Mock JdbcTemplate jdbc;
    @InjectMocks RoomViewService service;
    Room room;
    User owner;
    UUID visitor;

    @BeforeEach void setup() {
        owner = User.builder().id(UUID.randomUUID()).email("owner@test.local").role(Role.LANDLORD).build();
        room = Room.builder().id(UUID.randomUUID()).landlord(owner).status(RoomStatus.APPROVED).viewCount(10L).build();
        visitor = UUID.randomUUID();
        when(rooms.findByIdForUpdate(room.getId())).thenReturn(Optional.of(room));
    }
    @Test void firstVisitorClaimsWindowAndReturnsActualDatabaseCount() {
        when(jdbc.update(anyString(), eq(room.getId()), eq("visitor:" + visitor))).thenReturn(1);
        when(rooms.incrementViewCount(room.getId())).thenReturn(1);
        when(rooms.getViewCount(room.getId())).thenReturn(14L);
        var result = service.record(room.getId(), visitor, null);
        assertTrue(result.counted());
        assertEquals("COUNTED", result.reason());
        assertEquals(14, result.viewCount()); // Never return stale managed entity's 10 + 1.
        assertEquals(10, room.getViewCount());
    }
    @Test void repeatedRequestDoesNotIncrementOrExtendWindow() {
        when(rooms.getViewCount(room.getId())).thenReturn(12L);
        var result = service.record(room.getId(), visitor, null);
        assertFalse(result.counted()); assertEquals(12, result.viewCount());
        assertEquals("RECENT_VIEW", result.reason());
        verify(rooms, never()).incrementViewCount(any());
        verify(jdbc).update(contains("last_counted_at <= CURRENT_TIMESTAMP - INTERVAL '30 minutes'"), eq(room.getId()), eq("visitor:" + visitor));
    }
    @Test void accountIdentityIsServerDerivedAndIndependentOfBrowserId() {
        User tenant = User.builder().id(UUID.randomUUID()).email("tenant@test.local").role(Role.TENANT).build();
        when(users.findByEmail(tenant.getEmail())).thenReturn(Optional.of(tenant));
        when(rooms.getViewCount(room.getId())).thenReturn(10L);
        service.record(room.getId(), visitor, tenant.getEmail());
        service.record(room.getId(), UUID.randomUUID(), tenant.getEmail());
        verify(jdbc, times(2)).update(anyString(), eq(room.getId()), eq("user:" + tenant.getId()));
    }
    @Test void ownerAndAdminNeverCountEvenOnPrivateListings() {
        when(users.findByEmail(owner.getEmail())).thenReturn(Optional.of(owner));
        User admin = User.builder().id(UUID.randomUUID()).email("admin@test.local").role(Role.ADMIN).build();
        when(users.findByEmail(admin.getEmail())).thenReturn(Optional.of(admin));
        for (RoomStatus status : RoomStatus.values()) {
            room.setStatus(status);
            assertEquals("MANAGEMENT_PREVIEW", service.record(room.getId(), visitor, owner.getEmail()).reason());
            assertEquals("MANAGEMENT_PREVIEW", service.record(room.getId(), visitor, admin.getEmail()).reason());
        }
        verifyNoInteractions(jdbc);
        verify(rooms, never()).incrementViewCount(any());
    }
    @Test void privateListingsAndMissingGuestIdentityDoNotCount() {
        assertThrows(AppException.class, () -> service.record(room.getId(), null, null));
        for (RoomStatus status : List.of(RoomStatus.PENDING, RoomStatus.REJECTED, RoomStatus.HIDDEN)) {
            room.setStatus(status);
            assertThrows(AppException.class, () -> service.record(room.getId(), visitor, null));
        }
        verifyNoInteractions(jdbc);
        verify(rooms, never()).incrementViewCount(any());
    }
    @Test void counterFailureRollsBackInsteadOfReportingSuccessfulView() {
        when(jdbc.update(anyString(), eq(room.getId()), anyString())).thenReturn(1);
        assertThrows(IllegalStateException.class, () -> service.record(room.getId(), visitor, null));
        verify(rooms, never()).getViewCount(any());
    }

    @Test void sameVisitorCanCountOnceOnEachDifferentListing() {
        Room other = Room.builder().id(UUID.randomUUID()).landlord(owner).status(RoomStatus.APPROVED).viewCount(20L).build();
        when(rooms.findByIdForUpdate(other.getId())).thenReturn(Optional.of(other));
        Set<String> claimed = new HashSet<>();
        when(jdbc.update(anyString(), any(UUID.class), anyString())).thenAnswer(call ->
                claimed.add(call.getArgument(1).toString() + ":" + call.getArgument(2)) ? 1 : 0);
        when(rooms.incrementViewCount(any())).thenReturn(1);
        when(rooms.getViewCount(room.getId())).thenReturn(11L);
        when(rooms.getViewCount(other.getId())).thenReturn(21L);
        assertTrue(service.record(room.getId(), visitor, null).counted());
        assertTrue(service.record(other.getId(), visitor, null).counted());
        assertFalse(service.record(room.getId(), visitor, null).counted());
        assertFalse(service.record(other.getId(), visitor, null).counted());
        verify(rooms, times(1)).incrementViewCount(room.getId());
        verify(rooms, times(1)).incrementViewCount(other.getId());
    }
}
