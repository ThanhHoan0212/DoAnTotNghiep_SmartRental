package com.phongtro.backend.dto.ai;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonAlias;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@JsonIgnoreProperties(ignoreUnknown = true)
public class MarketOverviewResponseDto {

    @JsonProperty("data_source")
    private String dataSource;

    @JsonProperty("overall_market_trend")
    private String overallMarketTrend;

    private List<DistrictOverviewDto> districts;

    @JsonProperty("generated_at")
    @JsonAlias("updated_at")
    private String generatedAt;
}
