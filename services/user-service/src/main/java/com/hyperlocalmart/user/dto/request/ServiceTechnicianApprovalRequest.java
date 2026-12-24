package com.hyperlocalmart.user.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class ServiceTechnicianApprovalRequest {

    @NotNull
    private String approvalStatus;

    /** Comment shown on the application (required on reject). */
    private String comment;

    private String rejectionReason;
}