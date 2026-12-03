const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null;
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
      difference: number(price.difference_amount), percent: number(price.difference_percent), score: number(price.price_anomaly_score) },
    duplicate: { checked: duplicate.checked === true, similarity: number(duplicate.max_similarity),
      count: number(duplicate.corpus_count), source: text(duplicate.reference_source), score: number(duplicate.duplicate_score),
      title: text(duplicate.matched_title), id: text(duplicate.matched_listing_id) || number(duplicate.matched_listing_id)?.toString() || '' },
    keywords: { matches: strings(keywords.matched_rules), score: number(keywords.score), ruleCount: number(keywords.rule_count) },
    quality: { descriptionLength: number(quality.description_length), imageCount: number(quality.image_count),
      addressProvided: quality.address_provided === true },
    weights: { price: number(weights.price), duplicate: number(weights.duplicate), keyword: number(weights.keyword) },
    weightedScore: number(scoring.weighted_score), floorApplied: scoring.severity_floor_applied === true,
    adjustment: number(scoring.adjustment_points),
    floor: number(scoring.severity_floor), actions: strings(details.recommended_actions), limitations: strings(details.limitations),
  };
}

export function getFraudPresentation(assessment: { fraud_score: number; details?: Record<string, unknown> }) {
  const report = getFraudEvidence(assessment.details);
  const points = Number.isFinite(assessment.fraud_score) ? Math.round(Math.max(0, Math.min(1, assessment.fraud_score)) * 100) : null;
  const missing = [!report?.price.available && 'giá khu vực', !report?.duplicate.checked && 'nội dung tương đồng', !report && 'quy tắc nội dung'].filter((v): v is string => !!v);
  const level = points === null ? 'incomplete' : points >= 65 ? 'high' : points >= 35 ? 'medium' : missing.length ? 'incomplete' : 'low';
  const titles = { high: 'Cần ưu tiên xác minh', medium: 'Có dấu hiệu cần kiểm tra', incomplete: 'Chưa đủ dữ liệu để đánh giá đầy đủ', low: 'Chưa thấy dấu hiệu nổi bật' };
  return { points, level, title: titles[level], missing, checked: 3 - missing.length, outdated: !report || report.outdated };
}
