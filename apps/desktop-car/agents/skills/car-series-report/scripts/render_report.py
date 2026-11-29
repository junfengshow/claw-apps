"""将车系数据渲染为汽车之家 HTML 报告。"""

import math
import re
from datetime import date
from html import escape
from pathlib import Path
from urllib.parse import quote, urlsplit

TEMPLATE_PATH = Path(__file__).resolve().parent.parent / "templates" / "car-series-report.html"
PLACEHOLDER = re.compile(r"\{\{([A-Z_]+)\}\}")
SALE_STATUS = {
    "0": ("not-sale", "未售"),
    "10": ("coming-soon", "待售"),
    "20": ("on-sale", "在售"),
    "30": ("on-sale", "在售"),
    "40": ("off-sale", "停售"),
}


def _number(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _price_in_ten_thousands(value):
    number = _number(value)
    return round(number / 10_000, 2) if number is not None and number > 0 else None


def _format_price(value, suffix="万"):
    amount = _price_in_ten_thousands(value)
    return f"{amount:.2f}{suffix}" if amount is not None else "暂无报价"


def _format_price_range(minimum, maximum):
    low = _price_in_ten_thousands(minimum)
    high = _price_in_ten_thousands(maximum)
    if low is None:
        return "暂无报价"
    if high is None or low == high:
        return f"{low:.2f}万"
    return f"{low:.2f}-{high:.2f}万"


def _image_source(url):
    if not url:
        return ""
    try:
        parsed = urlsplit(url)
    except ValueError:
        return ""
    return escape(url) if parsed.scheme in ("http", "https") and parsed.netloc else ""


def _review_rating(score):
    if score >= 4.5:
        return "表现出色", "★★★★★"
    if score >= 4.0:
        return "表现良好", "★★★★☆"
    if score >= 3.5:
        return "表现尚可", "★★★☆☆"
    return "表现尚可", "★★☆☆☆"


def _summarize_series(name, level, price_range, status, rating):
    parts = [f"{name}是一款{level}" if level else name]
    if price_range != "暂无报价":
        parts.append(f"指导价{price_range}")
    if status:
        parts.append(f"目前{status}状态")
    if rating:
        parts.append(f"综合口碑{rating}")
    return "，".join(parts) + "。"


def _summarize_reviews(name, score, rating, tags):
    if score is None:
        return f"<strong>{name}</strong>暂无综合口碑分。"
    labels = "、".join(escape(tag["label"]) for tag in tags[:3])
    tags_summary = f"常见评价包括{labels}。" if labels else ""
    return f"<strong>{name}</strong>的汽车之家口碑<strong>{rating}</strong>，综合评分为<strong>{score:.2f}</strong>分。{tags_summary}"


def _render_radar_chart(dimensions):
    dimensions = [(item["label"], _number(item["score"])) for item in dimensions]
    dimensions = [(label, value) for label, value in dimensions if value is not None and 0 <= value <= 5]
    if len(dimensions) < 3:
        return '<div style="padding:40px;color:var(--text-light);text-align:center;">暂无雷达数据</div>'

    center_x, center_y, max_radius = 150, 140, 100

    # 第一维从顶部开始，其他维度沿顺时针均匀排列。
    def radial_point(radius, axis):
        angle = -math.pi / 2 + axis * 2 * math.pi / len(dimensions)
        return round(center_x + radius * math.cos(angle), 1), round(center_y + radius * math.sin(angle), 1)

    def polygon_points(points):
        return " ".join(f"{x},{y}" for x, y in points)

    grid = []
    for radius in range(20, max_radius + 1, 20):
        points = polygon_points(radial_point(radius, axis) for axis in range(len(dimensions)))
        grid.append(f'<polygon points="{points}" fill="none" stroke="#e8eaed" stroke-width="1"/>')

    axes = []
    dots = []
    labels = []
    scores = []
    data_points = []
    for axis, (label, value) in enumerate(dimensions):
        x, y = radial_point(max_radius, axis)
        axes.append(f'<line x1="{center_x}" y1="{center_y}" x2="{x}" y2="{y}" stroke="#e8eaed" stroke-width="1"/>')

        radius = value / 5 * max_radius
        x, y = radial_point(radius, axis)
        data_points.append((x, y))
        dots.append(f'<circle cx="{x}" cy="{y}" r="3.5" fill="#1a73e8"/>')

        # 维度标签放在轴线外侧，分数向图心偏移，避免覆盖量值点。
        x, y = radial_point(max_radius + 18, axis)
        labels.append(
            f'<text x="{x}" y="{y}" text-anchor="middle" dominant-baseline="middle" '
            f'font-size="12" fill="#5f6368" font-family="PingFang SC,Microsoft YaHei,sans-serif">'
            f'{escape(label)}</text>'
        )
        x, y = radial_point(max(8, radius - 12), axis)
        scores.append(
            f'<text x="{x}" y="{y}" text-anchor="middle" dominant-baseline="middle" '
            f'font-size="11" fill="#1a73e8" font-weight="600">{value:.2f}</text>'
        )

    points = polygon_points(data_points)
    shape = f'<polygon points="{points}" fill="rgba(26,115,232,0.12)" stroke="#1a73e8" stroke-width="1.5" stroke-linejoin="round"/>'
    contents = "\n  ".join([*grid, *axes, shape, *dots, *labels, *scores])
    return f'<svg viewBox="0 0 300 300" width="300" height="300" xmlns="http://www.w3.org/2000/svg">\n  {contents}\n</svg>'


def _render_model_rows(models):
    if not models:
        return '<div style="padding:20px;text-align:center;color:var(--text-light);">暂无车型数据</div>'

    rows = []
    for model in models:
        model_id = quote(model["id"], safe="")
        name = escape(model["name"])
        guide_price = _format_price(model["guide_price"])
        dealer_price = _format_price(model["dealer_price"])
        rows.append(
            '<div class="model-item">'
            f'<div class="model-name">{name}</div>'
            f'<div class="model-price-col"><div class="model-price-val">{guide_price}</div></div>'
            f'<div class="model-price-col"><div class="model-price-val dealer">{dealer_price}</div></div>'
            f'<a href="https://www.autohome.com.cn/spec/{model_id}#pvareaid=6885686" '
            'target="_blank" rel="noopener noreferrer" '
            'style="font-size:12px;color:var(--primary);text-decoration:none;white-space:nowrap;">详情&#8250;</a>'
            '</div>'
        )
    return "\n".join(rows)


def _render_review_tags(tags):
    if not tags:
        return '<span style="color:var(--text-light);font-size:13px;">暂无用户评价</span>'

    items = []
    for tag in tags:
        count = tag["count"]
        count_label = f'<span class="review-tag-count">{escape(str(count))}人评</span>' if count else ""
        items.append(f'<span class="review-tag-item">{escape(tag["label"])}{count_label}</span>')
    return "\n".join(items)


def _render_discount_tags(items, css_class):
    if not items:
        return '<span style="color:var(--text-light);font-size:13px;">暂无</span>'
    return "\n".join(f'<span class="discount-tag {css_class}">{escape(item)}</span>' for item in items)


def _render_competitors(competitors):
    if len(competitors) < 2:
        return ""

    rows = []
    for rank, car in enumerate(competitors, 1):
        series_id = quote(car["id"], safe="")
        name = escape(car["name"])
        image = _image_source(car["image_url"])
        price = _format_price_range(car["min_price"], car["max_price"])
        highlight = " top3" if rank <= 3 else ""
        rows.append(
            f'<a class="competitor-item" href="https://www.autohome.com.cn/{series_id}#pvareaid=6885686" '
            'target="_blank" rel="noopener noreferrer">'
            f'<span class="competitor-rank{highlight}">{rank}</span>'
            f'<img class="competitor-img" src="{image}" alt="{name}" '
            'onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'flex\';">'
            '<div class="competitor-img-placeholder">暂无图片</div>'
            f'<div style="flex:1;"><div class="competitor-name">{name}</div></div>'
            f'<div class="competitor-price">{price}</div>'
            '<span class="competitor-arrow">&#8250;</span></a>'
        )
    rows_html = "\n".join(rows)
    return f"""<div class="section">
    <div class="section-header">
      <div class="section-title"><span class="icon" style="background:#f3e5f5;color:#9c27b0;">&#x1F3C6;</span>同级竞品车</div>
    </div>
    <div class="competitor-list">
      {rows_html}
    </div>
  </div>"""


def render_car_series_report(series, reviews, pricing):
    series_id = quote(series["id"], safe="")
    name = escape(series["name"])
    level = escape(series["level"] or "")
    status_class, status = SALE_STATUS.get(str(series["sale_state"]), ("", ""))
    status_badge = f'<span class="sale-status {status_class}">{status}</span>' if status else ""
    price_range = _format_price_range(series["min_price"], series["max_price"])
    score = _number(reviews["score"])
    rating, stars = _review_rating(score) if score is not None else ("", "")
    promo_link = ""
    if status_class == "on-sale" and series["models"]:
        model_id = quote(series["models"][0]["id"], safe="")
        promo_link = (
            '<a class="section-link" '
            f'href="https://www.autohome.com.cn/cars/startingprice/{series_id}-{model_id}.html/#pvareaid=6885686" '
            'target="_blank" rel="noopener noreferrer">查看完整优惠信息</a>'
        )

    fields = {
        "SERIES_ID": series_id,
        "SERIES_NAME": name,
        "SERIES_IMAGE": _image_source(series["image_url"]),
        "SALE_STATUS": status_badge,
        "INFO_SUMMARY": _summarize_series(name, level, price_range, status, rating),
        "BRAND": escape(reviews["brand"] or "暂无"),
        "PRICE_RANGE": price_range,
        "LEVEL_NAME": level or "暂无",
        "KOUBEI_SCORE": f"{score:.2f}" if score is not None else "暂无",
        "MODEL_ROWS": _render_model_rows(series["models"]),
        "REVIEW_SUMMARY": _summarize_reviews(name, score, rating, reviews["tags"]),
        "STARS_DISPLAY": stars,
        "REVIEW_TAGS": _render_review_tags(reviews["tags"]),
        "RADAR_SVG": _render_radar_chart(reviews["radar"]),
        "PROMO_LINK": promo_link,
        "DEALER_PRICE": _format_price(series["dealer_price"], "万起"),
        "MANUFACTURER_DISCOUNTS": _render_discount_tags(pricing.get("manufacturer_discounts", []), "manufacturer"),
        "NATIONAL_SUBSIDIES": _render_discount_tags(pricing.get("subsidies", []), "national"),
        "COMPETITOR_SECTION": _render_competitors(series["competitors"]),
        "REPORT_DATE": date.today().isoformat(),
    }
    # 只在模板原文里填充占位符，避免把外部字段里的同形文本再次当作占位符处理。
    return PLACEHOLDER.sub(lambda match: fields[match.group(1)], TEMPLATE_PATH.read_text(encoding="utf-8"))
