import logging
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.core.config import settings
from app.schemas.fraud import FraudCheckRequest, FraudCheckResponse, ListingReference, ListingSyncItem, RiskLevel

import unicodedata

logger = logging.getLogger("ai_service.fraud")
FRAUD_FLAG_THRESHOLD = 0.35
FRAUD_HIGH_THRESHOLD = 0.65

SUSPICIOUS_KEYWORD_RULES = [
    (["cọc trước", "zalo"], "yêu cầu cọc trước qua Zalo"),
    (["chuyển khoản", "cọc", "trước"], "yêu cầu chuyển khoản tiền cọc trước"),
    (["cọc trước"], "yêu cầu cọc trước khi xem phòng"),
    (["cọc online"], "chỉ nhận đặt cọc online không gặp mặt"),
    (["cọc mới cho xem phòng"], "bắt buộc cọc trước mới cho xem phòng thực tế"),
    (["kẻo mất phòng", "cọc"], "hối thúc tâm lý đặt cọc nhanh kẻo mất"),
    (["kẻo mất", "cọc"], "hối thúc tâm lý đặt cọc nhanh kẻo mất"),
    (["chủ nhà ở xa", "cọc"], "lấy lý do chủ nhà ở xa yêu cầu chuyển cọc giữ chỗ"),
    (["giữ phòng gấp", "cọc"], "hối thúc cọc giữ phòng gấp")
]


