import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/utils/fraudEvidence.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { getFraudEvidence, getFraudPresentation } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('old assessments request a refresh instead of inventing missing details', () => {
  assert.equal(getFraudEvidence(), null);
  assert.equal(getFraudEvidence({ price_analysis: { price_per_m2: 200000 } }), null);
});

test('missing and malformed numbers stay unknown instead of becoming zero', () => {
  const result = getFraudEvidence({ analysis_version: 2, price_analysis: { current_price: '4000000', difference_percent: NaN }, duplicate_analysis: null });
  assert.equal(result.price.current, null);
  assert.equal(result.price.percent, null);
  assert.equal(result.duplicate.checked, false);
  assert.equal(result.duplicate.similarity, null);
});

test('comparison values, source and unavailable duplicate evidence are preserved', () => {
  const result = getFraudEvidence({ analysis_version: 2, price_analysis: {
    current_price: 4000000, area: 25, reference_available: true, reference_source: 'synthetic',
    reference_sample_count: 30, reference_price_range: [3750000, 6250000], difference_percent: -20,
  }, recommended_actions: ['Kiểm tra địa chỉ', null, 3] });
  assert.equal(result.price.percent, -20);
  assert.equal(result.price.samples, 30);
  assert.equal(result.price.source, 'synthetic');
  assert.deepEqual(result.price.range, [3750000, 6250000]);
  assert.deepEqual(result.actions, ['Kiểm tra địa chỉ']);
});

const assessment = (score, overrides = {}) => ({ fraud_score: score, details: { analysis_version: 3,
  price_analysis: { reference_available: true, price_anomaly_score: 0 },
  duplicate_analysis: { checked: true, max_similarity: .1, duplicate_score: 0 },
  keyword_analysis: { checked: true, matched_rules: [], score: 0 },
  ...overrides } });

test('zero means few detected signals, not verified safe or poor listing quality', () => {
  const result = getFraudPresentation(assessment(0));
  assert.equal(result.level, 'low');
  assert.equal(result.title, 'Chưa thấy dấu hiệu nổi bật');
  assert.equal(result.checked, 3);
});

test('a low overall score still identifies a price warning', () => {
  const result = getFraudPresentation(assessment(.11, {
    price_analysis: { reference_available: true, price_anomaly_score: .25 },
  }));
  assert.equal(result.title, 'Mức cảnh báo thấp');
  assert.equal(result.points, 11);
  assert.deepEqual(result.flagged.map(item => item.key), ['price']);
});

test('missing comparisons cannot display a reassuring low assessment', () => {
  const result = getFraudPresentation(assessment(0, { price_analysis: { reference_available: false } }));
  assert.equal(result.level, 'incomplete');
  assert.deepEqual(result.missing, ['giá khu vực']);
  assert.equal(result.checked, 2);
});

test('thresholds match displayed integer points and strong signals remain visible with missing data', () => {
  for (const [score, level] of [[.34, 'low'], [.35, 'medium'], [.64, 'medium'], [.65, 'high']]) {
    assert.equal(getFraudPresentation(assessment(score)).level, level);
  }
  assert.equal(getFraudPresentation(assessment(.72, { duplicate_analysis: { checked: false } })).level, 'high');
});

test('old and invalid results request refresh without inventing numeric evidence', () => {
  assert.equal(getFraudPresentation({ fraud_score: 0 }).outdated, true);
  assert.equal(getFraudPresentation(assessment(NaN)).points, null);
  assert.equal(getFraudEvidence({ analysis_version: 2 }).outdated, true);
});

test('missing evidence stays unknown even if a placeholder component score is zero', () => {
  const result = getFraudPresentation(assessment(0, {
    price_analysis: { reference_available: false, price_anomaly_score: 0 },
    duplicate_analysis: { checked: true, max_similarity: null, duplicate_score: 0 },
    keyword_analysis: { checked: false, score: 0 },
  }));
  assert.equal(result.checked, 0);
  assert.equal(result.points, null);
  assert.deepEqual(result.checks.map(item => item.score), [null, null, null]);
  assert.equal(result.report.quality.addressProvided, null);
  assert.equal(getFraudPresentation(assessment(0, { keyword_analysis: undefined })).level, 'incomplete');
});

test('a strong deposit warning retains its reason and floor even with no comparison listings', () => {
  const result = getFraudPresentation(assessment(.72, {
    price_analysis: { reference_available: true, price_anomaly_score: .25 },
    duplicate_analysis: { checked: false, corpus_count: 0 },
    keyword_analysis: { checked: true, matched_rules: ['yêu cầu cọc trước'], score: .85 },
    score_breakdown: { weights: { price: .45, duplicate: .35, keyword: .2 },
      weighted_score: .2825, severity_floor_applied: true, severity_floor: .72, adjustment_points: 43.75 },
  }));
  assert.equal(result.checked, 2);
  assert.equal(result.points, 72);
  assert.deepEqual(result.flagged.map(item => item.key), ['keyword', 'price']);
  assert.deepEqual(result.report.keywords.matches, ['yêu cầu cọc trước']);
  assert.equal(result.report.weightedScore, .2825);
  assert.equal(result.report.floorApplied, true);
  assert.equal(result.report.floor, .72);
  assert.equal(result.report.adjustment, 43.75);
});

test('out of range values do not produce a misleading score or mark a check as complete', () => {
  for (const value of [-.01, 1.1, Infinity, '0']) {
    const result = getFraudPresentation(assessment(value, {
      keyword_analysis: { checked: true, score: value },
    }));
    assert.equal(result.level, 'incomplete');
    assert.equal(result.points, null);
    assert.equal(result.checked, 2);
  }
});
