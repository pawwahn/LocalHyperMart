package com.hyperlocalmart.user.dto.request;

import lombok.Data;

@Data
public class HireDriverModerationRequest {
    private boolean approve;
    private String rejectionReason;
}