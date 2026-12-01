package com.hyperlocalmart.order.service;

import com.hyperlocalmart.order.client.DeliveryClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.UUID;

/** Drop open delivery legs when a grocery order is cancelled. */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderDeliveryAssignmentReleaseService {

    private final DeliveryClient deliveryClient;

    public void releaseActiveAssignments(UUID orderId, String reason) {
        if (orderId == null) {
            return;
        }
        try {
            deliveryClient.cancelActiveAssignmentsForOrder(orderId, reason == null ? "" : reason);
        } catch (RuntimeException ex) {
            log.warn("Could not release delivery assignments for order {}: {}", orderId, ex.getMessage());
        }
    }
}