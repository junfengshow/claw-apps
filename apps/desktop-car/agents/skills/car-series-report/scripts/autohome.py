"""查询汽车之家，统一报告使用的车系、口碑和报价字段。"""

import json
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.client import HTTPException
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

SEARCH_URL = "https://sou.api.autohome.com.cn/v1/search"
REVIEWS_URL = "https://koubeiipv6.app.autohome.com.cn/pc/series/list"
PRICING_URL = "https://www.autohome.com.cn/web-main/car/web/spec/getPriceInfo"
BEIJING_CITY_ID = 110100
MODEL_LIMIT = 3
COMPETITOR_LIMIT = 5


def _get_json(url):
    user_agent = (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    )
    request = Request(url, headers={"User-Agent": user_agent})
    try:
        with urlopen(request, timeout=15) as response:
            payload = json.load(response)
    except (OSError, ValueError, HTTPException) as error:
        print(f"  [WARN] 请求失败: {error}")
        return {}
    return payload if isinstance(payload, dict) else {}


def _normalize_series_name(name):
    return "".join(name.casefold().split()).replace("-", "").replace("－", "")


def _parse_series_card(card):
    tags = card.get("tags") or []
    model_groups = next((tag.get("list") for tag in tags if tag.get("type") == "specs"), None)
    models = (model_groups[0].get("list") or []) if model_groups else []
    competitors = next(
        (tag.get("car_list") for tag in tags if tag.get("type") == "competing"), None
    ) or []
    return {
        "id": str(card["seriesid"]),
        "name": card.get("seriesname") or "",
        "level": card.get("levelname"),
        "min_price": card.get("seriesminprice"),
        "max_price": card.get("seriesmaxprice"),
        "dealer_price": card.get("dealer_minOriginalPrice"),
        "sale_state": card.get("state"),
        "image_url": card.get("pnglogo"),
        "models": [
            {
                "id": str(model["id"]),
                "name": model.get("name") or "未知车型",
                "guide_price": model.get("minprice"),
                "dealer_price": model.get("price"),
            }
            for model in models[:MODEL_LIMIT]
            if model.get("id")
        ],
        "competitors": [
            {
                "id": str(car["seriesId"]),
                "name": car.get("seriesName") or "未知车系",
                "min_price": car.get("minPrice"),
                "max_price": car.get("maxPrice"),
                "image_url": car.get("url"),
            }
            for car in competitors[:COMPETITOR_LIMIT]
            if car.get("seriesId")
        ],
    }


def _match_series_list(cards, series_name):
    target = _normalize_series_name(series_name)
    candidates = [
        candidate
        for card in cards
        if isinstance(card, dict)
        for candidate in (card.get("serieslist") or [])
        if isinstance(candidate, dict) and candidate.get("id") and candidate.get("name")
    ]
    for candidate in candidates:
        if _normalize_series_name(candidate["name"]) == target:
            return candidate

    # 条件 1，简称只匹配到一个车系时可直接使用；有歧义时由用户确认全称。
    matched = {
        str(candidate["id"]): candidate
        for candidate in candidates
        if target and target in _normalize_series_name(candidate["name"])
    }
    if len(matched) == 1:
        return next(iter(matched.values()))
    return None


def find_series(series_name):
    """先找标准车系卡，再从同一份搜索结果中匹配车系列表。"""
    query = quote(json.dumps({"q": series_name}, ensure_ascii=False))
    url = f"{SEARCH_URL}?&pid=90300023&ext={query}"
    print(f"  [API] 车系搜索: {series_name}")
    payload = _get_json(url)
    if not payload:
        payload = _get_json(url)
    items = (payload.get("result") or {}).get("itemlist") or []
    cards = [(item.get("iteminfo") or {}) for item in items]
    for item in cards:
        card = item.get("data")
        if str(item.get("id")) == "144" and isinstance(card, dict) and card.get("seriesid"):
            series = _parse_series_card(card)
            series["name"] = series["name"] or series_name
            return series

    # 条件 2，搜索返回选车列表时复用这份结果，避免再发一次相同请求。
    candidate = _match_series_list([item.get("data") for item in cards], series_name)
    if candidate is None:
        return None
    print(f"  -> 匹配车系: {candidate['name']} (ID: {candidate['id']})")
    return {
        "id": str(candidate["id"]),
        "name": candidate["name"],
        "level": candidate.get("levelname"),
        "min_price": None,
        "max_price": None,
        "dealer_price": candidate.get("dealerprice"),
        "sale_state": candidate.get("state"),
        "image_url": candidate.get("pnglogo"),
        "models": [],
        "competitors": [],
    }


