package com.hyperlocalmart.user.client;

import com.hyperlocalmart.user.config.NotificationServiceProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Component
@RequiredArgsConstructor
public class NotificationClient {

    private final RestClient.Builder restClientBuilder;
    private final NotificationServiceProperties notificationServiceProperties;

    public void notifyDriverSubscriptionActive(
            UUID townId, UUID purchaseId, UUID driverUserId, String driverPhone, String plan, String validUntilLabel) {
        Map<String, String> params = new HashMap<>();
        params.put("plan", plan == null || plan.isBlank() ? "MONTHLY" : plan);
        params.put("validUntil", validUntilLabel == null ? "" : validUntilLabel);
        sendSms("DRIVER_HIRE_SUBSCRIPTION_ACTIVE", townId, purchaseId, driverUserId, driverPhone, params);
    }

    public void notifyTechnicianApplication(
            UUID townId,
            UUID profileId,
            UUID recipientUserId,
            String recipientPhone,
            String displayName,
            String skills,
            String townName) {
        Map<String, String> params = new HashMap<>();
        params.put("displayName", displayName == null ? "Technician" : displayName);
        params.put("skills", skills == null || skills.isBlank() ? "home services" : skills);
        params.put("townName", townName == null || townName.isBlank() ? "this town" : townName);
        send("TECHNICIAN_APPLICATION", townId, profileId, recipientUserId, recipientPhone, params);
    }

    private void send(
            String eventCode,
            UUID townId,
            UUID referenceId,
            UUID recipientUserId,
            String recipientPhone,
            Map<String, String> params) {
        for (String channel : List.of("SMS", "PUSH")) {
            sendChannel(eventCode, channel, townId, referenceId, recipientUserId, recipientPhone, params);
        }
    }

    private void sendChannel(
            String eventCode,
            String channel,
            UUID townId,
            UUID referenceId,
            UUID recipientUserId,
            String recipientPhone,
            Map<String, String> params) {
        if ("SMS".equals(channel) && (recipientPhone == null || recipientPhone.isBlank())) {
            return;
        }
        try {
            RestClient client = restClientBuilder.baseUrl(notificationServiceProperties.getBaseUrl()).build();
            Map<String, Object> body = new HashMap<>();
            body.put("eventCode", eventCode);
            body.put("channel", channel);
            body.put("townId", townId);
            body.put("orderId", referenceId);
            body.put("recipientUserId", recipientUserId);
            body.put("recipientPhone", recipientPhone);
            body.put("params", params);
            client.post()
                    .uri("/api/v1/internal/notifications/send")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ex) {
            log.warn("Notification {}/{} failed for user {}: {}", eventCode, channel, recipientUserId, ex.getMessage());
        }
    }

    private void sendSms(
            String eventCode,
            UUID townId,
            UUID referenceId,
            UUID recipientUserId,
            String recipientPhone,
            Map<String, String> params) {
        if (recipientPhone == null || recipientPhone.isBlank()) {
            return;
        }
        try {
            RestClient client = restClientBuilder.baseUrl(notificationServiceProperties.getBaseUrl()).build();
            Map<String, Object> body = new HashMap<>();
            body.put("eventCode", eventCode);
            body.put("channel", "SMS");
            body.put("townId", townId);
            body.put("orderId", referenceId);
            body.put("recipientUserId", recipientUserId);
            body.put("recipientPhone", recipientPhone);
            body.put("params", params);
            client.post()
                    .uri("/api/v1/internal/notifications/send")
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
        } catch (Exception ex) {
            log.warn("Notification {} failed for user {}: {}", eventCode, recipientUserId, ex.getMessage());
        }
    }
}