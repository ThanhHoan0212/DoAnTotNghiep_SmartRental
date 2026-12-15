package com.phongtro.backend.service.parser;

import com.phongtro.backend.dto.response.ParsedQueryResponse;
import com.phongtro.backend.entity.Amenity;
import com.phongtro.backend.exception.AppException;
import com.phongtro.backend.exception.ErrorCode;
import com.phongtro.backend.repository.AmenityRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Component
@RequiredArgsConstructor
public class RuleBasedQueryParser {

    private final AmenityRepository amenityRepository;

    private static final List<String> HCM_DISTRICTS = List.of(
            "Bình Thạnh", "Gò Vấp", "Phú Nhuận", "Tân Bình", "Tân Phú", "Bình Tân",
            "Thủ Đức", "Nhà Bè", "Hóc Môn", "Bình Chánh", "Củ Chi", "Cần Giờ"
    );

    private static final Pattern NUMBERED_DISTRICT = Pattern.compile("\\b(?:q\\.?|quan)\\s*0?([1-9]|1[0-2])\\b");

    private static final Map<String, String> AMENITY_KEYWORDS = Map.ofEntries(
            Map.entry("dieu hoa", "Điều hòa nhiệt độ"),
            Map.entry("may lanh", "Điều hòa nhiệt độ"),
            Map.entry("nong lanh", "Bình nóng lạnh"),
            Map.entry("binh nong", "Bình nóng lạnh"),
            Map.entry("may giat", "Máy giặt chung"),
            Map.entry("tu lanh", "Tủ lạnh"),
            Map.entry("ban cong", "Ban công thoáng mát"),
            Map.entry("cua so", "Cửa sổ"),
            Map.entry("noi that", "Nội thất"),
            Map.entry("bep", "Khu vực bếp riêng"),
            Map.entry("khep kin", "Vệ sinh khép kín"),
            Map.entry("wifi", "Wifi tốc độ cao"),
            Map.entry("de xe", "Chỗ để xe miễn phí"),
            Map.entry("cho de xe", "Chỗ để xe miễn phí"),
            Map.entry("gui xe", "Chỗ để xe miễn phí"),
            Map.entry("tu do", "Giờ giấc tự do"),
            Map.entry("gio giac tu do", "Giờ giấc tự do"),
            Map.entry("khu vuc bep", "Khu vực bếp riêng"),
            Map.entry("ve sinh khep kin", "Vệ sinh khép kín"),
            Map.entry("thang may", "Thang máy"),
            Map.entry("thu cung", "Cho nuôi thú cưng"),
            Map.entry("bao ve", "Bảo vệ 24/7"),
            Map.entry("khong chung chu", "Giờ giấc tự do")
    );

    private Map<String, String> catalogKeywords() {
        Map<String, String> words = new HashMap<>(AMENITY_KEYWORDS);
        for (Amenity item : amenityRepository.findAll()) {
            words.putIfAbsent(removeAccents(item.getName().toLowerCase(Locale.ROOT)), item.getName());
            for (String alias : item.getAliases()) {
                words.putIfAbsent(removeAccents(alias.toLowerCase(Locale.ROOT)), item.getName());
            }
        }
        return words;
    }

    // Merge custom catalog terms into the same ordered clauses as built-in synonyms.
    public void includeCatalogTerms(String query, ParsedQueryResponse parsed) {
        String text = removeAccents(query.toLowerCase(Locale.ROOT));
        Map<String, String> words = catalogKeywords();
        if (words.keySet().stream().noneMatch(key -> !AMENITY_KEYWORDS.containsKey(key) && text.contains(key))) return;
        AmenityFilters filters = extractAmenities(text, words);
        parsed.setDetectedAmenities(filters.required());
        parsed.setExcludedAmenities(filters.excluded());
        parsed.setAmenityGroups(filters.groups());
    }

    private static final Pattern NEGATED_AMENITY = Pattern.compile("\\b(?:khong|ko|k|khg|hong)(?: co)? $");

    // Labels returned by the NLP service that differ from the phrases used in queries.
    private static final Map<String, String> NLP_LABELS = Map.of(
            "cho de xe", "de xe", "wifi mien phi", "wifi",
            "khu vuc bep", "bep", "ve sinh khep kin", "khep kin",
            "gio giac tu do", "tu do", "binh nong lanh", "nong lanh");

