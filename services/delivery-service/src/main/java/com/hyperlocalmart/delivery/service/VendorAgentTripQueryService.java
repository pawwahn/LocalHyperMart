package com.hyperlocalmart.delivery.service;

import com.hyperlocalmart.delivery.client.OrderClient;
import com.hyperlocalmart.delivery.dto.response.VendorDirectCompletedTripResponse;
import com.hyperlocalmart.delivery.entity.DeliveryAssignment;
import com.hyperlocalmart.delivery.repository.DeliveryAssignmentRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class VendorAgentTripQueryService {

    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");

    private final DeliveryAssignmentRepository deliveryAssignmentRepository;
    private final OrderClient orderClient;

    @Transactional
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
        UUID vendorId = resolveVendorId(assignment);
        return VendorDirectCompletedTripResponse.builder()
                .orderId(assignment.getOrderId())
                .vendorSubOrderId(assignment.getVendorSubOrderId())
                .orderNumber(assignment.getOrderNumber())
                .vendorId(vendorId)
                .shopName(assignment.getSourceShopName())
                .shopPhone(assignment.getSourceShopPhone())
                .completedAt(assignment.getCompletedAt())
                .build();
    }

    private UUID resolveVendorId(DeliveryAssignment assignment) {
        if (assignment.getVendorId() != null) {
            return assignment.getVendorId();
        }
        if (assignment.getVendorSubOrderId() == null) {
            return null;
        }
        try {
            UUID fromOrder = orderClient.getSubOrder(assignment.getVendorSubOrderId()).vendorId();
            if (fromOrder != null) {
                assignment.setVendorId(fromOrder);
                deliveryAssignmentRepository.save(assignment);
            }
            return fromOrder;
        } catch (RuntimeException ex) {
            log.warn("Could not resolve vendor for assignment {}: {}", assignment.getId(), ex.getMessage());
            return null;
        }
    }
}