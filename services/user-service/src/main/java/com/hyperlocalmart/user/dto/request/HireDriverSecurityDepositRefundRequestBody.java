package com.hyperlocalmart.user.dto.request;

import lombok.Data;

@Data
public class HireDriverSecurityDepositRefundRequestBody {
    /** Optional note when deregistering / leaving driver duty. */
    private String note;
}