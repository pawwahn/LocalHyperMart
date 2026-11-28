package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.dto.request.RecordDriverHirePerRideFeeRequest;
import com.hyperlocalmart.payment.entity.DriverHirePerRideFee;
import com.hyperlocalmart.payment.repository.DriverHirePerRideFeeRepository;
import com.hyperlocalmart.payment.dto.response.DriverHirePerRideFeeResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class DriverHirePerRideFeeService {

    private final DriverHirePerRideFeeRepository repository;

    @Transactional
    public void record(RecordDriverHirePerRideFeeRequest request) {
        if (request.getAmount() == null || request.getAmount().signum() <= 0) {
            return;
        }
        if (repository.findByOrderId(request.getOrderId()).isPresent()) {
            return;
        }
        try {
            repository.save(DriverHirePerRideFee.builder()
                    .orderId(request.getOrderId())
                    .townId(request.getTownId())
                    .driverUserId(request.getDriverUserId())
                    .orderNumber(request.getOrderNumber())
                    .amount(request.getAmount().setScale(2, RoundingMode.HALF_UP))
                    .recordedAt(Instant.now())
                    .build());
        } catch (DataIntegrityViolationException ignored) {
            // Idempotent: another request recorded the same trip fee.
        }
    }

    @Transactional(readOnly = true)
    public Optional<DriverHirePerRideFeeResponse> findByOrderId(UUID orderId) {
        return repository.findByOrderId(orderId).map(this::toResponse);
    }

    @Transactional(readOnly = true)
    public List<DriverHirePerRideFeeResponse> listForDriver(UUID driverUserId, int limit) {
        int cap = Math.min(Math.max(limit, 1), 100);
        return repository.findByDriverUserIdOrderByRecordedAtDesc(driverUserId, PageRequest.of(0, cap)).stream()
                .map(this::toResponse)
                .toList();
    }

    private DriverHirePerRideFeeResponse toResponse(DriverHirePerRideFee fee) {
        return DriverHirePerRideFeeResponse.builder()
                .orderId(fee.getOrderId())
                .orderNumber(fee.getOrderNumber())
                .amount(fee.getAmount())
                .recordedAt(fee.getRecordedAt())
                .billedToDriver(fee.getSettlementId() != null)
                .build();
    }
}