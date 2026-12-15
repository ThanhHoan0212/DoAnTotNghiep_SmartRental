import numpy as np


HISTORY_MONTHS = 6
PRICE_STEP = 50_000


def round_rent(values):
    return np.maximum(PRICE_STEP, np.round(np.asarray(values) / PRICE_STEP) * PRICE_STEP)


def price_bounds(prediction, radius):
    """Round outwards so the displayed interval never loses calibrated coverage."""
    lower = np.floor(np.maximum(0, prediction - radius) / PRICE_STEP)
    upper = np.ceil((prediction + radius) / PRICE_STEP)
    return lower * PRICE_STEP, upper * PRICE_STEP


class SeasonalPriceModel:
    """Estimate monthly log changes across series and smooth each segment separately."""

    def __init__(self, decay=0.8):
        self.decay = decay

    def fit(self, train):
        # Estimate how much of the variation across calendar months exceeds
        # the sampling noise within each month. No fixed seasonal premiums.
        changes = np.log(train.avg_price / train.lag_1_price)
        grouped = changes.groupby(train.month).agg(["mean", "var", "size"])
        noise = grouped["var"] / grouped["size"]
        signal = max(0.0, grouped["mean"].var() - noise.mean())
        strength = (signal / (signal + noise)).fillna(0.0)
        self.log_changes = np.zeros(12)
        self.log_changes[grouped.index - 1] = grouped["mean"] * strength
        self.observed_months = set(grouped.index)
        return self

    def predict(self, months, history):
        """History is newest first. Missing older observations are padded with NaN."""
        prices = np.asarray(history, dtype=float)
        months = np.asarray(months, dtype=int)
        if (prices.ndim != 2 or not 2 <= prices.shape[1] <= HISTORY_MONTHS
                or months.shape != (len(prices),) or np.any((months < 1) | (months > 12))):
            raise ValueError("Expected target months and 2 to 6 historical prices per segment")
        valid = np.isfinite(prices)
        if (not valid[:, :2].all() or np.isinf(prices).any() or (prices <= 0).any()
                or (valid[:, 1:] & ~valid[:, :-1]).any()):
            raise ValueError("Expected consecutive positive prices")
        # Align each observation with the target month before taking its
        # recency-weighted geometric mean. December wraps into January.
        age = np.arange(prices.shape[1])
        offsets = np.cumsum(self.log_changes[(months[:, None] - 1 - age) % 12], axis=1)
        weights = valid * self.decay ** age
        aligned = np.log(np.where(valid, prices, 1.0)) + offsets
        estimate = np.exp((aligned * weights).sum(axis=1) / weights.sum(axis=1))
        # A completely unseen calendar month has no known transition.
        return np.where(np.isin(months, list(self.observed_months)), estimate, prices[:, 0])

    def forecast(self, first_months, history, horizon):
        """Project each series from a fixed observation cutoff. Columns are future months."""
        if horizon < 1:
            raise ValueError("Forecast horizon must be positive")
        first = self.predict(first_months, history)
        # The first estimate already includes its calendar adjustment. Apply
        # each following month's learned change once, before rounding to VND.
        following = (np.asarray(first_months)[:, None] + np.arange(horizon - 1)) % 12
        offsets = np.cumsum(self.log_changes[following], axis=1)
        path = np.column_stack((first, first[:, None] * np.exp(offsets)))
        if not np.isfinite(path).all() or (path <= 0).any():
            raise ValueError("Invalid price projection")
        return round_rent(path)


class PriceFeatureEncoder:
    """Mã hóa các đặc trưng bảng cho mô hình hồi quy dự đoán giá"""
    def __init__(self, districts: list, room_types: list):
        self.districts = sorted(districts)
        self.room_types = sorted(room_types)
        self.dist_to_idx = {d: i for i, d in enumerate(self.districts)}
        self.type_to_idx = {t: i for i, t in enumerate(self.room_types)}

    def transform_single(
        self,
        district: str,
        room_type: str,
        month: int,
        is_student_season: int,
        is_tet_season: int,
        lag_1_price: float,
        lag_change_rate: float
    ) -> np.ndarray:
        dist_vec = np.zeros(len(self.districts))
        if district in self.dist_to_idx:
            dist_vec[self.dist_to_idx[district]] = 1.0

        type_vec = np.zeros(len(self.room_types))
        if room_type in self.type_to_idx:
            type_vec[self.type_to_idx[room_type]] = 1.0

        month_norm = month / 12.0
        price_scaled = lag_1_price / 10_000_000.0  # Chuẩn hóa về tầm 0.2 - 1.5

        features = np.concatenate([
            dist_vec,
            type_vec,
            [month_norm, float(is_student_season), float(is_tet_season), price_scaled, lag_change_rate]
        ])
        return features