class FraudDetectionService:
    def __init__(self, models_dir=None, *, load_artifacts=True):
        self.models_dir = Path(models_dir) if models_dir is not None else settings.MODELS_DIR
        self.iso_forest = None
        self.district_stats: Dict[str, Any] = {}
        self.tfidf_vectorizer = None
        self.corpus_listings: List[Dict[str, Any]] = []
        self.corpus_tfidf_matrix = None
        self.corpus_source = "synthetic"
        if load_artifacts:
            self.load_models()

    def load_models(self):
        """Tải các mô hình và artifact đã huấn luyện vào bộ nhớ"""
        try:
            stats_path = self.models_dir / "district_price_stats.joblib"
            if stats_path.exists():
                self.district_stats = joblib.load(stats_path)
                logger.info("Loaded district price stats for %d districts.", len(self.district_stats))

            iso_path = self.models_dir / "fraud_isolation_forest.joblib"
            if iso_path.exists():
                self.iso_forest = joblib.load(iso_path)
                logger.info("Loaded Isolation Forest fraud model.")

            tfidf_path = self.models_dir / "fraud_tfidf_vectorizer.joblib"
            corpus_path = self.models_dir / "existing_listings_corpus.joblib"
            if tfidf_path.exists() and corpus_path.exists():
                self.tfidf_vectorizer = joblib.load(tfidf_path)
                self.corpus_listings = joblib.load(corpus_path)
                # Tính trước vector TF-IDF cho toàn bộ tin đăng trong corpus
                texts = [f"{item['title']} {item['description']}" for item in self.corpus_listings]
                if texts:
                    self.corpus_tfidf_matrix = self.tfidf_vectorizer.transform(texts)
                logger.info("Loaded TF-IDF and %d corpus reference listings.", len(self.corpus_listings))

        except Exception as e:
            logger.error("Error loading fraud models: %s. Using heuristic fallbacks.", str(e))

    def _check_price_anomaly(self, price: float, area: float, district: str) -> Tuple[float, List[str], Dict[str, Any]]:
        """Phát hiện giá bất thường dựa trên Thống kê Quận (IQR, Z-score) và Isolation Forest"""
        price_per_m2 = price / area if area > 0 else 0
        reasons = []
        details: Dict[str, Any] = {
            "current_price": price,
            "area": area,
            "price_per_m2": round(price_per_m2, 2),
            "district": district,
            "reference_available": False,
            "reference_source": "unavailable",
        }

        dist_stat = self.district_stats.get(district)
        if not dist_stat or dist_stat.get("median_price_per_m2", 0) <= 0:
            details["price_anomaly_score"] = 0.0
            details["assessment_status"] = "INSUFFICIENT_DATA"
            return 0.0, [f"Chưa có dữ liệu giá tham chiếu cho {district}; chưa thể kết luận giá cao hay thấp so với khu vực."], details
        else:
            median_m2 = dist_stat["median_price_per_m2"]
            mean_m2 = dist_stat["mean_price_per_m2"]
            std_m2 = dist_stat["std_price_per_m2"]
            expected_avg_price = median_m2 * area
            details.update({
                "reference_available": True,
                "reference_source": dist_stat.get("data_source", "synthetic"),
                "reference_sample_count": dist_stat.get("sample_count"),
                "reference_as_of": dist_stat.get("as_of"),
                "reference_method": "district_median_price_per_m2_times_area",
                "district_median_m2": median_m2,
                "district_expected_avg_price": round(expected_avg_price),
                "district_mean_m2": mean_m2,
                "q1_m2": dist_stat.get("q1_price_per_m2"),
                "q3_m2": dist_stat.get("q3_price_per_m2"),
                "reference_price_range": [round(dist_stat["q1_price_per_m2"] * area), round(dist_stat["q3_price_per_m2"] * area)]
                    if dist_stat.get("q1_price_per_m2") is not None and dist_stat.get("q3_price_per_m2") is not None else None,
                "difference_amount": round(price - expected_avg_price),
                "difference_percent": round((price / expected_avg_price - 1) * 100, 2),
                "lower_bound_m2": dist_stat.get("lower_bound_price_per_m2"),
                "upper_bound_m2": dist_stat.get("upper_bound_price_per_m2")
            })

        ratio_to_median = price_per_m2 / median_m2 if median_m2 > 0 else 1.0
        z_score = (price_per_m2 - mean_m2) / std_m2 if std_m2 > 0 else 0.0

        details["price_ratio_to_median"] = round(ratio_to_median, 3)
        details["z_score"] = round(z_score, 2)

        price_score = 0.0

        # Các ngưỡng là quy tắc cảnh báo, không phải xác suất gian lận.
        if ratio_to_median <= 0.45 or ratio_to_median >= 2.5:
            price_score = 0.85
        elif ratio_to_median <= 0.65 or ratio_to_median >= 1.5:
            price_score = 0.55
        elif ratio_to_median <= 0.8 or ratio_to_median >= 1.2:
            price_score = 0.25
        if price_score:
            direction = "thấp hơn" if ratio_to_median < 1 else "cao hơn"
            reasons.append(f"Giá thuê {direction} {abs(details['difference_percent']):g}% so với dữ liệu tham chiếu tại {district}. Cần đối chiếu tiện ích và vị trí thực tế để giải thích chênh lệch.")

        # Đánh giá bổ sung bằng Isolation Forest nếu model sẵn sàng
        if self.iso_forest is not None:
            feature_vector = np.array([[
                np.log1p(price),
                area,
                price_per_m2,
                ratio_to_median,
                z_score
            ]])
            iso_decision = float(self.iso_forest.decision_function(feature_vector)[0])
            details["isolation_forest_decision"] = round(iso_decision, 4)

            # Anomaly score: decision < 0 biểu thị outlier
            if iso_decision < 0:
                iso_anomaly_weight = min(1.0, max(0.0, -iso_decision * 4.0))
                price_score = max(price_score, iso_anomaly_weight)
                if not reasons and price_score >= .25:
                    reasons.append(
                        f"Mô hình Isolation Forest phát hiện tương quan giá ({int(price):,}đ) "
                        f"và diện tích ({area}m²) khác nhóm tham chiếu tại {district}; cần kiểm tra thêm."
                    )

        details["price_anomaly_score"] = round(price_score, 3)
        details["assessment_status"] = "CHECKED"
        return details["price_anomaly_score"], reasons, details

    def _check_duplicate_content(self, title: str, description: str, *, room_id=None,
                                 references: Optional[List[ListingReference]] = None) -> Tuple[float, List[str], Dict[str, Any]]:
        """Phát hiện trùng lặp nội dung mô tả so với cơ sở dữ liệu tin đăng đã có qua TF-IDF Cosine Similarity"""
        reasons = []
        # An explicitly empty database must never fall back to the training examples.
        observed = references is not None
        corpus = [item.model_dump() for item in references] if observed else self.corpus_listings
        indices = [i for i, row in enumerate(corpus) if room_id is None or str(row["room_id"]) != str(room_id)]
        details: Dict[str, Any] = {"checked": False, "max_similarity": None, "matched_listing_id": None,
                                   "corpus_count": len(indices),
                                   "reference_source": "observed" if observed else self.corpus_source}
        if not indices or (not observed and (self.tfidf_vectorizer is None or self.corpus_tfidf_matrix is None)):
            return 0.0, reasons, details

        try:
            query_text = f"{title} {description}"
            if observed:
                # A per-request vocabulary also recognizes new street names and short Vietnamese text.
                texts = [f"{corpus[i]['title']} {corpus[i]['description']}" for i in indices]
                matrix = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5)).fit_transform([query_text, *texts])
                sims = cosine_similarity(matrix[:1], matrix[1:])[0]
            else:
                query_vec = self.tfidf_vectorizer.transform([query_text])
                sims = cosine_similarity(query_vec, self.corpus_tfidf_matrix)[0][indices]
            best = int(np.argmax(sims))
            match = corpus[indices[best]]
            max_sim = min(1.0, float(sims[best]))

            details["checked"] = True
            details["max_similarity"] = round(max_sim, 4)
            details["matched_listing_id"] = match.get("room_id")
            details["matched_title"] = match.get("title")

            duplicate_score = 0.0
            if max_sim >= 0.88:
                duplicate_score = 0.65
                reasons.append(
                    f"Nội dung mô tả trùng lặp rất cao ({max_sim * 100:.1f}%) với tin đăng #{details['matched_listing_id']} "
                    f"('{details['matched_title']}'). Cần kiểm tra có dùng chung mẫu hay sao chép nội dung."
                )
            elif max_sim >= 0.75:
                duplicate_score = 0.35
                reasons.append(
                    f"Nội dung mô tả tương đồng {max_sim * 100:.1f}% với tin đăng #{details['matched_listing_id']}."
                )

            details["duplicate_score"] = duplicate_score
            return duplicate_score, reasons, details

        except Exception as e:
            logger.error("Error in duplicate content detection: %s", str(e))
            return 0.0, reasons, details

    def _matched_phrases(self, text: str) -> List[str]:
        norm_text = unicodedata.normalize("NFC", text).lower()
        # Loại các lời phủ định phổ biến trước khi đối chiếu từng mệnh đề.
        norm_text = re.sub(r"không\s+(?:(?:cần|yêu cầu|bắt buộc|thu|nhận|phải)\s+)?(?:chuyển khoản\s+)?(?:tiền\s+)?(?:đặt\s+)?cọc\s+(?:trước|online)", "", norm_text)
        clauses = re.split(r"[.!?;\n]+", norm_text)
        return list(dict.fromkeys(label for words, label in SUSPICIOUS_KEYWORD_RULES
                                  if any(all(w in clause for w in words) for clause in clauses)))

    def _check_suspicious_phrases(self, text: str) -> Tuple[float, List[str]]:
        """Quét từ khóa mồi nhử đặt cọc lừa đảo trong tiêu đề và nội dung"""
        reasons = []
        detected_phrases = self._matched_phrases(text)

        if detected_phrases:
            phrase_str = "; ".join(dict.fromkeys(detected_phrases))
            reasons.append(f"Có yêu cầu đặt cọc cần kiểm tra thêm: {phrase_str}.")
            return 0.85, reasons

        return 0.0, reasons

    def _review_evidence(self, req, price_details, dup_details, keyword_score, weighted_score, final_score):
        matches = self._matched_phrases(f"{req.title} {req.description}")
        max_score = max(price_details.get("price_anomaly_score", 0), dup_details.get("duplicate_score", 0), keyword_score)
        floor = .72 if max_score >= .75 else .35 if max_score >= .55 else 0
        actions = []
        if not price_details["reference_available"]:
            actions.append("Tìm thêm các phòng gần đó có diện tích tương tự để so sánh giá thuê.")
        elif abs(price_details["difference_percent"]) >= 20:
            actions.append("Kiểm tra vị trí, nội thất và tiện ích để hiểu vì sao giá phòng khác mức ước tính.")
        if dup_details.get("duplicate_score", 0) > 0:
            actions.append("Xem lại tin có nội dung giống để kiểm tra có dùng chung cách mô tả hay sao chép thông tin.")
        if keyword_score > 0:
            actions.append("Kiểm tra yêu cầu đặt cọc và thông tin liên hệ trước khi duyệt tin.")
        if not req.description.strip():
            actions.append("Yêu cầu bổ sung mô tả phòng, chi phí và điều kiện thuê.")
        if not req.image_urls:
            actions.append("Bổ sung ảnh phòng thực tế để người duyệt có thể kiểm tra.")
        if not (req.address or "").strip():
            actions.append("Yêu cầu địa chỉ cụ thể và xác minh vị trí phòng.")
        actions.append("Kiểm tra địa chỉ, ảnh phòng và giấy tờ chứng minh quyền cho thuê; AI chưa xác minh được các thông tin này.")
        return {
            "analysis_version": 3,
            "keyword_analysis": {"checked": True, "matched_rules": matches, "score": keyword_score,
                                 "rule_count": len(SUSPICIOUS_KEYWORD_RULES)},
            "listing_quality": {"description_length": len(req.description.strip()),
                                "address_provided": bool((req.address or "").strip()),
                                "image_count": len(req.image_urls or []),
                                "images_verified": False, "address_verified": False},
            "score_breakdown": {"weights": {"price": .45, "duplicate": .35, "keyword": .20},
                                "weighted_score": round(weighted_score, 4),
                                "severity_floor_applied": floor > weighted_score,
                                "severity_floor": floor,
                                "adjustment_points": round(final_score * 100 - weighted_score * 100, 2),
                                "thresholds": {"medium": 35, "high": 65}},
            "recommended_actions": actions,
            "limitations": ["Giá so sánh mới dựa trên quận và diện tích. Vị trí, loại phòng, nội thất và tiện ích có thể làm giá thực tế thay đổi.",
                            "Giá đang được tính từ dữ liệu mô phỏng để thử nghiệm. Cần thêm thông tin đã kiểm chứng từ các phòng cho thuê thực tế."
                            if price_details.get("reference_source") == "synthetic" else "Cần kiểm tra thông tin giá được lấy từ đâu và vào thời điểm nào trước khi so sánh với giá thị trường.",
                            "Dù AI chưa phát hiện vấn đề, vẫn cần kiểm tra thông tin phòng trước khi duyệt tin."],
        }

    def check_listing(self, req: FraudCheckRequest) -> FraudCheckResponse:
        """Kiểm tra toàn diện tin đăng phòng trọ và sinh điểm rủi ro tổng hợp"""
        all_reasons: List[str] = []

        # 1. Kiểm tra bất thường về giá
        price_score, price_reasons, price_details = self._check_price_anomaly(
            price=req.price, area=req.area, district=req.district
        )
        all_reasons.extend(price_reasons)

        # 2. Kiểm tra trùng lặp nội dung
        dup_score, dup_reasons, dup_details = self._check_duplicate_content(
            title=req.title, description=req.description, room_id=req.room_id, references=req.reference_listings
        )
        all_reasons.extend(dup_reasons)

        # 3. Kiểm tra từ khóa lừa cọc
        full_text = f"{req.title} {req.description}"
        keyword_score, keyword_reasons = self._check_suspicious_phrases(full_text)
        all_reasons.extend(keyword_reasons)

        # Trọng số tính điểm rủi ro tổng hợp (Ensemble weighted score)
        # Giá bất thường: 45%, Trùng lặp: 35%, Từ khóa cọc: 20%
        # Một dấu hiệu đáng chú ý không bị pha loãng bởi hai nhóm còn lại.
        max_subscore = max(price_score, dup_score, keyword_score)
        weighted_score = (price_score * 0.45) + (dup_score * 0.35) + (keyword_score * 0.20)
        if max_subscore >= 0.75:
            final_fraud_score = max(weighted_score, 0.72)
        elif max_subscore >= 0.55:
            final_fraud_score = max(weighted_score, 0.35)
        else:
            final_fraud_score = weighted_score
        final_fraud_score = round(min(1.0, max(0.0, final_fraud_score)), 2)

        # Phân loại mức rủi ro
        if final_fraud_score >= FRAUD_HIGH_THRESHOLD:
            risk_level = RiskLevel.HIGH
            is_fraud = True
        elif final_fraud_score >= FRAUD_FLAG_THRESHOLD:
            risk_level = RiskLevel.MEDIUM
            is_fraud = True
        else:
            risk_level = RiskLevel.LOW
            is_fraud = False

        if not all_reasons and not is_fraud:
            all_reasons.append("Chưa phát hiện dấu hiệu bất thường trong các kiểm tra đã thực hiện. Xem các căn cứ và giới hạn dữ liệu bên dưới.")

        return FraudCheckResponse(
            room_id=req.room_id,
            fraud_score=final_fraud_score,
            risk_level=risk_level,
            is_fraud=is_fraud,
            reasons=all_reasons,
            details={
                **self._review_evidence(req, price_details, dup_details, keyword_score, weighted_score, final_fraud_score),
                "price_analysis": price_details,
                "duplicate_analysis": dup_details,
                "keyword_score": keyword_score,
                "composite_score": final_fraud_score
            }
        )

    def sync_listing(self, item: ListingSyncItem) -> int:
        """Đồng bộ một tin đăng mới vào tập đối chiếu trùng lặp"""
        if not self.corpus_listings:
            self.corpus_source = "observed"
        elif self.corpus_source == "synthetic":
            self.corpus_source = "mixed"
        self.corpus_listings = [row for row in self.corpus_listings if str(row["room_id"]) != str(item.room_id)]
        self.corpus_listings.append(item.model_dump())

        # Cập nhật lại TF-IDF matrix trên toàn bộ corpus
        texts = [f"{x['title']} {x['description']}" for x in self.corpus_listings]
        if self.tfidf_vectorizer is None:
            self.tfidf_vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5))
        self.corpus_tfidf_matrix = self.tfidf_vectorizer.fit_transform(texts)

        return len(self.corpus_listings)


# Singleton instance để tái sử dụng trong toàn bộ ứng dụng
fraud_service = FraudDetectionService()
