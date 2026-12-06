package com.hyperlocalmart.delivery.dto.response;

import com.hyperlocalmart.delivery.entity.AgentStatus;
import com.hyperlocalmart.delivery.entity.AgentType;
import lombok.Builder;
import lombok.Value;

import java.util.UUID;

@Value
@Builder
public class AgentResponse {

    UUID agentId;
    UUID userId;
    UUID hubId;
    String hubName;
    UUID townId;
    String name;
    String phone;
    AgentStatus status;
    AgentType agentType;
    UUID vendorId;
    UUID shopId;
    String shopName;
    String govtIdType;
    String govtIdNumber;
    String reference1Name;
    String reference1Phone;
    String reference2Name;
    String reference2Phone;
    String labTitle;
    Boolean collectionCapable;
    boolean loginWithoutPhoneVerification;
}
