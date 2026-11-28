package com.hyperlocalmart.payment.service;

import com.hyperlocalmart.payment.dto.request.RecordDriverHirePerRideFeeRequest;
import com.hyperlocalmart.payment.entity.DriverHirePerRideFee;
import com.hyperlocalmart.payment.repository.DriverHirePerRideFeeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.RoundingMode;
import java.time.Instant;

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
}