package com.hyperlocalmart.notification.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.HashMap;
import java.util.Map;

@Data
@ConfigurationProperties(prefix = "hyperlocalmart.sms")
public class SmsProperties {

    /** When true, events with a configured DLT template id are sent via SMSGatewayHub. */
    private boolean enabled = false;

    private Smsgatewayhub smsgatewayhub = new Smsgatewayhub();

    @Data
    public static class Smsgatewayhub {

        private String apiKey = "";
        private String senderId = "";
        private String entityId = "";
        /** 2 = transactional/service; OTP = OTP route (panel-specific). */
        private String channel = "2";
        private String route = "";
        /** event_code → DLT content template id */
        private Map<String, String> dltTemplateIds = new HashMap<>();
    }
}