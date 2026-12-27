package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverBlockedDate;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface HireDriverBlockedDateRepository extends JpaRepository<HireDriverBlockedDate, UUID> {

    List<HireDriverBlockedDate> findByProfileIdOrderByBlockDateAsc(UUID profileId);

    boolean existsByProfileIdAndBlockDate(UUID profileId, LocalDate blockDate);

    Optional<HireDriverBlockedDate> findByProfileIdAndBlockDate(UUID profileId, LocalDate blockDate);

    List<HireDriverBlockedDate> findByProfileIdInAndBlockDate(Collection<UUID> profileIds, LocalDate blockDate);

    void deleteByProfileIdAndBlockDate(UUID profileId, LocalDate blockDate);

    void deleteByProfileIdAndBookingOrderId(UUID profileId, UUID bookingOrderId);
}