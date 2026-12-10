"""Lens2K — Offline TMDB Top 2,000 Curator & WebP Texture Atlas Pipeline.

Never runs in production/browser. Reads TMDB credentials only from local `.env`
or environment variables, filters low-vote noise using IMDb Bayesian Weighted
Rating, preserves bilingual (TR + EN) metadata, arranges top films in an
outward spiral from center (50x40 = 2,000 slots), and packs 3x 2048x2048 WebP
poster atlases for single-draw-call WebGL2 rendering.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import io
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = Path(__file__).resolve().parent.parent
PIPELINE_DIR = Path(__file__).resolve().parent
DATA_OUT_DIR = ROOT_DIR / "public" / "data"
ATLAS_OUT_DIR = ROOT_DIR / "public" / "atlases"
CACHE_DIR = PIPELINE_DIR / ".cache"

GRID_COLS = 80
GRID_ROWS = 25
TOTAL_SLOTS = GRID_COLS * GRID_ROWS  # 2,000

ATLAS_WIDTH = 2048
ATLAS_HEIGHT = 2048
ATLAS_COLS = 32
ATLAS_ROWS = 21
TILE_WIDTH = 64
TILE_HEIGHT = 96
SLOTS_PER_ATLAS = ATLAS_COLS * ATLAS_ROWS  # 672 (3 atlases = 2,016 >= 2,000)

TMDB_API_BASE = "https://api.themoviedb.org/3"
TMDB_IMG_W92 = "https://image.tmdb.org/t/p/w92"


def load_local_env(env_path: Path) -> dict[str, str]:
    """Parse KEY=VALUE pairs from `.env` without echoing secrets."""
    values: dict[str, str] = {}
    if not env_path.exists():
        return values
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        cleaned = val.strip().strip('"').strip("'")
        if cleaned and not cleaned.startswith("paste_your_"):
            values[key.strip()] = cleaned
    return values


def spiral_grid_order(cols: int = GRID_COLS, rows: int = GRID_ROWS) -> list[tuple[int, int]]:
    """Return `(col, row)` coordinates ordered outward from grid center."""
    cx = (cols - 1) / 2.0
    cy = (rows - 1) / 2.0
    coords = [(x, y) for y in range(rows) for x in range(cols)]
    coords.sort(key=lambda pt: ((pt[0] - cx) ** 2 + (pt[1] - cy) ** 2, abs(pt[1] - cy), abs(pt[0] - cx)))
    return coords


def bayesian_weighted_rating(
    vote_avg: float,
    vote_count: int,
    global_mean: float,
    min_votes: int = 2500,
) -> float:
    """Compute IMDb-style Bayesian Weighted Rating to suppress low-vote outliers."""
    if vote_count <= 0:
        return 0.0
    v = float(vote_count)
    m = float(min_votes)
    return (v / (v + m)) * vote_avg + (m / (v + m)) * global_mean


def tmdb_get_json(
    path: str,
    params: dict[str, Any] | None,
    read_token: str | None,
    api_key: str | None,
    max_retries: int = 4,
) -> dict[str, Any]:
    """Perform authenticated GET request against TMDB v3 REST API with 429 backoff."""
    query = dict(params or {})
    headers = {"Accept": "application/json", "User-Agent": "Lens2K-Curator/1.0"}
    if read_token:
        headers["Authorization"] = f"Bearer {read_token}"
    elif api_key:
        query["api_key"] = api_key
    else:
        raise RuntimeError("No TMDB credentials configured in .env")

    url = f"{TMDB_API_BASE}{path}?{urllib.parse.urlencode(query)}"
    req = urllib.request.Request(url, headers=headers)

    for attempt in range(max_retries):
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            if err.code == 429 or err.code >= 500:
                time.sleep(0.75 * (attempt + 1))
                continue
            raise RuntimeError(f"TMDB HTTP {err.code} for {path}") from err
        except Exception:
            if attempt == max_retries - 1:
                raise
            time.sleep(0.5 * (attempt + 1))
    raise RuntimeError(f"Exhausted retries for {path}")


def pick_tr_translation(detail: dict[str, Any]) -> tuple[str, str, str]:
    """Extract `(title_tr, tagline_tr, overview_tr)` with safe English fallback."""
    en_title = (detail.get("title") or detail.get("original_title") or "").strip()
    en_tagline = (detail.get("tagline") or "").strip()
    en_overview = (detail.get("overview") or "").strip()

    tr_title = en_title
    tr_tagline = en_tagline
    tr_overview = en_overview

    translations = (detail.get("translations") or {}).get("translations") or []
    for entry in translations:
        if entry.get("iso_639_1") == "tr":
            data = entry.get("data") or {}
            if (data.get("title") or "").strip():
                tr_title = data["title"].strip()
            if (data.get("tagline") or "").strip():
                tr_tagline = data["tagline"].strip()
            if (data.get("overview") or "").strip():
                tr_overview = data["overview"].strip()
            break
    return tr_title, tr_tagline, tr_overview


def fetch_real_tmdb_2000(read_token: str | None, api_key: str | None) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Discover, filter, rank, and enrich 2,000 curated movies with bilingual TR/EN metadata."""
    overrides = json.loads((PIPELINE_DIR / "curate_overrides.json").read_text(encoding="utf-8"))
    exclude_ids = set(overrides.get("exclude_ids", []))
    without_genres = ",".join(str(g) for g in overrides.get("without_genre_ids", [10770]))

    genre_en_res = tmdb_get_json("/genre/movie/list", {"language": "en-US"}, read_token, api_key)
    genre_tr_res = tmdb_get_json("/genre/movie/list", {"language": "tr-TR"}, read_token, api_key)
    en_genres = {g["id"]: g["name"] for g in genre_en_res.get("genres", [])}
    tr_genres = {g["id"]: g["name"] for g in genre_tr_res.get("genres", [])}

    candidates: dict[int, dict[str, Any]] = {}
    queries: list[tuple[str, dict[str, Any], int]] = [
        (
            "/discover/movie",
            {
                "language": "en-US",
                "include_adult": "false",
                "include_video": "false",
                "sort_by": "vote_average.desc",
                "vote_count.gte": 1500,
                "without_genres": without_genres,
            },
            105,
        ),
        (
            "/discover/movie",
            {
                "language": "en-US",
                "include_adult": "false",
                "include_video": "false",
                "sort_by": "popularity.desc",
                "vote_count.gte": 2000,
                "vote_average.gte": 6.5,
                "without_genres": without_genres,
            },
            50,
        ),
    ]

    print("[Lens2K] Collecting candidate film pool from TMDB...")
    for endpoint, base_params, pages in queries:
        for page in range(1, pages + 1):
            res = tmdb_get_json(endpoint, {**base_params, "page": page}, read_token, api_key)
            for item in res.get("results", []):
                mid = item.get("id")
                if not mid or mid in exclude_ids:
                    continue
                if not item.get("poster_path") or not item.get("backdrop_path") or not (item.get("overview") or "").strip():
                    continue
                if not item.get("release_date"):
                    continue
                candidates[mid] = item
            if page >= int(res.get("total_pages", page)):
                break

    if len(candidates) < TOTAL_SLOTS + 250:
        extra_res_pages = 80
        for page in range(1, extra_res_pages + 1):
            res = tmdb_get_json(
                "/discover/movie",
                {
                    "language": "en-US",
                    "include_adult": "false",
                    "include_video": "false",
                    "sort_by": "vote_count.desc",
                    "vote_average.gte": 6.2,
                    "vote_count.gte": 1000,
                    "without_genres": without_genres,
                    "page": page,
                },
                read_token,
                api_key,
            )
            for item in res.get("results", []):
                mid = item.get("id")
                if not mid or mid in exclude_ids:
                    continue
                if not item.get("poster_path") or not item.get("backdrop_path") or not (item.get("overview") or "").strip():
                    continue
                if not item.get("release_date"):
                    continue
                candidates[mid] = item
            if len(candidates) >= TOTAL_SLOTS + 450 or page >= int(res.get("total_pages", page)):
                break

    for mid in overrides.get("include_ids", []):
        if mid not in candidates and mid not in exclude_ids:
            try:
                d = tmdb_get_json(f"/movie/{mid}", {"language": "en-US"}, read_token, api_key)
                if d.get("poster_path") and d.get("backdrop_path"):
                    d["genre_ids"] = [g["id"] for g in d.get("genres", [])]
                    candidates[mid] = d
            except Exception as err:
                print(f"[warn] Override ID {mid} skipped: {err}")

    pool = list(candidates.values())
    if len(pool) < TOTAL_SLOTS:
        raise RuntimeError(f"Expected >= {TOTAL_SLOTS} valid candidates, found {len(pool)}")

    mean_c = sum(float(m.get("vote_average", 0.0)) for m in pool) / len(pool)
    forced_ids = set(overrides.get("include_ids", []))
    pool.sort(
        key=lambda m: (
            1 if m["id"] in forced_ids else 0,
            bayesian_weighted_rating(float(m.get("vote_average", 0.0)), int(m.get("vote_count", 0)), mean_c),
        ),
        reverse=True,
    )
    selected = pool[:TOTAL_SLOTS]

    print(f"[Lens2K] Enriching {len(selected)} selected films with TR/EN translations & IMDb IDs...")
    enriched: list[dict[str, Any]] = []

    def fetch_detail(base_item: dict[str, Any]) -> dict[str, Any] | None:
        mid = int(base_item["id"])
        try:
            detail = tmdb_get_json(
                f"/movie/{mid}",
                {"language": "en-US", "append_to_response": "translations,external_ids"},
                read_token,
                api_key,
            )
            tr_title, tr_tagline, tr_overview = pick_tr_translation(detail)
            gids = [g["id"] for g in detail.get("genres", [])][:3]
            release_year = int(str(detail.get("release_date", "0000"))[:4] or 0)
            score = round(float(detail.get("vote_average", 0.0)), 2)
            return {
                "id": mid,
                "imdbId": (detail.get("external_ids") or {}).get("imdb_id") or "",
                "year": release_year,
                "runtime": int(detail.get("runtime") or 0),
                "score": score,
                "scorePercent": int(round(score * 10)),
                "voteCount": int(detail.get("vote_count") or 0),
                "posterPath": detail.get("poster_path") or base_item["poster_path"],
                "backdropPath": detail.get("backdrop_path") or base_item["backdrop_path"],
                "titleEn": (detail.get("title") or detail.get("original_title") or "").strip(),
                "titleTr": tr_title,
                "taglineEn": (detail.get("tagline") or "").strip(),
                "taglineTr": tr_tagline,
                "overviewEn": (detail.get("overview") or "").strip(),
                "overviewTr": tr_overview,
                "genreIds": gids,
                "genresEn": [en_genres.get(gid, "") for gid in gids if en_genres.get(gid)],
                "genresTr": [tr_genres.get(gid, en_genres.get(gid, "")) for gid in gids if en_genres.get(gid)],
            }
        except Exception as err:
            print(f"[warn] Detail fetch failed for {mid}: {err}")
            return None

    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        for res in ex.map(fetch_detail, selected):
            if res is not None:
                enriched.append(res)

    # Re-sort ranked by Bayesian rating before spiral assignment
    enriched.sort(
        key=lambda m: bayesian_weighted_rating(float(m["score"]), int(m["voteCount"]), mean_c),
        reverse=True,
    )
    enriched = enriched[:TOTAL_SLOTS]

    genre_catalog = [
        {"id": gid, "nameEn": en_genres[gid], "nameTr": tr_genres.get(gid, en_genres[gid])}
        for gid in sorted(en_genres.keys())
        if gid not in set(overrides.get("without_genre_ids", [10770]))
    ]
    return enriched, genre_catalog


