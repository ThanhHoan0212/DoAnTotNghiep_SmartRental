package com.phongtro.backend.service;

import com.phongtro.backend.entity.Amenity;
import com.phongtro.backend.entity.Room;
import com.phongtro.backend.repository.RoomRepository;
import jakarta.validation.constraints.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.*;

@Service
@RequiredArgsConstructor
public class RentalPriceEstimateService {
    private static final int NEIGHBORS = 15;
    public enum Furnishing { UNKNOWN, NONE, BASIC, FULL }

    public record Request(@NotBlank @Size(max = 100) String city,
                          @NotBlank @Size(max = 100) String district,
                          @Size(max = 100) String ward,
                          @NotNull @DecimalMin("5") @DecimalMax("200") Double area,
                          @NotNull Furnishing furnishing,
                          @Size(max = 30) Set<@NotNull @Positive Long> amenityIds,
                          UUID excludedRoomId) {}

    public record Estimate(Long estimatedPrice, Long lowPrice, Long highPrice, int sampleCount,
                           int sameWardCount, int knownFurnishingCount, int amenityMatchCount,
                           List<Example> examples) {}

    public record Example(UUID id, String title, String ward, double area, double price,
                          long adjustedPrice, int matchedAmenities) {}

    private record ComparableRoom(Room room, double weight, double adjustedPrice, boolean sameWard,
                                  boolean knownFurnishing, int matchedAmenities) {
        Example example() {
            return new Example(room.getId(), room.getTitle(), room.getWard(), room.getArea(),
                    room.getPrice(), Math.round(adjustedPrice), matchedAmenities);
        }
    }

    private final RoomRepository rooms;

    @Transactional(readOnly = true)
    public Estimate estimate(Request request) {
        double area = request.area();
        String ward = normalize(request.ward()).replaceFirst("^phuong +", "");
        Set<Long> amenities = Objects.requireNonNullElse(request.amenityIds(), Set.of());
        var candidates = rooms.findRentalPriceComparables(request.city().strip(), request.district().strip(),
                        area / 2, area * 2).stream()
                .filter(room -> !room.getId().equals(request.excludedRoomId()))
                .filter(room -> valid(room.getArea()) && valid(room.getPrice()))
                .map(room -> compare(room, request, ward, amenities))
                .sorted(Comparator.comparingDouble(ComparableRoom::weight).reversed()
                        .thenComparing(item -> item.room().getId()))
                .toList();
        var comparisons = nearest(candidates);
        // Pick examples by similarity before ordering the same sample by price for quantiles.
        var examples = comparisons.stream().limit(3).map(ComparableRoom::example).toList();
        if (comparisons.isEmpty()) return new Estimate(null, null, null, 0, 0, 0, 0, examples);
        comparisons.sort(Comparator.comparingDouble(ComparableRoom::adjustedPrice));
        return new Estimate(rounded(quantile(comparisons, .5)),
                comparisons.size() < 3 ? null : rounded(quantile(comparisons, .2)),
                comparisons.size() < 3 ? null : rounded(quantile(comparisons, .8)),
                comparisons.size(), (int) comparisons.stream().filter(ComparableRoom::sameWard).count(),
                (int) comparisons.stream().filter(ComparableRoom::knownFurnishing).count(),
                (int) comparisons.stream().filter(item -> item.matchedAmenities() > 0).count(), examples);
    }

    private static boolean valid(Double value) {
        return value != null && Double.isFinite(value) && value > 0;
    }

    private static List<ComparableRoom> nearest(List<ComparableRoom> candidates) {
        if (candidates.size() <= NEIGHBORS) return new ArrayList<>(candidates);
        // Share the remaining weight among all ties at the cutoff. Choosing the
        // cheapest ties first would bias the estimate even for identical rooms.
        double cutoff = candidates.get(NEIGHBORS - 1).weight();
        int first = NEIGHBORS - 1, end = NEIGHBORS;
        while (first > 0 && candidates.get(first - 1).weight() == cutoff) first--;
        while (end < candidates.size() && candidates.get(end).weight() == cutoff) end++;
        var selected = new ArrayList<>(candidates.subList(0, first));
        double share = cutoff * (NEIGHBORS - first) / (end - first);
        for (var item : candidates.subList(first, end)) {
            selected.add(new ComparableRoom(item.room(), share, item.adjustedPrice(), item.sameWard(),
                    item.knownFurnishing(), item.matchedAmenities()));
        }
        return selected;
    }

    private static ComparableRoom compare(Room room, Request request, String ward, Set<Long> amenities) {
        boolean sameWard = !ward.isEmpty() && ward.equals(normalize(room.getWard()).replaceFirst("^phuong +", ""));
        Furnishing observed = inferFurnishing(room.getTitle(), room.getDescription());
        boolean knownFurnishing = observed != Furnishing.UNKNOWN;
        long matches = room.getAmenities().stream().map(Amenity::getId).filter(amenities::contains).count();
        double areaRatio = request.area() / room.getArea();
        double distance = 3 * Math.abs(Math.log(areaRatio));
        if (!ward.isEmpty() && !sameWard) distance += 1.25;
        if (request.furnishing() != Furnishing.UNKNOWN && request.furnishing() != observed) {
            distance += knownFurnishing ? 1 : .4;
        }
        if (!amenities.isEmpty()) distance += (1 - (double) matches / amenities.size()) * 1.5;
        return new ComparableRoom(room, 1 / (1 + distance), room.getPrice() * areaRatio,
                sameWard, knownFurnishing, (int) matches);
    }

    static Furnishing inferFurnishing(String title, String description) {
        String text = normalize(title + " " + Objects.toString(description, "")).replaceAll("[^a-z0-9]+", " ");
        if (text.matches(".*\\b(khong (co )?noi that|phong trong khong noi that)\\b.*")) return Furnishing.NONE;
        if (text.matches(".*\\b(full noi that|noi that day du|day du noi that)\\b.*")) return Furnishing.FULL;
        if (text.matches(".*\\b(noi that co ban|noi that mot phan|trang bi co ban)\\b.*")) return Furnishing.BASIC;
        return Furnishing.UNKNOWN;
    }

    private static double quantile(List<ComparableRoom> comparables, double fraction) {
        double remaining = comparables.stream().mapToDouble(ComparableRoom::weight).sum() * fraction;
        for (var comparable : comparables) {
            remaining -= comparable.weight();
            if (remaining <= 0) return comparable.adjustedPrice();
        }
        return comparables.get(comparables.size() - 1).adjustedPrice();
    }

    private static long rounded(double value) {
        return Math.max(50_000, Math.round(value / 50_000) * 50_000);
    }

    private static String normalize(String input) {
        return Normalizer.normalize(Objects.toString(input, "").strip().toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "").replace('đ', 'd').replaceAll("\\s+", " ");
    }
}
