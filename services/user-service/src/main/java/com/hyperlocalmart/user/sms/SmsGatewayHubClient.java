package com.hyperlocalmart.user.sms;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.hyperlocalmart.user.config.SmsGatewayHubProperties;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

@Slf4j
@Component
@RequiredArgsConstructor
public class SmsGatewayHubClient {

    private static final String SEND_PATH = "/api/mt/SendSMS";

    private final SmsGatewayHubProperties properties;
    private final RestClient.Builder restClientBuilder;
    private final ObjectMapper objectMapper;

    public SendSmsResult sendTransactional(String toNumber91, String text, boolean passwordResetTemplate) {
        if (!properties.isEnabled()) {
            log.info("SMS gateway disabled; message not sent to {} (text length={})", maskPhone(toNumber91), text.length());
            return SendSmsResult.gatewayDisabled();
        }
        if (!StringUtils.hasText(properties.getApiKey())) {
            throw new IllegalStateException("SMS_GATEWAY_HUB_API_KEY is not configured");
        }

        UriComponentsBuilder uri = UriComponentsBuilder.fromUriString(properties.getBaseUrl() + SEND_PATH)
                .queryParam("APIKey", properties.getApiKey())
                .queryParam("senderid", properties.getSenderId())
                .queryParam("channel", "2")
                .queryParam("DCS", "0")
                .queryParam("flashsms", "0")
                .queryParam("number", toNumber91)
                .queryParam("text", text);
        if (StringUtils.hasText(properties.getEntityId())) {
            uri.queryParam("EntityId", properties.getEntityId());
        }
        String templateId = passwordResetTemplate
                ? properties.getDltTemplateIdPasswordReset()
                : properties.getDltTemplateIdLogin();
        if (StringUtils.hasText(templateId)) {
            uri.queryParam("dlttemplateid", templateId);
        }
        if (StringUtils.hasText(properties.getRoute())) {
            uri.queryParam("route", properties.getRoute());
        }

        RestClient client = restClientBuilder.build();
        try {
            String body = client.get()
                    .uri(uri.encode().build().toUri())
                    .retrieve()
                    .body(String.class);
            return parseResponse(body);
        } catch (Exception ex) {
            log.error("SMS Gateway Hub send failed: {}", ex.getMessage());
            return SendSmsResult.failed(ex.getMessage());
        }
    }

    private SendSmsResult parseResponse(String body) {
        if (body == null || body.isBlank()) {
            return SendSmsResult.failed("empty response");
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            String errorCode = root.path("ErrorCode").asText("");
            String errorMessage = root.path("ErrorMessage").asText("");
            if (!"000".equals(errorCode)) {
                log.warn("SMS Gateway Hub error {} — {}", errorCode, errorMessage);
                return SendSmsResult.failed(errorCode + " " + errorMessage);
            }
            String jobId = root.path("JobId").asText("");
            String messageId = "";
            JsonNode messageData = root.path("MessageData");
            if (messageData.isArray() && !messageData.isEmpty()) {
                messageId = messageData.get(0).path("MessageId").asText("");
            }
            return SendSmsResult.ok(jobId, messageId);
        } catch (Exception ex) {
            log.warn("Could not parse SMS response: {}", body);
            return SendSmsResult.failed("parse error");
        }
    }

    private static String maskPhone(String number) {
        if (number == null || number.length() < 6) {
            return "****";
        }
        return number.substring(0, 4) + "******" + number.substring(number.length() - 2);
    }

    public record SendSmsResult(boolean success, boolean skipped, String jobId, String messageId, String error) {

        public static SendSmsResult ok(String jobId, String messageId) {
            return new SendSmsResult(true, false, jobId, messageId, null);
        }

        public static SendSmsResult gatewayDisabled() {
            return new SendSmsResult(true, true, "sms-disabled", null, null);
        }

        public static SendSmsResult failed(String error) {
            return new SendSmsResult(false, false, null, null, error);
        }
    }
}