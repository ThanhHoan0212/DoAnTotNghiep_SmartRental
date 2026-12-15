"""Pinned, public inputs for the offline benchmark. No app database or training writes."""
from dataclasses import dataclass
from decimal import Decimal
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import unicodedata
from urllib.request import urlopen
from zipfile import ZipFile

import pandas as pd

BASE = Path(__file__).resolve().parents[2]
SOURCES = {
    "rooms": ("tungbtt/gi-thu-phng-tr-ti-tp-hcm-daily-update", 207, "nhatot_data.json",
              "bf4e36a5edb603415837a075f37c98172f58f15eaffd58e8cd203386da4cc1db"),
    "history": ("vanviethieuanh/vietnam-house-rent-dataset", 1, "hcm.csv",
                "dc585381a2a19838bbe0e5e0a5aa24e7000a832e34802517cd5fdf7c9d147e49"),
}


def read_source(cache: Path, name: str, download: bool) -> bytes:
    dataset, version, member, digest = SOURCES[name]
    path = cache / f"{name}-v{version}.zip"
    if not path.is_file():
        if not download:
            raise FileNotFoundError(f"{path} missing. Use --download once.")
        url = f"https://www.kaggle.com/api/v1/datasets/download/{dataset}?datasetVersionNumber={version}"
        with urlopen(url, timeout=90) as response:
            archive = response.read(24_000_001)
        if len(archive) > 24_000_000:
            raise ValueError("Unexpected download size")
    else:
        archive = path.read_bytes()
    # Check the actual member, since the archive may be repacked by the host.
    with ZipFile(BytesIO(archive)) as z:
        if z.getinfo(member).file_size > 40_000_000:
            raise ValueError("Unexpected member size")
        raw = z.read(member)
    if sha256(raw).hexdigest() != digest:
        raise ValueError(f"SHA-256 mismatch for {member}. Refusing a different dataset.")
    if not path.exists():
        cache.mkdir(parents=True, exist_ok=True)
        path.write_bytes(archive)
    return raw


def fingerprint(value):
    return sha256(value.encode("utf8")).hexdigest()


def normalize(text):
    return " ".join(unicodedata.normalize("NFC", text).casefold().split())


def stripped(text):
    # Text remains in memory. Reports include neither free text nor seller IDs.
    return re.sub(r"https?://\S+|\S+@\S+|(?:\d[\s.-]?){8,}", " ", text, flags=re.I).strip()


# Historical district names as used in both sources. Never export arbitrary address fragments.
DISTRICT_NAMES = {f"Quận {n}" for n in range(1, 13)} | {
    "Bình Chánh", "Bình Thạnh", "Bình Tân", "Củ Chi", "Cần Giờ", "Gò Vấp", "Hóc Môn",
    "Nhà Bè", "Phú Nhuận", "Thủ Đức", "Tân Bình", "Tân Phú",
}
DISTRICT_MAP = {normalize(name): name for name in DISTRICT_NAMES}


def district(address):
    parts = address.split(",")
    if len(parts) < 2:
        return ""
    label = normalize(parts[-2])
    label = re.sub(r"^(?:huyện|quận|thành phố|q\.?)\s*", "", label)
    if re.fullmatch(r"0?(?:[1-9]|1[0-2])", label):
        label = f"quận {int(label)}"
    return DISTRICT_MAP.get(label, "")


def monthly_rent(value):
    match = re.fullmatch(r"(\d+(?:[.,]\d+)?)\s*(triệu|đ)/tháng", value.strip())
    if not match:
        return None
    return int(Decimal(match[1].replace(",", ".")) * (1_000_000 if match[2] == "triệu" else 1))


@dataclass(frozen=True)
class Room:
    key: str
    district: str
    price: int
    area: float
    title: str
    text: str
    furnishings: str