    public ParsedQueryResponse parse(String rawQuery) {
        if (rawQuery == null || rawQuery.trim().isBlank()) {
            return ParsedQueryResponse.builder()
                    .source("RULE_BASED_FALLBACK")
                    .originalQuery("")
                    .build();
        }

        String query = rawQuery.trim();
        String normalized = removeAccents(query.toLowerCase(Locale.ROOT));

        List<String> districts = Arrays.stream(normalized.split("\\b(?:hoac|hay)\\b"))
                .map(this::extractDistrict).filter(Objects::nonNull).distinct().toList();
        String detectedDistrict = districts.isEmpty() ? null : districts.get(0);
        String amounts = NUMBERED_DISTRICT.matcher(normalized).replaceAll(" ")
                .replace('–', '-').replace('—', '-');
        Double[] prices = extractPrices(amounts);
        Double minPrice = prices[0];
        Double maxPrice = prices[1];

        Double[] areas = extractAreas(amounts);
        Double minArea = areas[0];
        Double maxArea = areas[1];

        AmenityFilters amenities = extractAmenities(normalized, catalogKeywords());

        // Trích xuất từ khóa phụ (ví dụ: gác lửng, mini, studio, chung cư mini...)
        String keyword = extractKeywords(normalized);

        log.info("RuleBasedQueryParser parsed query: district=[{}], price=[{} - {}], amenities={}",
                detectedDistrict, minPrice, maxPrice, amenities);

        return ParsedQueryResponse.builder()
                .originalQuery(rawQuery)
                .keyword(keyword)
                .district(detectedDistrict)
                .districts(districts)
                .amenityGroups(amenities.groups())
                .amenityIdGroups(amenities.groups().stream().map(this::resolveAlternativeIds).toList())
                .minPrice(minPrice)
                .maxPrice(maxPrice)
                .minArea(minArea)
                .maxArea(maxArea)
                .detectedAmenities(amenities.required())
                .amenityIds(resolveAmenityIds(amenities.required()))
                .excludedAmenities(amenities.excluded())
                .excludedAmenityIds(resolveAmenityIds(amenities.excluded()))
                .source("RULE_BASED_FALLBACK")
                .build();
    }

    private String extractDistrict(String normalized) {
        Matcher numbered = NUMBERED_DISTRICT.matcher(normalized);
        if (numbered.find()) return "Quận " + numbered.group(1);
        for (String district : HCM_DISTRICTS) {
            String name = removeAccents(district.toLowerCase(Locale.ROOT));
            if (Pattern.compile("\\b" + Pattern.quote(name) + "\\b").matcher(normalized).find()) {
                return district;
            }
        }
        return null;
    }

    private static final String NUMBER = "(\\d+(?:[.,]\\d+)?)";
    private static final String AREA_UNIT = "(?:m2|met\\s+vuong)\\b";
    private static final Pattern AREA_RANGE = Pattern.compile("(?<![\\w.,])" + NUMBER + "\\s*(?:" + AREA_UNIT
            + ")?\\s*(?:den|toi|-)\\s*" + NUMBER + "\\s*" + AREA_UNIT);
    private static final Pattern MONEY = Pattern.compile(
            "(?<![\\w.,])(?:(\\d{1,3}(?:[.,]\\d{3}){2}|\\d{6,9}|\\d{3,5})\\s*"
                    + "(?:(k|nghin|ngan)\\b|(?:vnd|dong|d)\\b|(?=/\\s*thang\\b))"
                    + "|(\\d{1,2}(?:[.,]\\d{3}){2})\\b(?![.,]\\d))");

