package com.hyperlocalmart.notification.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.google.auth.oauth2.GoogleCredentials;
import com.hyperlocalmart.notification.client.DeviceTokenView;
import com.hyperlocalmart.notification.client.UserServiceClient;
import com.hyperlocalmart.notification.config.FcmProperties;
import com.hyperlocalmart.notification.dto.request.SendNotificationRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class PushDeliveryService {

    private static final String FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

    private final FcmProperties fcmProperties;
    private final UserServiceClient userServiceClient;
    private final RestClient.Builder restClientBuilder;
    private final ObjectMapper objectMapper;

    public String deliver(SendNotificationRequest request, String body) {
        if (request.getRecipientUserId() == null) {
            return devStubRef();
        }
        if (!fcmProperties.isEnabled()) {
            if (isDriverHireEvent(request.getEventCode())) {
                String ref = devStubRef();
                log.info(
                        "driver_hire_push stub (FCM_ENABLED=false) event={} userId={} orderId={} providerRef={}",
                        request.getEventCode(),
                        request.getRecipientUserId(),
                        request.getOrderId(),
                        ref);
                return ref;
            }
            return devStubRef();
        }
        String projectId = fcmProperties.getProjectId();
        String credentialsPath = fcmProperties.getCredentialsPath();
        if (projectId == null || projectId.isBlank() || credentialsPath == null || credentialsPath.isBlank()) {
            log.warn("FCM enabled but projectId/credentialsPath missing; using push stub");
            return devStubRef();
        }

        String appType = PushAppTypeResolver.resolve(request.getEventCode());
        List<DeviceTokenView> tokens = userServiceClient.listDeviceTokens(request.getRecipientUserId(), appType);
        if (tokens.isEmpty()) {
            if (isDriverHireEvent(request.getEventCode())) {
                log.warn(
                        "driver_hire_push skipped: no DELIVERY device tokens userId={} event={} orderId={}",
                        request.getRecipientUserId(),
                        request.getEventCode(),
                        request.getOrderId());
            }
            return "fcm-no-devices";
        }
        if (isDriverHireEvent(request.getEventCode())) {
            log.info(
                    "driver_hire_push sending event={} appType={} userId={} orderId={} deviceCount={}",
                    request.getEventCode(),
                    appType,
                    request.getRecipientUserId(),
                    request.getOrderId(),
                    tokens.size());
        }

        String accessToken;
        try {
            accessToken = loadAccessToken(credentialsPath);
        } catch (IOException ex) {
            log.warn("FCM credentials failed: {}", ex.getMessage());
            return devStubRef();
        }

        String title = "KoyaKart";
        String lastRef = "fcm-no-send";
        for (DeviceTokenView tokenView : tokens) {
            if (tokenView.getFcmToken() == null || tokenView.getFcmToken().isBlank()) {
                continue;
            }
            try {
                lastRef = sendOne(projectId, accessToken, tokenView.getFcmToken(), title, body, request);
                if (isDriverHireEvent(request.getEventCode())) {
                    log.info(
                            "driver_hire_push sent event={} userId={} orderId={} providerRef={}",
                            request.getEventCode(),
                            request.getRecipientUserId(),
                            request.getOrderId(),
                            lastRef);
                }
            } catch (Exception ex) {
                if (isDriverHireEvent(request.getEventCode())) {
                    log.warn(
                            "driver_hire_push failed event={} userId={} orderId={} err={}",
                            request.getEventCode(),
                            request.getRecipientUserId(),
                            request.getOrderId(),
                            ex.getMessage());
                } else {
                    log.warn("FCM send failed for user {}: {}", request.getRecipientUserId(), ex.getMessage());
                }
            }
        }
        return lastRef;
    }

    private static boolean isDriverHireEvent(String eventCode) {
        return eventCode != null && eventCode.startsWith("DRIVER_HIRE_");
    }

    private String sendOne(
            String projectId,
            String accessToken,
            String deviceToken,
            String title,
            String body,
            SendNotificationRequest request) throws IOException {
        Map<String, Object> notification = Map.of("title", title, "body", body);
        Map<String, String> data = new HashMap<>();
        data.put("eventCode", request.getEventCode());
        if (request.getOrderId() != null) {
            data.put("orderId", request.getOrderId().toString());
        }
        if (request.getParams() != null) {
            copyDataParam(data, request.getParams(), "orderNumber");
            copyDataParam(data, request.getParams(), "vendorSubOrderId");
            copyDataParam(data, request.getParams(), "subOrderNumber");
        }
        Map<String, Object> message = new HashMap<>();
        message.put("token", deviceToken);
        message.put("notification", notification);
        message.put("data", data);

        Map<String, Object> payload = Map.of("message", message);
        String json = objectMapper.writeValueAsString(payload);

        RestClient client = restClientBuilder.build();
        String responseBody = client.post()
                .uri("https://fcm.googleapis.com/v1/projects/{projectId}/messages:send", projectId)
                .header("Authorization", "Bearer " + accessToken)
                .header("Content-Type", "application/json")
                .body(json)
                .retrieve()
                .body(String.class);

        if (responseBody != null && responseBody.contains("\"name\"")) {
            int idx = responseBody.indexOf("\"name\"");
            return responseBody.substring(idx, Math.min(responseBody.length(), idx + 80)).replaceAll("\\s+", " ");
        }
        return "fcm-sent";
    }

    private static String loadAccessToken(String credentialsPath) throws IOException {
        try (InputStream in = new FileInputStream(credentialsPath)) {
            GoogleCredentials credentials = GoogleCredentials.fromStream(in).createScoped(FCM_SCOPE);
            credentials.refreshIfExpired();
            return credentials.getAccessToken().getTokenValue();
        }
    }

    private static void copyDataParam(Map<String, String> data, Map<String, String> params, String key) {
        String value = params.get(key);
        if (value != null && !value.isBlank()) {
            data.put(key, value);
        }
    }

    private static String devStubRef() {
        return "dev-stub-" + UUID.randomUUID();
    }
}