def connected_groups(links):
    """Transitive closure: a seller and a copied description can bridge two groups."""
    parent = list(range(len(links)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    seen = {}
    for i, group in enumerate(links):
        for column, value in enumerate(group):
            if value:
                prior = seen.setdefault((column, value), i)
                a, b = root(i), root(prior)
                parent[max(a, b)] = min(a, b)
    return [root(i) for i in range(len(links))]


def load_rooms(raw):
    original = json.loads(raw)
    train = pd.read_csv(BASE / "data/synthetic_listings.csv")
    legacy = json.loads((BASE / "data/recommendation_rooms_catalog.json").read_text("utf8"))
    known = {normalize(s) for s in train.title} | {normalize(x["title"]) for x in legacy}
    known_text = {normalize(s) for s in train.description}
    rooms, seen, removed = [], set(), {"invalid": 0, "same_post": 0, "training_match": 0}
    for item in original:
        price = monthly_rent(item["price"])
        area_match = re.fullmatch(r"(\d+(?:[.,]\d+)?) m²", item["area"].strip())
        area = float(area_match[1].replace(",", ".")) if area_match else 0
        location = district(item["address"])
        title, text = stripped(item["title"]), stripped(item["description"])
        post = item["post_url"].strip().split("?")[0]
        if not (price and 500_000 <= price <= 30_000_000 and 8 <= area <= 150 and location and title and post):
            removed["invalid"] += 1
            continue
        if post in seen:
            removed["same_post"] += 1
            continue
        seen.add(post)
        if normalize(title) in known or normalize(text) in known_text:
            removed["training_match"] += 1
            continue
        seller = (item["seller_profile_url"] or "").strip().split("?")[0]
        row = Room(fingerprint(post), location, price, area, title, text, item["furniture_status"] or "")
        rooms.append((row, (seller, normalize(title), normalize(text) if text else "")))
    rooms.sort(key=lambda x: x[0].key)
    groups = connected_groups([link for _, link in rooms])
    # One stable allocation per connected component. No content or seller crosses boundaries.
    splits = {"dev": [], "history": [], "test": []}
    for (room, _), group in zip(rooms, groups):
        bucket = int(rooms[group][0].key[:8], 16) % 10
        splits["dev" if bucket < 2 else "history" if bucket < 4 else "test"].append(room)
    info = {"input": len(original), "excluded": removed, "groups": len(set(groups)),
            "retained": len(rooms), "collection_dates": sorted({x["collection_date"] for x in original}),
            "splits": {k: {"n": len(v), "sha256": fingerprint("".join(r.key for r in v))}
                       for k, v in splits.items()}}
    if any(len(part) < 500 for part in splits.values()):
        raise ValueError("Not enough independent groups to run this protocol")
    return splits, info


def load_history(raw):
    source = pd.read_csv(BytesIO(raw), usecols=["title", "address", "published", "price", "acreage"])
    frame = pd.DataFrame({
        "district": source.address.fillna("").map(district),
        "date": pd.to_datetime(source.published, format="%d/%m/%Y", errors="coerce"),
        "rent": pd.to_numeric(source.price, errors="coerce") * 1_000_000,
        "area": pd.to_numeric(source.acreage, errors="coerce"),
        "post": (source.title.fillna("") + " " + source.address.fillna("")).map(normalize),
    })
    # Keep only the first observation of a repeated ad. August 2022 is incomplete.
    valid = frame[frame.date.between("2016-01-01", "2022-07-31") & frame.district.ne("")
                  & frame.rent.between(500_000, 30_000_000) & frame.area.between(8, 150)]
    valid = valid.sort_values("date", kind="stable").drop_duplicates("post").copy()
    valid["date"] = valid.date.dt.to_period("M").dt.to_timestamp()
    monthly = valid.groupby(["district", "date"]).rent.agg(avg_price="mean", count="size").reset_index()
    return monthly, {"input": len(frame), "retained": len(valid), "excluded": len(frame) - len(valid)}