    private Double[] extractPrices(String text) {
        Double min = null;
        Double max = null;
        // Remove area expressions before applying the permissive shorthand price rules.
        text = AREA_RANGE.matcher(text).replaceAll(" ").replaceAll(NUMBER + "\\s*" + AREA_UNIT, " ")
                .replaceAll("(\\d+)\\s*(?:trieu|tr|cu)\\s*ruoi\\b", "$1.5 trieu")
                .replaceAll("(\\d+)\\s*(?:trieu|tr)\\s*(\\d{3})\\s*(?:k|nghin|ngan)?\\b", "$1.$2 trieu")
                .replaceAll("(\\d+)\\s*tr(\\d{1,2})\\b", "$1.$2 trieu")
                .replaceAll("(\\d+)\\s*(?:trieu|tr)\\s+(\\d)\\b(?!\\s*(?:nguoi|ban|xe|phong|pn|lau|tang|thang|nam|nu)\\b)", "$1.$2 trieu");
        text = MONEY.matcher(text).replaceAll(m -> {
            String digits = (m.group(1) != null ? m.group(1) : m.group(3)).replaceAll("[.,]", "");
            int scale = m.group(2) != null ? 3 : 6;
            return new java.math.BigDecimal(digits).movePointLeft(scale).toPlainString() + " trieu";
        });

        text = text.replaceAll("(\\d+(?:[.,]\\d+)?)\\s*(trieu|tr|cu)\\s+tro\\s+len\\b", "tu $1 $2")
                .replaceAll("(\\d+(?:[.,]\\d+)?)\\s*(trieu|tr|cu)\\s+tro\\s+xuong\\b", "toi da $1 $2");

        // Pattern: "tu X den Y trieu" / "tu X - Y tr"
        Pattern rangePattern = Pattern.compile("(?:tu\\s*)?(\\d+(?:[.,]\\d+)?)\\s*(?:trieu|tr|cu)?\\s*(?:den|-|toi)\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:trieu|tr|cu|k|dong|d)?");
        Matcher rangeMatcher = rangePattern.matcher(text);
        if (rangeMatcher.find()) {
            try {
                min = parsePriceValue(rangeMatcher.group(1));
                max = parsePriceValue(rangeMatcher.group(2));
                return new Double[]{min, max};
            } catch (Exception ignored) {}
        }

        // Pattern: "duoi X trieu" / "toi da X tr" / "< X trieu"
        Pattern underPattern = Pattern.compile("(?:duoi|nho hon|toi da|khong qua|<)\\s*(\\d+(?:[.,]\\d+)?)(?![\\d.,]|\\s*(?:m2|met vuong))\\s*(?:trieu|tr|dong|d)?");
        Matcher underMatcher = underPattern.matcher(text);
        if (underMatcher.find()) {
            try {
                max = parsePriceValue(underMatcher.group(1));
            } catch (Exception ignored) {}
        }

        // Pattern: "tren X trieu" / "tu X tr tro len" / "> X trieu"
        Pattern abovePattern = Pattern.compile("(?:tren|lon hon|tu|it nhat|toi thieu|>)\\s*(\\d+(?:[.,]\\d+)?)(?![\\d.,]|\\s*(?:m2|met vuong))\\s*(?:trieu|tr|dong|d)?");
        Matcher aboveMatcher = abovePattern.matcher(text);
        if (aboveMatcher.find()) {
            try {
                min = parsePriceValue(aboveMatcher.group(1));
            } catch (Exception ignored) {}
        }

        // Pattern: "tam X trieu" / "khoang X tr"
        Pattern approxPattern = Pattern.compile("(?:tam|khoang)\\s*(\\d+(?:[.,]\\d+)?)\\s*(?:trieu|tr)\\b");
        Matcher approxMatcher = approxPattern.matcher(text);
        if (approxMatcher.find() && min == null && max == null) {
            try {
                double target = parsePriceValue(approxMatcher.group(1));
                min = Math.max(0, target - 500000);
                max = target + 500000;
            } catch (Exception ignored) {}
        }

        // Như bộ NLP, dùng giá đơn lẻ làm ngân sách tối đa.
        if (min == null && max == null) {
            Matcher single = Pattern.compile("(\\d+(?:[.,]\\d+)?)\\s*(?:trieu|tr|cu)\\b").matcher(text);
            if (single.find()) {
                max = parsePriceValue(single.group(1));
            }
        }
        return new Double[]{min, max};
    }

    private Double[] extractAreas(String text) {
        Double min = null;
        Double max = null;

        Matcher range = AREA_RANGE.matcher(text);
        if (range.find()) {
            return new Double[]{Double.valueOf(range.group(1).replace(',', '.')),
                    Double.valueOf(range.group(2).replace(',', '.'))};
        }
        text = text.replaceAll(NUMBER + "\\s*" + AREA_UNIT + "\\s+tro\\s+xuong\\b", "toi da $1 m2")
                .replaceAll(NUMBER + "\\s*" + AREA_UNIT + "\\s+tro\\s+len\\b", "tu $1 m2");
        Pattern areaUnder = Pattern.compile("(?:duoi|nho hon|toi da|khong qua|<=?)\\s*" + NUMBER + "\\s*" + AREA_UNIT);
        Matcher underM = areaUnder.matcher(text);
        if (underM.find()) {
            try {
                max = Double.parseDouble(underM.group(1).replace(',', '.'));
            } catch (Exception ignored) {}
        }

        Pattern areaAbove = Pattern.compile("(?:tren|>=?|tu|it nhat|toi thieu|rong hon)\\s*" + NUMBER + "\\s*" + AREA_UNIT);
        Matcher aboveM = areaAbove.matcher(text);
        if (aboveM.find()) {
            try {
                min = Double.parseDouble(aboveM.group(1).replace(',', '.'));
            } catch (Exception ignored) {}
        }

        if (min == null && max == null) {
            Matcher single = Pattern.compile("(?<![\\w.,])" + NUMBER + "\\s*" + AREA_UNIT).matcher(text);
            if (single.find()) min = Double.valueOf(single.group(1).replace(',', '.'));
        }
        return new Double[]{min, max};
    }

