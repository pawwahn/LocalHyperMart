package com.hyperlocalmart.delivery.service;

import com.hyperlocalmart.delivery.dto.response.VendorDirectCompletedTripResponse;
import com.hyperlocalmart.delivery.entity.DeliveryAssignment;
import com.hyperlocalmart.delivery.repository.DeliveryAssignmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class VendorAgentTripQueryService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final DeliveryAssignmentRepository deliveryAssignmentRepository;

    @Transactional(readOnly = true)
    public List<VendorDirectCompletedTripResponse> listCompletedVendorDirect(
            UUID agentId, UUID vendorId, LocalDate from, LocalDate to) {
        Instant start = from.atStartOfDay(IST).toInstant();
        Instant end = to.plusDays(1).atStartOfDay(IST).toInstant();
        List<DeliveryAssignment> rows = vendorId == null
                ? deliveryAssignmentRepository.findCompletedVendorDirectByAgentBetween(agentId, start, end)
                : deliveryAssignmentRepository.findCompletedVendorDirectByVendorBetween(vendorId, agentId, start, end);
        return rows.stream().map(this::toTrip).toList();
    }

    private VendorDirectCompletedTripResponse toTrip(DeliveryAssignment assignment) {
        return VendorDirectCompletedTripResponse.builder()
                .orderId(assignment.getOrderId())
                .vendorSubOrderId(assignment.getVendorSubOrderId())
                .orderNumber(assignment.getOrderNumber())
                .vendorId(assignment.getVendorId())
                .shopName(assignment.getSourceShopName())
                .shopPhone(assignment.getSourceShopPhone())
                .completedAt(assignment.getCompletedAt())
                .build();
    }
}