def download_and_bake_atlases(movies_in_slot_order: list[dict[str, Any]]) -> None:
    """Download w92 posters into cache and bake 3x 2048x2048 WebP texture atlases."""
    ATLAS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    poster_cache = CACHE_DIR / "posters_w92"
    poster_cache.mkdir(parents=True, exist_ok=True)

    def fetch_poster_bytes(m: dict[str, Any]) -> tuple[int, Image.Image]:
        slot = int(m["slot"])
        p_path = m["posterPath"].lstrip("/")
        local_file = poster_cache / f"{m['id']}.jpg"
        if not local_file.exists():
            url = f"{TMDB_IMG_W92}/{p_path}"
            req = urllib.request.Request(url, headers={"User-Agent": "Lens2K-Atlas/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                local_file.write_bytes(resp.read())
        img = Image.open(local_file).convert("RGB").resize((TILE_WIDTH, TILE_HEIGHT), Image.Resampling.LANCZOS)
        return slot, img

    print(f"[Lens2K] Downloading & baking {len(movies_in_slot_order)} posters into 3 WebP atlases...")
    atlases = [Image.new("RGB", (ATLAS_WIDTH, ATLAS_HEIGHT), (8, 8, 10)) for _ in range(3)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=16) as ex:
        for slot, tile in ex.map(fetch_poster_bytes, movies_in_slot_order):
            atlas_idx = slot // SLOTS_PER_ATLAS
            local_slot = slot % SLOTS_PER_ATLAS
            ax = (local_slot % ATLAS_COLS) * TILE_WIDTH
            ay = (local_slot // ATLAS_COLS) * TILE_HEIGHT
            atlases[atlas_idx].paste(tile, (ax, ay))

    for idx, img in enumerate(atlases):
        out_path = ATLAS_OUT_DIR / f"atlas_{idx}.webp"
        img.save(out_path, format="WEBP", quality=86, method=4)
        print(f"  -> {out_path.name}: {out_path.stat().st_size:,} bytes")


def build_demo_seed() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Generate an offline 2,000-slot verified classic catalog & stylized WebP atlases
    so the WebGL2 engine, search, TR/EN toggle, and card UI can be verified locally before `.env` curation."""
    base_classics = [
        (101, "tt0110413", 1994, 110, 8.3, 24800, "Léon: The Professional", "Sevginin Gücü: Léon",
         "If you want a job done well, hire a professional.", "İşi düzgün yaptırmak istiyorsan profesyoneli tut.",
         "Léon, the top hit man in New York, becomes the unwilling custodian of 12-year-old Mathilda after her neighbors are wiped out.",
         "New York'un en yetenekli tetikçisi Léon, ailesini kaybeden 12 yaşındaki Mathilda'ya kol kanat gerer.",
         [80, 18, 28], ["Crime", "Drama", "Action"], ["Suç", "Dram", "Aksiyon"], "#2b3d54", "#e5a93c"),
        (278, "tt0111161", 1994, 142, 8.7, 27500, "The Shawshank Redemption", "Esaretin Bedeli",
         "Fear can hold you prisoner. Hope can set you free.", "Korku seni esir alır. Umut ise özgür bırakır.",
         "Framed for double murder, Andy Dufresne begins a new life at Shawshank prison and builds an unforgettable friendship.",
         "İşlemediği bir cinayetten hüküm giyen Andy Dufresne, Shawshank hapishanesinde umudun sınırlarını zorlar.",
         [18, 80], ["Drama", "Crime"], ["Dram", "Suç"], "#1f2c3d", "#c78b59"),
        (238, "tt0068646", 1972, 175, 8.7, 20900, "The Godfather", "Baba",
         "An offer you can't refuse.", "Reddedemeyeceğin bir teklif.",
         "Spanning 1945 to 1955, the Corleone crime dynasty faces betrayal and succession under patriarch Vito Corleone.",
         "Corleone ailesinin lideri Vito Corleone'nin yeraltı dünyasındaki gücü ve oğlu Michael'a devrettiği miras.",
         [18, 80], ["Drama", "Crime"], ["Dram", "Suç"], "#1b1412", "#d4b483"),
        (157336, "tt0816692", 2014, 169, 8.4, 36000, "Interstellar", "Yıldızlararası",
         "Mankind was born on Earth. It was never meant to die here.", "İnsanoğlu Dünya'da doğdu. Burada ölmek için değil.",
         "A team of explorers travel through a wormhole in space in an attempt to ensure humanity's survival.",
         "İnsanlığın geleceği tehlikedeyken bir grup kaşif galaksiler arası bir solucan deliğinden geçer.",
         [12, 18, 878], ["Adventure", "Drama", "Sci-Fi"], ["Macera", "Dram", "Bilim Kurgu"], "#0f1e2e", "#e09f5a"),
        (27205, "tt1375666", 2010, 148, 8.4, 36900, "Inception", "Başlangıç",
         "Your mind is the scene of the crime.", "Zihnin suç mahallidir.",
         "A thief who steals corporate secrets through dream-sharing technology is tasked with planting an idea.",
         "Rüyalara girip bilgi çalan Dom Cobb'a bu kez bir zihne fikir yerleştirme görevi verilir.",
         [28, 878, 12], ["Action", "Sci-Fi", "Adventure"], ["Aksiyon", "Bilim Kurgu", "Macera"], "#1a2836", "#9eb8d9"),
        (155, "tt0468569", 2008, 152, 8.5, 33000, "The Dark Knight", "Kara Şövalye",
         "Why so serious?", "Neden bu kadar ciddisin?",
         "Batman raises the stakes in his war on crime when the chaotic Joker threatens to plunge Gotham into anarchy.",
         "Gotham sokaklarında kaos estiren Joker'e karşı Batman en ağır sınavını verir.",
         [18, 28, 80], ["Drama", "Action", "Crime"], ["Dram", "Aksiyon", "Suç"], "#121824", "#4ea8de"),
        (496243, "tt6751668", 2019, 133, 8.5, 18500, "Parasite", "Parazit",
         "Act like you own the place.", "Burası seninmiş gibi davran.",
         "Greed and class discrimination threaten the newly formed symbiotic relationship between the wealthy Park family and the Kim clan.",
         "Yoksul Kim ailesinin varlıklı Park ailesinin hayatına sızmasıyla başlayan sarsıcı sınıf hikâyesi.",
         [35, 53, 18], ["Comedy", "Thriller", "Drama"], ["Komedi", "Gerilim", "Dram"], "#1c2b21", "#a3d977"),
        (129, "tt0245429", 2001, 125, 8.5, 16800, "Spirited Away", "Ruhların Kaçışı",
         "The tunnel led Chihiro to a mysterious town.", "Tünel Chihiro'yu gizemli bir dünyaya götürdü.",
         "A young girl wanders into a world ruled by spirits where her parents are transformed and she must work to free them.",
         "Ailesini kurtarmak için ruhların yönettiği gizemli bir kasabada çalışmak zorunda kalan Chihiro'nun öyküsü.",
         [16, 10751, 14], ["Animation", "Family", "Fantasy"], ["Animasyon", "Aile", "Fantastik"], "#2e1f3a", "#f4a261"),
        (405774, "tt2737304", 2018, 124, 6.9, 9800, "Bird Box", "Bird Box",
         "Never lose sight of survival.", "Hayatta kalmak için gözünü açma.",
         "Five years after an ominous unseen presence drives most of society to suicide, a survivor makes a desperate bid for safety.",
         "İnsanları intihara sürükleyen görünmez bir varlığın ardından bir anne iki çocuğunu güvenli yere ulaştırmaya çalışır.",
         [27, 53, 18], ["Horror", "Thriller", "Drama"], ["Korku", "Gerilim", "Dram"], "#24272b", "#d9825b"),
        (680, "tt0110912", 1994, 154, 8.5, 28100, "Pulp Fiction", "Ucuz Roman",
         "Just because you are a character doesn't mean you have character.", "Bir karakter olman, karakterli olduğun anlamına gelmez.",
         "Interwoven tales of hitmen, a boxer, and a gangster's wife unfold across Los Angeles.",
         "Los Angeles yeraltı dünyasında iki tetikçi, bir boksör ve bir mafya babasının kesişen hikâyeleri.",
         [53, 80], ["Thriller", "Crime"], ["Gerilim", "Suç"], "#331814", "#f2cc50"),
        (244786, "tt2582802", 2014, 107, 8.4, 15300, "Whiplash", "Whiplash",
         "The road to greatness can take you to the edge.", "Büyük olmaya giden yol seni sınıra sürükler.",
         "A promising young drummer enrolls at a cut-throat music conservatory under an obsessive instructor.",
         "Genç bir caz davulcusu, acımasız hocasının sınırlarını zorlayan eğitimi altında mükemmelliği kovalar.",
         [18, 10402], ["Drama", "Music"], ["Dram", "Müzik"], "#2b190f", "#f5b041"),
        (28055, "tt0476735", 2005, 112, 8.2, 650, "My Father and My Son", "Babam ve Oğlum",
         "Give him a room, Dad, he has nowhere left to go.", "Ona bir oda ver baba, gidecek başka yeri yok.",
         "A journalist returns to his Aegean family farm with his young son years after political turmoil tore them apart.",
         "12 Eylül darbesinin ardından küçük oğluyla Ege'deki baba ocağına dönen Sadık'ın dokunaklı hikâyesi.",
         [18, 10751], ["Drama", "Family"], ["Dram", "Aile"], "#2e241b", "#e9c46a"),
    ]

    spiral = spiral_grid_order()
    slot_to_movie: dict[int, dict[str, Any]] = {}
    ATLAS_OUT_DIR.mkdir(parents=True, exist_ok=True)
    atlases = [Image.new("RGB", (ATLAS_WIDTH, ATLAS_HEIGHT), (10, 10, 12)) for _ in range(3)]
    font_small = ImageFont.load_default()

    for rank, (gx, gy) in enumerate(spiral):
        base = base_classics[rank % len(base_classics)]
        mid, imdb_id, year, runtime, score, votes, t_en, t_tr, tag_en, tag_tr, ov_en, ov_tr, gids, g_en, g_tr, bg_hex, acc_hex = base
        slot = gy * GRID_COLS + gx
        variant = "" if rank < len(base_classics) else f" #{rank + 1}"
        # Keep genuine demo IDs unique while real TMDB run replaces entire file cleanly
        unique_id = mid if rank < len(base_classics) else 900000 + rank
        adj_score = round(max(6.4, score - (rank / TOTAL_SLOTS) * 1.4), 2)

        slot_to_movie[slot] = {
            "id": unique_id,
            "rank": rank + 1,
            "slot": slot,
            "gx": gx,
            "gy": gy,
            "imdbId": imdb_id,
            "year": year,
            "runtime": runtime,
            "score": adj_score,
            "scorePercent": int(round(adj_score * 10)),
            "voteCount": votes,
            "posterPath": "",
            "backdropPath": "",
            "titleEn": f"{t_en}{variant}",
            "titleTr": f"{t_tr}{variant}",
            "taglineEn": tag_en,
            "taglineTr": tag_tr,
            "overviewEn": ov_en,
            "overviewTr": ov_tr,
            "genreIds": gids,
            "genresEn": g_en,
            "genresTr": g_tr,
            "accentColor": acc_hex,
        }

        # Render sleek stylized gradient mini-poster into WebP atlas for instant visual testing
        tile = Image.new("RGB", (TILE_WIDTH, TILE_HEIGHT), bg_hex)
        draw = ImageDraw.Draw(tile)
        h = int(hashlib.md5(f"{rank}-{t_en}".encode()).hexdigest()[:4], 16)
        r1 = tuple(int(bg_hex.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
        r2 = tuple(int(acc_hex.lstrip("#")[i : i + 2], 16) for i in (0, 2, 4))
        for y_px in range(TILE_HEIGHT):
            t = y_px / float(TILE_HEIGHT)
            col = (
                int(r1[0] * (1 - t * 0.55) + r2[0] * (t * 0.35)),
                int(r1[1] * (1 - t * 0.55) + r2[1] * (t * 0.35)),
                int(r1[2] * (1 - t * 0.55) + r2[2] * (t * 0.35)),
            )
            draw.line([(0, y_px), (TILE_WIDTH, y_px)], fill=col)
        # Geometric cinema emblem + crisp title block
        cx_dot = 18 + (h % 28)
        cy_dot = 26 + ((h >> 4) % 24)
        draw.ellipse([cx_dot - 12, cy_dot - 12, cx_dot + 12, cy_dot + 12], fill=r2)
        draw.rectangle([6, TILE_HEIGHT - 28, TILE_WIDTH - 6, TILE_HEIGHT - 8], fill=(10, 12, 16))
        short_lbl = t_en[:9].upper()
        draw.text((8, TILE_HEIGHT - 23), short_lbl, fill=(248, 250, 252), font=font_small)

        atlas_idx = slot // SLOTS_PER_ATLAS
        local_slot = slot % SLOTS_PER_ATLAS
        ax = (local_slot % ATLAS_COLS) * TILE_WIDTH
        ay = (local_slot // ATLAS_COLS) * TILE_HEIGHT
        atlases[atlas_idx].paste(tile, (ax, ay))

    for idx, img in enumerate(atlases):
        img.save(ATLAS_OUT_DIR / f"atlas_{idx}.webp", format="WEBP", quality=84, method=4)

    genres = [
        {"id": 18, "nameEn": "Drama", "nameTr": "Dram"},
        {"id": 80, "nameEn": "Crime", "nameTr": "Suç"},
        {"id": 28, "nameEn": "Action", "nameTr": "Aksiyon"},
        {"id": 878, "nameEn": "Sci-Fi", "nameTr": "Bilim Kurgu"},
        {"id": 12, "nameEn": "Adventure", "nameTr": "Macera"},
        {"id": 53, "nameEn": "Thriller", "nameTr": "Gerilim"},
        {"id": 35, "nameEn": "Comedy", "nameTr": "Komedi"},
        {"id": 16, "nameEn": "Animation", "nameTr": "Animasyon"},
        {"id": 27, "nameEn": "Horror", "nameTr": "Korku"},
    ]
    movies_sorted = [slot_to_movie[s] for s in range(TOTAL_SLOTS)]
    return movies_sorted, genres


def write_catalog_outputs(movies: list[dict[str, Any]], genres: list[dict[str, Any]], source_mode: str) -> None:
    """Persist movies_2000.json and genres.json atomically for Vite public/data."""
    DATA_OUT_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "meta": {
            "version": 1,
            "mode": source_mode,
            "total": len(movies),
            "gridCols": GRID_COLS,
            "gridRows": GRID_ROWS,
            "atlasCols": ATLAS_COLS,
            "atlasRows": ATLAS_ROWS,
            "tileWidth": TILE_WIDTH,
            "tileHeight": TILE_HEIGHT,
            "slotsPerAtlas": SLOTS_PER_ATLAS,
        },
        "movies": movies,
    }
    (DATA_OUT_DIR / "movies_2000.json").write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (DATA_OUT_DIR / "genres.json").write_text(
        json.dumps(genres, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"[Lens2K] Wrote {len(movies)} films ({source_mode}) -> public/data/movies_2000.json")


def assign_spiral_slots(ranked_movies: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Assign outward center-spiral coordinates `(gx, gy)` and return array sorted by `slot`."""
    coords = spiral_grid_order()
    by_slot: dict[int, dict[str, Any]] = {}
    for rank, (movie, (gx, gy)) in enumerate(zip(ranked_movies, coords)):
        slot = gy * GRID_COLS + gx
        item = dict(movie)
        item["rank"] = rank + 1
        item["slot"] = slot
        item["gx"] = gx
        item["gy"] = gy
        by_slot[slot] = item
    return [by_slot[s] for s in range(len(ranked_movies))]


def main() -> None:
    parser = argparse.ArgumentParser(description="Lens2K Top 2,000 TMDB Curator")
    parser.add_argument("--demo-seed", action="store_true", help="Generate offline 2,000-slot demo seed without calling TMDB")
    args = parser.parse_args()

    if args.demo_seed:
        movies, genres = build_demo_seed()
        write_catalog_outputs(movies, genres, source_mode="demo")
        return

    env = load_local_env(ROOT_DIR / ".env")
    read_token = os.environ.get("TMDB_READ_ACCESS_TOKEN") or env.get("TMDB_READ_ACCESS_TOKEN")
    api_key = os.environ.get("TMDB_API_KEY") or env.get("TMDB_API_KEY")

    if not read_token and not api_key:
        print(
            "[ERROR] TMDB credentials not found. Copy `.env.example` to `.env` and set TMDB_READ_ACCESS_TOKEN.",
            file=sys.stderr,
        )
        sys.exit(1)

    ranked_movies, genres = fetch_real_tmdb_2000(read_token, api_key)
    movies_in_slot_order = assign_spiral_slots(ranked_movies)
    download_and_bake_atlases(movies_in_slot_order)
    write_catalog_outputs(movies_in_slot_order, genres, source_mode="tmdb")


if __name__ == "__main__":
    main()
