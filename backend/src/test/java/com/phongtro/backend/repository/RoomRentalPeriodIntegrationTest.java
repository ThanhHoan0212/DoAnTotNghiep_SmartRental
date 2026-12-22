package com.phongtro.backend.repository;

import com.phongtro.backend.dto.response.RoomRentalPeriod;
import com.phongtro.backend.entity.*;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

@DataJpaTest(showSql = false, properties = "spring.jpa.hibernate.ddl-auto=validate")
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@EnabledIfEnvironmentVariable(named = "RUN_RENTAL_DATABASE_TEST", matches = "true")
class RoomRentalPeriodIntegrationTest {
    @Autowired EntityManager em;
    @Autowired ContractRepository contracts;

    private <T extends BaseEntity> T save(T entity) {
        entity.setCreatedAt(Instant.now());
        entity.setUpdatedAt(Instant.now());
        em.persist(entity);
        return entity;
    }

    private User person(Role role) {
        return save(User.builder().email(UUID.randomUUID() + "@example.invalid").fullName("Test")
                .passwordHash("unused").role(role).build());
    }

    @Test
    void onlyTheActivePeriodIsReturnedAfterRerentingARoom() {
        var landlord = person(Role.LANDLORD);
        var tenant = person(Role.TENANT);
        var room = save(Room.builder().landlord(landlord).title("Test").address("Test").district("Test")
                .status(RoomStatus.RENTED).area(20.).price(3000000.).build());
        LocalDate start = LocalDate.of(2026, 9, 1);
        Instant activation = Instant.parse("2026-08-22T08:10:00Z");
        save(Contract.builder().contractCode(UUID.randomUUID().toString()).tenant(tenant).landlord(landlord)
                .room(room).monthlyRent(3000000.).depositAmount(3000000.).status(ContractStatus.EXPIRED)
                .startDate(start.minusYears(1)).endDate(start.minusDays(1)).build());
        save(Contract.builder().contractCode(UUID.randomUUID().toString()).tenant(tenant).landlord(landlord)
                .room(room).monthlyRent(3000000.).depositAmount(3000000.).status(ContractStatus.ACTIVE)
                .startDate(start).endDate(start.plusYears(1)).agreedEndDate(start.plusMonths(4))
                .activatedAt(activation).build());
        em.flush();
        em.clear();
        assertEquals(List.of(new RoomRentalPeriod(room.getId(), start, start.plusYears(1),
                start.plusMonths(4), activation)), contracts.findActiveRentalPeriods(List.of(room.getId())));
    }
}
