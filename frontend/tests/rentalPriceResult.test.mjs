import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = readFileSync(new URL('../src/components/RentalPriceResult.tsx', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX,
} });
const resolved = outputText.replace(/from ["'](react\/jsx-runtime|lucide-react)["']/g,
  (_, name) => `from ${JSON.stringify(pathToFileURL(require.resolve(name)).href)}`);
const { default: Result } = await import(`data:text/javascript;base64,${Buffer.from(resolved).toString('base64')}`);

function render(result = {}, props = {}) {
  return renderToStaticMarkup(createElement(Result, {
    area: 26, district: 'Bình Thạnh', ward: 'Phường 24', listingPrice: 4500000, amenityCount: 6, furnishing: 'UNKNOWN',
    result: { estimatedPrice: 4250000, lowPrice: null, highPrice: null, sampleCount: 2,
      sameWardCount: 0, knownFurnishingCount: 1, amenityMatchCount: 2, ...result },
    ...props,
  })).replaceAll('\u00a0', ' ');
}

test('a small sample shows the price difference without a sample banner or price range', () => {
  const html = render();
  assert.match(html, /cao hơn 250\.000 ₫ \(5,88%\)/);
  assert.match(html, /163\.462 ₫\/m²/);
  assert.doesNotMatch(html, /rent-sample|Chỉ có 2 tin|Chưa có tin nào khớp|ít nhất 3 tin/);
  assert.doesNotMatch(html, /Khoảng tham khảo|href=/);
});

test('an equal or lower listing price is described in the correct direction', () => {
  assert.match(render({ estimatedPrice: 4500000 }), /Giá đăng bằng mức ước tính/);
  assert.match(render({ estimatedPrice: 5000000 }), /thấp hơn 500\.000 ₫ \(10%\)/);
});

test('custom criteria show the available range without comparing against the original room', () => {
  const html = render({ sampleCount: 4, lowPrice: 3750000, highPrice: 4800000 },
    { listingPrice: undefined, ward: '', amenityCount: 0 });
  assert.match(html, /theo tiêu chí đã chỉnh/);
  assert.match(html, /3\.750\.000 ₫ – 4\.800\.000 ₫/);
  assert.doesNotMatch(html, /Giá đăng|ít nhất 3 tin|tin khớp với|tin khớp ít nhất/);
});

test('empty results and invalid estimates do not produce numeric price claims', () => {
  for (const result of [{ estimatedPrice: null }, { sampleCount: 0 }, { estimatedPrice: NaN }]) {
    const html = render(result);
    assert.match(html, /Chưa đủ dữ liệu/);
    assert.doesNotMatch(html, /₫|NaN|Infinity|%/);
  }
});

test('comparable listings preserve actual and area-adjusted prices and open independently', () => {
  const html = render({ examples: [{ id: 'room-1', title: 'Phòng ban công', area: 24, price: 4100000,
    adjustedPrice: 4441667, matchedAmenities: 3, ward: 'Phường 25' }] });
  assert.match(html, /href="\/rooms\/room-1" target="_blank"/);
  assert.match(html, /4\.100\.000 ₫\/tháng/);
  assert.match(html, /Quy về 26 m² ≈ 4\.441\.667 ₫/);
  assert.match(html, /Khớp 3\/6 tiện ích/);
});
