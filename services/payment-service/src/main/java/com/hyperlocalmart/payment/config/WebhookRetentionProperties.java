package com.hyperlocalmart.payment.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Getter
@Setter
@Configuration
@ConfigurationProperties(prefix = "hyperlocalmart.payment.webhook-retention")
public class WebhookRetentionProperties {

    /** Processed webhook JSON older than this is deleted. Zero or less turns cleanup off. */
    private int retentionDays = 21;

    private int batchSize = 5000;

    /** Caps one run so a large backlog does not hold a lock for hours. */
    private int maxBatchesPerRun = 40;
}
