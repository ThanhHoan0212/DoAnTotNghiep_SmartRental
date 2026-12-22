package com.phongtro.backend.dto.response;

import com.fasterxml.jackson.annotation.JsonIgnore;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record RoomRentalPeriod(@JsonIgnore UUID roomId, LocalDate startDate, LocalDate endDate,
                               LocalDate agreedEndDate, Instant activatedAt) {}
