package com.hyperlocalmart.payment.dto.response;

import lombok.Builder;
import lombok.Value;

import java.util.List;

@Value
@Builder
public class WalletLoadListResponse {
    List<WalletLoadSummaryResponse> items;
}