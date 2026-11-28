package com.hyperlocalmart.notification.sms;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class SmsPhoneUtilTest {

    @Test
    void toIndiaGatewayNumber_tenDigits() {
        assertThat(SmsPhoneUtil.toIndiaGatewayNumber("9876511111")).isEqualTo("919876511111");
    }

    @Test
    void toIndiaGatewayNumber_withCountryCode() {
        assertThat(SmsPhoneUtil.toIndiaGatewayNumber("+91 98765 11111")).isEqualTo("919876511111");
    }

    @Test
    void toIndiaGatewayNumber_leadingZero() {
        assertThat(SmsPhoneUtil.toIndiaGatewayNumber("09876511111")).isEqualTo("919876511111");
    }
}