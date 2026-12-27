package com.hyperlocalmart.order.client;

import com.hyperlocalmart.order.config.RestClientFactory;
import com.hyperlocalmart.order.config.NotificationServiceProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class NotificationClient {

    private static final List<String> CHANNELS = List.of("SMS", "PUSH");

    private final RestClientFactory restClients;
    private final NotificationServiceProperties notificationServiceProperties;

    public void notifyOrderPlaced(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                  String orderNumber, BigDecimal totalAmount) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("totalAmount", totalAmount.toPlainString());
        send("ORDER_PLACED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyOrderCancelled(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                     String orderNumber, String reason) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("reason", reason == null || reason.isBlank() ? "Cancelled" : reason);
        send("ORDER_CANCELLED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyRefundInitiated(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                      String orderNumber, BigDecimal amount, int workingDays) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("amount", amount.toPlainString());
        params.put("workingDays", String.valueOf(workingDays));
        send("REFUND_INITIATED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifySubOrderReady(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                    String orderNumber, String shopName) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("shopName", shopName == null || shopName.isBlank() ? "your shop" : shopName);
        send("SUB_ORDER_READY", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyOrderDelivered(UUID townId, UUID orderId, UUID buyerId, String buyerPhone, String orderNumber) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        send("ORDER_DELIVERED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyPaymentFailed(UUID townId, UUID orderId, UUID buyerId, String buyerPhone, String orderNumber) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        send("PAYMENT_FAILED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyItemCancelledStoreCredit(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                               String orderNumber, String itemName, BigDecimal amount,
                                               BigDecimal balance) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("itemName", itemName);
        params.put("amount", amount.toPlainString());
        params.put("balance", balance.toPlainString());
        send("ITEM_CANCELLED_STORE_CREDIT", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyItemRestored(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                   String orderNumber, String itemName, BigDecimal amount) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("itemName", itemName);
        params.put("amount", amount.toPlainString());
        send("ITEM_RESTORED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyClaimOpened(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                  String orderNumber, String claimType, String itemName) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("claimType", claimType);
        params.put("itemName", itemName == null || itemName.isBlank() ? "your order" : itemName);
        send("CLAIM_OPENED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyClaimResolved(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                    String orderNumber, BigDecimal amount, String itemName) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("amount", amount == null ? "0" : amount.toPlainString());
        params.put("itemName", itemName == null || itemName.isBlank() ? "your order" : itemName);
        send("CLAIM_RESOLVED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyClaimRejected(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                    String orderNumber, String reason) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("reason", reason == null || reason.isBlank() ? "Not eligible" : reason);
        send("CLAIM_REJECTED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyItemRemovedCodReduced(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                            String orderNumber, String itemName, BigDecimal newTotal) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("itemName", itemName == null || itemName.isBlank() ? "items" : itemName);
        params.put("newTotal", newTotal == null ? "0" : newTotal.toPlainString());
        send("ITEM_REMOVED_COD_REDUCED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyDriverHireRequest(
            UUID townId,
            UUID orderId,
            UUID driverUserId,
            String driverPhone,
            String orderNumber,
            String tripType,
            String tripTypeLabel,
            String routeSummary,
            String scheduleRiskNote) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("tripType", tripType == null ? "ROUND_TRIP" : tripType);
        params.put("tripTypeLabel", tripTypeLabel == null || tripTypeLabel.isBlank() ? "Round trip" : tripTypeLabel);
        params.put(
                "routeSummary",
                routeSummary == null || routeSummary.isBlank() ? "See app for route" : routeSummary);
        params.put(
                "scheduleRiskNote",
                scheduleRiskNote == null || scheduleRiskNote.isBlank() ? "" : scheduleRiskNote.trim() + " ");
        send("DRIVER_HIRE_REQUEST", townId, orderId, driverUserId, driverPhone, params);
    }

    public void notifyDriverHireAssigned(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                         String orderNumber, String driverName) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("driverName", driverName);
        send("DRIVER_HIRE_ASSIGNED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyDriverHireTripOtp(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                        String orderNumber, String otp) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("otp", otp);
        send("DRIVER_HIRE_TRIP_OTP", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyDriverHireTripCompleteOtp(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                                String orderNumber, String otp) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("otp", otp);
        send("DRIVER_HIRE_TRIP_COMPLETE_OTP", townId, orderId, buyerId, buyerPhone, params);
    }

    /** Buyer alerts inbox + push when a service order moves forward (diagnostics, laundry, beauty, …). */
    public void notifyOrderStatusUpdated(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                         String orderNumber, String statusLabel, String serviceName) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber == null ? "" : orderNumber);
        params.put("statusLabel", statusLabel == null || statusLabel.isBlank() ? "Updated" : statusLabel.trim());
        params.put("serviceName", serviceName == null || serviceName.isBlank() ? "Order" : serviceName.trim());
        send("ORDER_STATUS_UPDATED", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyHomeServiceInvite(
            UUID townId,
            UUID orderId,
            UUID technicianUserId,
            String technicianPhone,
            String orderNumber,
            String jobName,
            String slotLabel,
            String labourGross,
            String commissionPercent,
            String technicianNet) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber == null ? "" : orderNumber);
        params.put("jobName", jobName == null || jobName.isBlank() ? "Home service" : jobName.trim());
        params.put("slotLabel", slotLabel == null || slotLabel.isBlank() ? "See app for slot" : slotLabel.trim());
        params.put("labourGross", labourGross == null ? "0" : labourGross);
        params.put("commissionPercent", commissionPercent == null ? "0" : commissionPercent);
        params.put("technicianNet", technicianNet == null ? "0" : technicianNet);
        send("HOME_SERVICE_INVITE", townId, orderId, technicianUserId, technicianPhone, params);
    }

    /** Prefix is "Home services" so the buyer Alerts "View booking" link opens /services/orders. */
    public void notifyHomeServiceOtpRequest(
            UUID townId,
            UUID orderId,
            UUID technicianUserId,
            String technicianPhone,
            String orderNumber,
            String purposeLabel) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber == null ? "" : orderNumber);
        params.put("purposeLabel", purposeLabel == null || purposeLabel.isBlank() ? "visit" : purposeLabel.trim());
        send("HOME_SERVICE_OTP_REQUEST", townId, orderId, technicianUserId, technicianPhone, params);
    }

    public void notifyHomeServiceVisitStartOtp(
            UUID townId,
            UUID orderId,
            UUID buyerId,
            String buyerPhone,
            String orderNumber,
            String otp) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber == null ? "" : orderNumber);
        params.put("otp", otp == null ? "" : otp.trim());
        send("HOME_SERVICE_VISIT_START_OTP", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyHomeServiceVisitEndOtp(
            UUID townId,
            UUID orderId,
            UUID buyerId,
            String buyerPhone,
            String orderNumber,
            String otp) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber == null ? "" : orderNumber);
        params.put("otp", otp == null ? "" : otp.trim());
        send("HOME_SERVICE_VISIT_END_OTP", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyHomeServiceStatus(UUID townId, UUID orderId, UUID buyerId, String buyerPhone,
                                        String orderNumber, String statusLabel, String subJobName) {
        String job = subJobName == null ? "" : subJobName.trim();
        String serviceName = job.isEmpty() ? "Home services" : "Home services — " + job;
        notifyOrderStatusUpdated(townId, orderId, buyerId, buyerPhone, orderNumber, statusLabel, serviceName);
    }

    public void notifyVendorOrderNew(UUID townId, UUID orderId, UUID vendorUserId, String vendorPhone,
                                     String orderNumber, String shopName, UUID vendorSubOrderId, String subOrderNumber) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("shopName", shopName == null || shopName.isBlank() ? "your shop" : shopName);
        params.put("subOrderNumber", subOrderNumber == null ? "" : subOrderNumber);
        if (vendorSubOrderId != null) {
            params.put("vendorSubOrderId", vendorSubOrderId.toString());
        }
        send("VENDOR_ORDER_NEW", townId, orderId, vendorUserId, vendorPhone, params);
    }

    public void notifyVendorOrderAlert(UUID townId, UUID orderId, UUID vendorUserId, String vendorPhone,
                                       String orderNumber, String subOrderNumber, String shopName,
                                       UUID vendorSubOrderId, String message) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("subOrderNumber", subOrderNumber == null ? "" : subOrderNumber);
        params.put("shopName", shopName == null || shopName.isBlank() ? "your shop" : shopName);
        params.put("message", message == null || message.isBlank() ? "Pack now." : message.trim());
        if (vendorSubOrderId != null) {
            params.put("vendorSubOrderId", vendorSubOrderId.toString());
        }
        send("VENDOR_ORDER_ALERT", townId, orderId, vendorUserId, vendorPhone, params);
    }

    public void notifyHubSubOrderReady(UUID townId, UUID orderId, UUID hubUserId, String hubPhone,
                                      String orderNumber, String subOrderNumber, String shopName) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("subOrderNumber", subOrderNumber == null ? "" : subOrderNumber);
        params.put("shopName", shopName == null || shopName.isBlank() ? "Shop" : shopName);
        send("HUB_SUB_ORDER_READY", townId, orderId, hubUserId, hubPhone, params);
    }

    public void notifyDriverHireAcceptedOther(UUID townId, UUID orderId, UUID driverUserId, String orderNumber) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        send("DRIVER_HIRE_ACCEPTED_OTHER", townId, orderId, driverUserId, null, params);
    }

    public void notifyDriverHireDutyReminder(
            UUID townId, UUID orderId, UUID driverUserId, String orderNumber, String tripStartLabel) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("tripStartLabel", tripStartLabel);
        sendChannel("DRIVER_HIRE_DUTY_REMINDER", "PUSH", townId, orderId, driverUserId, null, params);
    }

    public void notifyDriverHireDutyStart(UUID townId, UUID orderId, UUID driverUserId, String orderNumber) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        sendChannel("DRIVER_HIRE_DUTY_START", "PUSH", townId, orderId, driverUserId, null, params);
    }

    public void notifyDriverHireNoShowWarning(
            UUID townId,
            UUID orderId,
            UUID driverUserId,
            String orderNumber,
            String minutesRemaining,
            String penaltyAmount) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("minutesRemaining", minutesRemaining);
        params.put("penaltyAmount", penaltyAmount);
        sendChannel("DRIVER_HIRE_NO_SHOW_WARNING", "PUSH", townId, orderId, driverUserId, null, params);
    }

    public void notifyDriverHireDutyAccepted(
            UUID townId,
            UUID orderId,
            UUID driverUserId,
            String orderNumber,
            String tripStartLabel,
            String penaltyAmount) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("tripStartLabel", tripStartLabel);
        params.put("penaltyAmount", penaltyAmount);
        sendChannel("DRIVER_HIRE_DUTY_ACCEPTED", "PUSH", townId, orderId, driverUserId, null, params);
    }

    public void notifyDriverHireDriverNoShow(
            UUID townId,
            UUID orderId,
            UUID driverUserId,
            String orderNumber,
            String penaltyAmount,
            String depositBalance) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("penaltyAmount", penaltyAmount);
        params.put("depositBalance", depositBalance);
        sendChannel("DRIVER_HIRE_DRIVER_NO_SHOW", "PUSH", townId, orderId, driverUserId, null, params);
    }

    public void notifyDriverHireDriverNoShowBuyer(
            UUID townId, UUID orderId, UUID buyerId, String buyerPhone, String orderNumber) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        send("DRIVER_HIRE_DRIVER_NO_SHOW_BUYER", townId, orderId, buyerId, buyerPhone, params);
    }

    public void notifyVendorShopRejected(UUID townId, UUID recipientUserId, String recipientPhone,
                                         UUID orderId, String orderNumber, String shopName,
                                         BigDecimal amount, String reason, String buyerPhone) {
        Map<String, String> params = new HashMap<>();
        params.put("orderNumber", orderNumber);
        params.put("shopName", shopName == null || shopName.isBlank() ? "a shop" : shopName);
        params.put("amount", amount == null ? "0" : amount.toPlainString());
        params.put("reason", reason == null || reason.isBlank() ? "Rejected" : reason);
        params.put("buyerPhone", buyerPhone == null ? "" : buyerPhone);
        send("VENDOR_SHOP_REJECTED", townId, orderId, recipientUserId, recipientPhone, params);
    }

    private void send(String eventCode, UUID townId, UUID orderId, UUID recipientUserId,
                      String recipientPhone, Map<String, String> params) {
        for (String channel : CHANNELS) {
            sendChannel(eventCode, channel, townId, orderId, recipientUserId, recipientPhone, params);
        }
    }

    private void sendChannel(String eventCode, String channel, UUID townId, UUID orderId, UUID recipientUserId,
                             String recipientPhone, Map<String, String> params) {
        try {
            RestClient client = restClients.forBaseUrl(notificationServiceProperties.getBaseUrl());
            Map<String, Object> body = new HashMap<>();
            body.put("eventCode", eventCode);
            body.put("channel", channel);
            body.put("townId", townId);
            body.put("orderId", orderId);
            body.put("recipientUserId", recipientUserId);
            body.put("recipientPhone", recipientPhone);
            body.put("params", params);
            client.post()
                    .uri("/api/v1/internal/notifications/send")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ex) {
            log.warn("Notification {}/{} failed for order {}: {}", eventCode, channel, orderId, ex.getMessage());
        }
    }
}
