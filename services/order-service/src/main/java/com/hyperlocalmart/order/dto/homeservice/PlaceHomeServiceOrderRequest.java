package com.hyperlocalmart.order.dto.homeservice;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

import java.time.Instant;
import java.util.UUID;

@Data
public class PlaceHomeServiceOrderRequest {

    @NotNull
    private UUID townId;

    @NotBlank
    private String subJobCode;

    @NotNull
    private UUID addressId;

    @NotNull
    private Instant slotStart;

    @NotNull
    private Instant slotEnd;

    /** ONLINE / UPI / COD */
    @NotBlank
    private String paymentMethod;

    private String paymentGateway;

    private String contactPhone;

    private String questionnaireJson;

    /** Selected issue / type / task option codes. */
    private java.util.List<String> optionCodes;

    /** Apply buyer KoyaKart wallet toward booking (online pay only). Default true when omitted. */
    private Boolean useWallet;

    /** Required true for online checkout — refund to wallet if no technician accepts. */
    private Boolean noTechnicianRefundToWalletAck;

    /** Short description when stock photos do not match the job. */
    @Size(max = 400)
    private String buyerWorkNote;
}
