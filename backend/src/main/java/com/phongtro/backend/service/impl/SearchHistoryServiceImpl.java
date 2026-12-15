package com.phongtro.backend.service.impl;

import com.phongtro.backend.dto.request.SaveSearchHistoryRequest;
import com.phongtro.backend.dto.response.SearchHistoryResponse;
import com.phongtro.backend.entity.SearchHistory;
import com.phongtro.backend.entity.User;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.SearchHistoryRepository;
import com.phongtro.backend.repository.UserRepository;
import com.phongtro.backend.service.SearchHistoryService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class SearchHistoryServiceImpl implements SearchHistoryService {

    private final SearchHistoryRepository searchHistoryRepository;
    private final UserRepository userRepository;
    private final JdbcTemplate jdbc;

    @Override
    @Transactional
    public void saveSearchHistory(SaveSearchHistoryRequest request, String userEmail) {
        if (request == null) return;
        String required = arrayLiteral(request.getAmenityIds());
        String excluded = arrayLiteral(request.getExcludedAmenityIds());
        if (isEmpty(request.getQueryText()) && isEmpty(request.getDistrict())
                && request.getMinPrice() == null && request.getMaxPrice() == null
                && request.getMinArea() == null && request.getMaxArea() == null
                && required.equals("{}") && excluded.equals("{}")) {
            return;
        }

        User user = getUserByEmail(userEmail);

        // The generated criteria key and unique index handle concurrent clicks and
        // separate browser tabs as well as retries. Reuse the ID and promote recency.
        jdbc.update("""
                INSERT INTO search_histories(id, user_id, query_text, district, min_price, max_price, min_area, max_area,
                    amenity_ids, excluded_amenity_ids, mode, sort_by, sort_direction, searched_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?::bigint[], ?::bigint[], ?, ?, ?, clock_timestamp())
                ON CONFLICT (user_id, search_key) DO UPDATE
                SET query_text = EXCLUDED.query_text, district = EXCLUDED.district,
                    searched_at = GREATEST(search_histories.searched_at, EXCLUDED.searched_at)
                """, UUID.randomUUID(), user.getId(), clean(request.getQueryText()), clean(request.getDistrict()),
                request.getMinPrice(), request.getMaxPrice(), request.getMinArea(), request.getMaxArea(),
                required, excluded,
                request.getMode() == null ? (isEmpty(request.getQueryText()) ? "MANUAL" : "AI") : request.getMode(),
                request.getSortBy() == null ? "createdAt" : request.getSortBy(),
                request.getSortDirection() == null ? "desc" : request.getSortDirection());
        log.info("Saved search history for user [{}]: query=[{}]", userEmail, request.getQueryText());
    }

    @Override
    @Transactional(readOnly = true)
    public List<SearchHistoryResponse> getRecentSearches(String userEmail) {
        User user = getUserByEmail(userEmail);
        List<SearchHistory> histories = searchHistoryRepository.findTop10ByUserOrderBySearchedAtDesc(user);

        if (histories == null || histories.isEmpty()) {
            return Collections.emptyList();
        }

        return histories.stream()
                .map(this::toResponse)
                .collect(Collectors.toList());
    }

    @Override
    @Transactional
    public void deleteSearchHistoryItem(UUID id, String userEmail) {
        User user = getUserByEmail(userEmail);
        SearchHistory history = searchHistoryRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.RESOURCE_NOT_FOUND));

        if (!history.getUser().getId().equals(user.getId())) {
            throw new AppException(ErrorCode.UNAUTHORIZED);
        }

        searchHistoryRepository.delete(history);
        log.info("User [{}] deleted search history item [{}]", userEmail, id);
    }

    @Override
    @Transactional
    public void clearAllSearchHistory(String userEmail) {
        User user = getUserByEmail(userEmail);
        searchHistoryRepository.deleteByUser(user);
        log.info("Cleared all search history for user [{}]", userEmail);
    }

    private SearchHistoryResponse toResponse(SearchHistory entity) {
        return SearchHistoryResponse.builder()
                .id(entity.getId())
                .queryText(entity.getQueryText())
                .district(entity.getDistrict())
                .minPrice(entity.getMinPrice())
                .maxPrice(entity.getMaxPrice())
                .minArea(entity.getMinArea()).maxArea(entity.getMaxArea())
                .amenityIds(entity.getAmenityIds()).excludedAmenityIds(entity.getExcludedAmenityIds())
                .mode(entity.getMode()).sortBy(entity.getSortBy()).sortDirection(entity.getSortDirection())
                .searchedAt(entity.getSearchedAt())
                .build();
    }

    private User getUserByEmail(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND));
    }

    private String arrayLiteral(List<Long> values) {
        if (values == null) return "{}";
        return values.stream().distinct().sorted().map(String::valueOf).collect(Collectors.joining(",", "{", "}"));
    }

    private boolean isEmpty(String str) {
        return str == null || str.trim().isBlank();
    }

    private String clean(String text) {
        return text == null || text.isBlank() ? null : text.strip().replaceAll("\\s+", " ");
    }
}
