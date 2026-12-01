package com.hyperlocalmart.notification.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;

@Data
@ConfigurationProperties(prefix = "hyperlocalmart.town-service")
public class TownServiceProperties {

    private String baseUrl = "http://localhost:8082";
}