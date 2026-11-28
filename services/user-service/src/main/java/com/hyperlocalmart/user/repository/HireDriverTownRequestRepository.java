package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.HireDriverTownRequest;
import com.hyperlocalmart.user.entity.HireDriverTownRequestStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface HireDriverTownRequestRepository extends JpaRepository<HireDriverTownRequest, UUID> {

    List<HireDriverTownRequest> findByStatusOrderByCreatedAtDesc(HireDriverTownRequestStatus status);

    List<HireDriverTownRequest> findAllByOrderByCreatedAtDesc();
}