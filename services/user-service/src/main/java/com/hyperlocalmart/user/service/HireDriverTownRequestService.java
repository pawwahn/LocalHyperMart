package com.hyperlocalmart.user.service;

import com.hyperlocalmart.common.exception.BusinessException;
import com.hyperlocalmart.common.exception.ErrorCode;
import com.hyperlocalmart.user.dto.request.HireDriverTownExpansionRequest;
import com.hyperlocalmart.user.dto.response.HireDriverTownRequestResponse;
import com.hyperlocalmart.user.entity.HireDriverTownRequest;
import com.hyperlocalmart.user.entity.HireDriverTownRequestStatus;
import com.hyperlocalmart.user.repository.HireDriverTownRequestRepository;
import com.hyperlocalmart.user.repository.UserRepository;
import com.hyperlocalmart.user.security.HireDriverRegisterRateLimiter;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class HireDriverTownRequestService {

    private final HireDriverTownRequestRepository repository;
    private final UserRepository userRepository;
    private final HireDriverRegisterRateLimiter registerRateLimiter;

    @Transactional
    public HireDriverTownRequestResponse submit(HireDriverTownExpansionRequest request) {
        registerRateLimiter.check(request.getPhone());
        String town = request.getRequestedTownName().trim();
        if (town.length() < 2) {
            throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Enter a town or area name");
        }
        if (userRepository.existsByPhone(request.getPhone().trim())) {
            throw new BusinessException(
                    ErrorCode.CONFLICT, "This mobile already has an account — sign in if your town is live.");
        }
        String plan = normalizePlan(request.getSubscriptionPlan());
        HireDriverTownRequest row = HireDriverTownRequest.builder()
                .requestedTownName(town)
                .phone(request.getPhone().trim())
                .displayName(request.getDisplayName().trim())
                .emergencyContactName(request.getEmergencyContactName().trim())
                .emergencyContactPhone(request.getEmergencyContactPhone().trim())
                .aadhaarNumber(request.getAadhaarNumber().trim())
                .drivingLicenseNumber(request.getDrivingLicenseNumber().trim())
                .drivingLicenseValidUntil(HireDriverService.requireDlValidUntil(request.getDrivingLicenseValidUntil()))
                .subscriptionPlan(plan)
                .status(HireDriverTownRequestStatus.NEW)
                .build();
        repository.save(row);
        return toResponse(row);
    }

    @Transactional(readOnly = true)
    public List<HireDriverTownRequestResponse> adminList(String status) {
        List<HireDriverTownRequest> rows;
        if (status == null || status.isBlank() || "ALL".equalsIgnoreCase(status)) {
            rows = repository.findAllByOrderByCreatedAtDesc();
        } else {
            HireDriverTownRequestStatus st;
            try {
                st = HireDriverTownRequestStatus.valueOf(status.trim().toUpperCase());
            } catch (IllegalArgumentException ex) {
                throw new BusinessException(ErrorCode.VALIDATION_ERROR, "Unknown status filter");
            }
            rows = repository.findByStatusOrderByCreatedAtDesc(st);
        }
        return rows.stream().map(this::toResponse).toList();
    }

    private String normalizePlan(String raw) {
        if (raw == null) return "MONTHLY";
        String u = raw.trim().toUpperCase();
        return "YEARLY".equals(u) ? "YEARLY" : "MONTHLY";
    }

    private HireDriverTownRequestResponse toResponse(HireDriverTownRequest row) {
        String aadhaar = row.getAadhaarNumber();
        String masked = aadhaar.length() >= 4
                ? "XXXXXXXX" + aadhaar.substring(aadhaar.length() - 4)
                : "****";
        return HireDriverTownRequestResponse.builder()
                .id(row.getId())
                .requestedTownName(row.getRequestedTownName())
                .phone(row.getPhone())
                .displayName(row.getDisplayName())
                .emergencyContactName(row.getEmergencyContactName())
                .emergencyContactPhone(row.getEmergencyContactPhone())
                .aadhaarMasked(masked)
                .drivingLicenseNumber(row.getDrivingLicenseNumber())
                .drivingLicenseValidUntil(row.getDrivingLicenseValidUntil())
                .subscriptionPlan(row.getSubscriptionPlan())
                .status(row.getStatus().name())
                .createdAt(row.getCreatedAt())
                .build();
    }
}