    private double parsePriceValue(String str) {
        double val = Double.parseDouble(str.replace(',', '.'));
        if (val < 100) {
            // Đơn vị triệu (vd: 3.5 -> 3,500,000)
            return val * 1000000.0;
        } else if (val < 10000) {
            // Đơn vị nghìn (vd: 3500 -> 3,500,000)
            return val * 1000.0;
        }
        return val;
    }

    private record AmenityFilters(List<String> required, List<String> excluded, List<List<String>> groups) {}
    private static final Pattern OPTIONAL_AMENITY = Pattern.compile(
            "\\b(?:(?:khong|ko|k|khg|hong) can(?: co)?|bo(?: yeu cau| dieu kien)?|khong bat buoc) $");

    private AmenityFilters extractAmenities(String text, Map<String, String> words) {
        text = text.replaceAll("\\s+", " ");
        List<List<String>> clauses = new ArrayList<>();
        Set<String> excluded = new LinkedHashSet<>();
        Matcher match = Pattern.compile(words.keySet().stream()
                .sorted(Comparator.comparingInt(String::length).reversed())
                .map(Pattern::quote).collect(Collectors.joining("|", "\\b(?:", ")\\b"))).matcher(text);
        int previousEnd = 0;
        boolean negative = false, optional = false;
        while (match.find()) {
            String prefix = text.substring(previousEnd, match.start());
            String connector = prefix.strip();
            if (!Set.of("va", "hoac", "hay").contains(connector)) {
                negative = NEGATED_AMENITY.matcher(prefix).find();
                optional = OPTIONAL_AMENITY.matcher(prefix).find();
            }
            previousEnd = match.end();
            if (optional) continue;
            String label = words.get(match.group());
            if (negative) {
                excluded.add(label);
            } else if (!clauses.isEmpty() && Set.of("hoac", "hay", "hoac co", "hay co").contains(connector)) {
                var group = clauses.get(clauses.size() - 1);
                if (!group.contains(label)) group.add(label);
            } else {
                clauses.add(new ArrayList<>(List.of(label)));
            }
        }
        return new AmenityFilters(clauses.stream().filter(g -> g.size() == 1).map(g -> g.get(0)).distinct().toList(),
                List.copyOf(excluded), clauses.stream().filter(g -> g.size() > 1).toList());
    }

    public List<Long> resolveAmenityIds(List<String> amenityNames) {
        return resolveAmenityIds(amenityNames, false);
    }

    public List<Long> resolveAlternativeIds(List<String> amenityNames) {
        return resolveAmenityIds(amenityNames, true);
    }

    private List<Long> resolveAmenityIds(List<String> amenityNames, boolean alternatives) {
        if (amenityNames == null || amenityNames.isEmpty()) {
            return Collections.emptyList();
        }
        Map<String, Long> catalog = new HashMap<>();
        for (Amenity amenity : amenityRepository.findAll()) {
            catalog.put(amenity.getName().strip().toLowerCase(Locale.ROOT), amenity.getId());
            for (String alias : amenity.getAliases()) catalog.put(alias.toLowerCase(Locale.ROOT), amenity.getId());
        }
        Set<Long> ids = new LinkedHashSet<>();
        for (String name : amenityNames) {
            String label = name.strip().toLowerCase(Locale.ROOT);
            String key = removeAccents(label);
            String canonical = AMENITY_KEYWORDS.getOrDefault(NLP_LABELS.getOrDefault(key, key), label);
            Long id = catalog.getOrDefault(label, catalog.get(canonical.toLowerCase(Locale.ROOT)));
            // An unavailable option cannot satisfy an OR clause. At least one valid option is required.
            if (id == null && alternatives) continue;
            if (id == null) {
                throw new AppException(ErrorCode.VALIDATION_FAILED,
                        "Danh mục chưa hỗ trợ tiện ích “" + name + "”. Vui lòng bỏ điều kiện này để tìm tiếp.");
            }
            ids.add(id);
        }
        if (ids.isEmpty()) {
            throw new AppException(ErrorCode.VALIDATION_FAILED,
                    "Chưa có tiện ích nào trong nhóm “" + String.join(" hoặc ", amenityNames) + "” ở danh mục.");
        }
        return List.copyOf(ids);
    }

    private String extractKeywords(String text) {
        List<String> specialKeywords = List.of("gac lung", "studio", "chung cu mini", "can ho mini", "nguyen can", "o ghep");
        for (String kw : specialKeywords) {
            if (text.contains(kw)) {
                return kw;
            }
        }
        return null;
    }

    private String removeAccents(String s) {
        if (s == null) return "";
        String temp = Normalizer.normalize(s, Normalizer.Form.NFKD);
        Pattern pattern = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
        return pattern.matcher(temp).replaceAll("")
                .replace("đ", "d")
                .replace("Đ", "D");
    }
}
