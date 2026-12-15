package com.phongtro.backend.dto.request;

import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import jakarta.validation.constraints.Size;
import jakarta.validation.constraints.PositiveOrZero;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Schema(description = "Yêu cầu lưu lịch sử tìm kiếm")
public class SaveSearchHistoryRequest {

    @Schema(description = "Câu truy vấn tìm kiếm hoặc từ khóa", example = "tìm phòng trọ ở Bình Thạnh dưới 4 triệu")
    @Size(max = 255)
    private String queryText;

    @Schema(description = "Quận / Huyện đã lọc", example = "Bình Thạnh")
    @Size(max = 100)
    private String district;

    @Schema(description = "Mức giá tối thiểu", example = "2000000")
    @PositiveOrZero
    private Double minPrice;

    @Schema(description = "Mức giá tối đa", example = "4000000")
    @PositiveOrZero
    private Double maxPrice;

    @PositiveOrZero
    private Double minArea;
    @PositiveOrZero
    private Double maxArea;
    @Size(max = 60)
    private java.util.List<@jakarta.validation.constraints.NotNull @PositiveOrZero Long> amenityIds;
    @Size(max = 60)
    private java.util.List<@jakarta.validation.constraints.NotNull @PositiveOrZero Long> excludedAmenityIds;
    @jakarta.validation.constraints.Pattern(regexp = "MANUAL|AI")
    private String mode;
    @jakarta.validation.constraints.Pattern(regexp = "createdAt|price|area|viewCount")
    private String sortBy;
    @jakarta.validation.constraints.Pattern(regexp = "asc|desc")
    private String sortDirection;
}
