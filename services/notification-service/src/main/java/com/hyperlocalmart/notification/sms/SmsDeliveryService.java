package com.hyperlocalmart.notification.sms;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.hyperlocalmart.notification.config.SmsProperties;
import com.hyperlocalmart.notification.dto.request.SendNotificationRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.util.List;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class SmsDeliveryService {

    private static final String SEND_URL = "https://www.smsgatewayhub.com/api/mt/SendSMS";

    private final SmsProperties smsProperties;
    private final RestClient.Builder restClientBuilder;

    public SmsDeliveryResult deliver(SendNotificationRequest request, String body) {
        String stubRef = "dev-stub-" + UUID.randomUUID();
        if (!smsProperties.isEnabled()) {
            log.debug("SMS disabled; stub for event={}", request.getEventCode());
            return SmsDeliveryResult.stub(stubRef);
        }

        SmsProperties.Smsgatewayhub hub = smsProperties.getSmsgatewayhub();
        if (!StringUtils.hasText(hub.getApiKey())
                || !StringUtils.hasText(hub.getSenderId())
                || !StringUtils.hasText(hub.getEntityId())) {
            log.warn(
                    "HLM_SMS_ENABLED but SMSGatewayHub credentials missing; stub for event={}",
                    request.getEventCode());
            return SmsDeliveryResult.stub(stubRef);
        }

        String dltTemplateId = hub.getDltTemplateIds().get(request.getEventCode());
        if (!StringUtils.hasText(dltTemplateId)) {
            log.debug("No DLT template id for event {}; SMS stub", request.getEventCode());
            return SmsDeliveryResult.stub(stubRef);
        }

        String number = SmsPhoneUtil.toIndiaGatewayNumber(request.getRecipientPhone());
        if (number.length() != 12 || !number.startsWith("91")) {
            return SmsDeliveryResult.failed("INVALID_RECIPIENT_PHONE");
        }

        try {
            UriComponentsBuilder builder = UriComponentsBuilder.fromUriString(SEND_URL)
                    .queryParam("APIKey", hub.getApiKey())
                    .queryParam("senderid", hub.getSenderId())
                    .queryParam("channel", hub.getChannel())
                    .queryParam("DCS", "0")
                    .queryParam("flashsms", "0")
                    .queryParam("number", number)
                    .queryParam("text", body)
                    .queryParam("EntityId", hub.getEntityId())
                    .queryParam("dlttemplateid", dltTemplateId);
            if (StringUtils.hasText(hub.getRoute())) {
                builder.queryParam("route", hub.getRoute());
            }
            URI uri = builder.build().encode().toUri();

            RestClient client = restClientBuilder.build();
            SmsGatewayHubResponse response = client.get().uri(uri).retrieve().body(SmsGatewayHubResponse.class);

            if (response == null) {
                return SmsDeliveryResult.failed("EMPTY_PROVIDER_RESPONSE");
            }
            if (!"000".equals(response.errorCode)) {
                String msg = response.errorMessage == null ? "SEND_FAILED" : response.errorMessage;
                log.warn(
                        "SMSGatewayHub error event={} phone={} code={} msg={}",
                        request.getEventCode(),
                        maskPhone(number),
                        response.errorCode,
                        msg);
                return SmsDeliveryResult.failed(truncate(msg, 100));
            }

            String providerRef = resolveProviderRef(response);
            log.info(
                    "SMS sent event={} phone={} jobId={}",
                    request.getEventCode(),
                    maskPhone(number),
                    providerRef);
            return SmsDeliveryResult.sent(providerRef);
        } catch (Exception ex) {
            log.warn("SMSGatewayHub request failed event={}: {}", request.getEventCode(), ex.getMessage());
            return SmsDeliveryResult.failed(truncate(ex.getMessage(), 100));
        }
    }

    private static String resolveProviderRef(SmsGatewayHubResponse response) {
        if (StringUtils.hasText(response.jobId)) {
            return "sgh-job-" + response.jobId;
        }
        if (response.messageData != null && !response.messageData.isEmpty()) {
            String messageId = response.messageData.getFirst().messageId;
            if (StringUtils.hasText(messageId)) {
                return "sgh-msg-" + messageId;
            }
        }
        return "sgh-ok";
    }

    private static String maskPhone(String number) {
        if (number == null || number.length() < 6) {
            return "***";
        }
        return number.substring(0, 4) + "****" + number.substring(number.length() - 2);
    }

    private static String truncate(String value, int max) {
        if (value == null) {
            return null;
        }
        return value.length() <= max ? value : value.substring(0, max);
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private static class SmsGatewayHubResponse {
        @JsonProperty("ErrorCode")
        String errorCode;

        @JsonProperty("ErrorMessage")
        String errorMessage;

        @JsonProperty("JobId")
        String jobId;

        @JsonProperty("MessageData")
        List<MessageDataRow> messageData;
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private static class MessageDataRow {
        @JsonProperty("Number")
        String number;

        @JsonProperty("MessageId")
        String messageId;
    }
}