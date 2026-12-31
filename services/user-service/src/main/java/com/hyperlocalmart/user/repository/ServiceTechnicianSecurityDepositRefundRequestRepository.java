package com.hyperlocalmart.user.repository;

import com.hyperlocalmart.user.entity.ServiceTechnicianSecurityDepositRefundRequest;
import com.hyperlocalmart.user.entity.ServiceTechnicianSecurityDepositRefundStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ServiceTechnicianSecurityDepositRefundRequestRepository
        extends JpaRepository<ServiceTechnicianSecurityDepositRefundRequest, UUID> {

    Optional<ServiceTechnicianSecurityDepositRefundRequest> findFirstByUserIdAndStatus(
            UUID userId, ServiceTechnicianSecurityDepositRefundStatus status);

    List<ServiceTechnicianSecurityDepositRefundRequest> findByStatusOrderByRequestedAtAsc(
            ServiceTechnicianSecurityDepositRefundStatus status);

    List<ServiceTechnicianSecurityDepositRefundRequest> findByTownIdAndStatusOrderByRequestedAtAsc(
            UUID townId, ServiceTechnicianSecurityDepositRefundStatus status);
}