def fetch_series_reviews(series_id):
    print(f"  [API] 车系口碑: seriesId={series_id}")
    query = urlencode({"seriesId": series_id})
    result = _get_json(f"{REVIEWS_URL}?{query}").get("result") or {}

    tag_groups = result.get("structuredlist") or []
    all_tags = next((item.get("Summary") for item in tag_groups if item.get("name") == "全部"), [])
    model_groups = result.get("specgroup") or []
    on_sale = next((group for group in model_groups if group.get("onsell") == 1), {})
    return {
        "score": result.get("seriesAverage"),
        "brand": result.get("brandName"),
        "name": result.get("seriesname"),
        "level": result.get("levelname"),
        "image_url": result.get("pnglogo"),
        "min_price": result.get("minPrice"),
        "max_price": result.get("maxPrice"),
        "tags": [
            {"label": item["Combination"], "count": item.get("Volume", 0)}
            for item in (all_tags or [])
            if item.get("Combination") and item["Combination"] != "全部"
        ][:6],
        "radar": [
            {"label": item.get("typeName") or "", "score": item.get("score", 0)}
            for item in (result.get("seriesScoreList") or [])[:7]
        ],
        "models": [
            {"id": str(model["specid"]), "name": model.get("specname") or "未知车型"}
            for model in (on_sale.get("speclist") or [])[:6]
            if model.get("specid")
        ],
        "comparisons": [
            {"id": str(item["seriesId"]), "name": item.get("seriesName")}
            for item in (result.get("cmpSeriesScore") or [])
            if item.get("seriesId") and str(item["seriesId"]) != str(result.get("seriesid") or series_id)
        ],
    }


def fetch_model_pricing(series_id, model_id):
    print(f"  [API] 车系价格: seriesId={series_id}, specId={model_id}")
    query = urlencode({"seriesid": series_id, "specid": model_id, "cityid": BEIJING_CITY_ID})
    result = _get_json(f"{PRICING_URL}?{query}").get("result") or {}
    prices = result.get("pricelist") or []
    price = next((row for row in prices if row.get("tabid") == "newcar"), prices[0] if prices else {})

    subsidies = result.get("butie") or {}
    factory = subsidies.get("factory") or {}
    labels = factory.get("labels") or []
    if not labels:
        labels = [item.get("name") or item.get("label") for item in (factory.get("items") or [])]
    local = subsidies.get("local") or {}
    return {
        "guide_price": price.get("msrp"),
        "dealer_price": price.get("startprice"),
        "manufacturer_discounts": [str(label) for label in labels[:3] if label],
        "subsidies": [
            f"{item['subtitle']}，至高{item.get('amount', '')}元"
            for item in (local.get("items") or [])[:3]
            if item.get("subtitle")
        ],
    }


def fetch_report_details(series):
    """按车系 ID 补齐口碑、在售车型和价格，保留数据源给出的顺序。"""
    series_id = series["id"]
    pricing = {}
    with ThreadPoolExecutor(max_workers=COMPETITOR_LIMIT) as executor:
        # 第一步，已有车型 ID 时并发查报价；否则等口碑接口返回在售车型 ID。
        reviews_future = executor.submit(fetch_series_reviews, series_id)
        if series["models"]:
            pricing_future = executor.submit(fetch_model_pricing, series_id, series["models"][0]["id"])
            pricing = pricing_future.result()
        reviews = reviews_future.result()

        # 第二步，用口碑中的在售车型和对比车系补齐搜索接口缺失的列表。
        if not series["models"] and reviews["models"]:
            models = reviews["models"][:MODEL_LIMIT]
            prices = executor.map(partial(fetch_model_pricing, series_id), [model["id"] for model in models])
            for model, model_pricing in zip(models, prices):
                if not series["models"]:
                    pricing = model_pricing
                series["models"].append({
                    **model,
                    "guide_price": model_pricing["guide_price"],
                    "dealer_price": model_pricing["dealer_price"],
                })

        if not series["competitors"] and reviews["comparisons"]:
            competitors = reviews["comparisons"][:COMPETITOR_LIMIT]
            details = executor.map(fetch_series_reviews, [car["id"] for car in competitors])
            for car, detail in zip(competitors, details):
                name = car["name"] or detail["name"]
                if name:
                    series["competitors"].append({
                        **car,
                        "name": name,
                        "min_price": detail["min_price"],
                        "max_price": detail["max_price"],
                        "image_url": detail["image_url"],
                    })

    # 第三步，搜索数据优先，口碑和价格接口只补齐缺项。
    for key in ("level", "image_url"):
        series[key] = series[key] or reviews[key]
    for key in ("min_price", "max_price"):
        if series[key] is None:
            series[key] = reviews[key]
    if series["dealer_price"] is None:
        series["dealer_price"] = pricing.get("dealer_price")
    return reviews, pricing
