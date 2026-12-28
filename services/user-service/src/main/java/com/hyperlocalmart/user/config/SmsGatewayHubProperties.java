package com.hyperlocalmart.user.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Getter
@Setter
@Configuration
@ConfigurationProperties(prefix = "hyperlocalmart.sms.gateway-hub")
public class SmsGatewayHubProperties {

    private boolean enabled = false;

    /** When false, password login returns tokens without a login OTP step (local dev). */
    private boolean requireLoginOtp = false;

    /** Buyer-style sign-in: phone → SMS OTP only (password kept for register + forgot password). */
    private boolean passwordlessLogin = false;

    private String baseUrl = "https://www.smsgatewayhub.com";
    private String apiKey = "";
    private String senderId = "KOYAKT";
    private String entityId = "";
    private String route = "";

    private String dltTemplateIdLogin = "";
    private String dltTemplateIdPasswordReset = "";
    private String dltTemplateIdHireDriverRegister = "";
    private String dltTemplateIdServiceTechnicianRegister = "";

    /**
     * Must match DLT-registered text. Use {@code {{otp}}} for the code substitution.
     */
    private String messageTemplateLogin = "Your KoyaKart login OTP is {{otp}}. Do not share it.";

    private String messageTemplatePasswordReset = "Your KoyaKart password reset OTP is {{otp}}. Do not share it.";

    private String messageTemplateHireDriverRegister =
            "Your OTP to register as a driver in Koyakart app is {{otp}}. Do not share with others - Team Koyakart";

    private String messageTemplateServiceTechnicianRegister =
            "Your OTP to register as a service technician in Koyakart app is {{otp}}. Do not share with others - Team Koyakart";
}