const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
const fraction = (value: unknown) => {
  const n = number(value);
  return n !== null && n >= 0 && n <= 1 ? n : null;
};
const text = (value: unknown) => typeof value === 'string' ? value : '';
const strings = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

export function getFraudEvidence(details?: Record<string, unknown>) {
  if (details?.analysis_version !== 2 && details?.analysis_version !== 3) return null;
  const price = record(details.price_analysis), duplicate = record(details.duplicate_analysis);
  const keywords = record(details.keyword_analysis), quality = record(details.listing_quality);
  const scoring = record(details.score_breakdown), weights = record(scoring.weights);
  const range = Array.isArray(price.reference_price_range) ? price.reference_price_range.map(number) : [];
  return {
    outdated: details.analysis_version !== 3,
    price: { current: number(price.current_price), area: number(price.area), perM2: number(price.price_per_m2),
      district: text(price.district), available: price.reference_available === true,
      source: text(price.reference_source), samples: number(price.reference_sample_count), asOf: text(price.reference_as_of),
      medianPerM2: number(price.district_median_m2), reference: number(price.district_expected_avg_price),
      range: range.length === 2 && range.every(v => v !== null && v >= 0) ? range as number[] : null,
      difference: number(price.difference_amount), percent: number(price.difference_percent), score: fraction(price.price_anomaly_score) },
    duplicate: { checked: duplicate.checked === true, similarity: fraction(duplicate.max_similarity),
      count: number(duplicate.corpus_count), source: text(duplicate.reference_source), score: fraction(duplicate.duplicate_score),
      title: text(duplicate.matched_title), id: text(duplicate.matched_listing_id) || number(duplicate.matched_listing_id)?.toString() || '' },
    keywords: { checked: keywords.checked === true, matches: strings(keywords.matched_rules), score: fraction(keywords.score), ruleCount: number(keywords.rule_count) },
    quality: { descriptionLength: number(quality.description_length), imageCount: number(quality.image_count),
      addressProvided: typeof quality.address_provided === 'boolean' ? quality.address_provided : null },
    weights: { price: fraction(weights.price), duplicate: fraction(weights.duplicate), keyword: fraction(weights.keyword) },
    weightedScore: fraction(scoring.weighted_score), floorApplied: scoring.severity_floor_applied === true,
    adjustment: number(scoring.adjustment_points),
    floor: fraction(scoring.severity_floor), actions: strings(details.recommended_actions), limitations: strings(details.limitations),
  };
}

export function getFraudPresentation(assessment: { fraud_score: number; details?: Record<string, unknown> }) {
  const report = getFraudEvidence(assessment.details);
  const score = fraction(assessment.fraud_score);
  const points = score === null ? null : Math.round(score * 100);
  const checks = [
    { key: 'price', label: 'Giá thuê', evidence: 'giá khu vực',
      score: report?.price.available ? report.price.score : null, weight: report?.weights.price ?? null },
    { key: 'duplicate', label: 'Nội dung trùng lặp', evidence: 'nội dung tương đồng',
      score: report?.duplicate.checked && report.duplicate.similarity !== null ? report.duplicate.score : null, weight: report?.weights.duplicate ?? null },
    { key: 'keyword', label: 'Yêu cầu đặt cọc', evidence: 'yêu cầu đặt cọc',
      score: report?.keywords.checked ? report.keywords.score : null, weight: report?.weights.keyword ?? null },
  ] as const;
  const missing = checks.filter(item => item.score === null).map(item => item.evidence);
  const flagged = checks.filter(item => item.score !== null && item.score > 0)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const titles = {
    high: 'Cần ưu tiên xác minh',
    medium: 'Có dấu hiệu cần kiểm tra',
    incomplete: 'Chưa đủ dữ liệu để kết luận',
    low: flagged.length ? 'Mức cảnh báo thấp' : 'Chưa thấy dấu hiệu nổi bật',
  };
  const level: keyof typeof titles = points === null ? 'incomplete' : points >= 65 ? 'high' : points >= 35 ? 'medium' : missing.length ? 'incomplete' : 'low';
  const visiblePoints = level === 'incomplete' ? null : points;
  return { report, checks, flagged, points: visiblePoints, level, title: titles[level], missing, checked: checks.length - missing.length, outdated: !report || report.outdated } as const;
}

export type FraudPresentation = ReturnType<typeof getFraudPresentation>;
