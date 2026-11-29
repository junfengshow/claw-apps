#!/usr/bin/env python3
"""从命令行查询指定车系并生成 HTML 报告。"""

import argparse
from pathlib import Path

from autohome import fetch_report_details, find_series
from render_report import render_car_series_report


def main():
    parser = argparse.ArgumentParser(description="生成指定车系的汽车之家解读报告")
    parser.add_argument("series_name", help="车系名，不含年款或配置")
    parser.add_argument("--output", type=Path, default=Path("car_report.html"), help="HTML 输出路径")
    args = parser.parse_args()
    series_name = args.series_name.strip()
    if not series_name:
        parser.error("请输入车系名称。")

    # 第一步，确认搜索结果和车系 ID，再查该车系的口碑与报价。
    series = find_series(series_name)
    if series is None:
        print("[SERIES_NOT_FOUND] 未能识别车系，请核对车系全称。")
        return 1
    reviews, pricing = fetch_report_details(series)

    # 条件 1，口碑和报价都缺失时保留原来的错误标记，由 Skill 提供文字兜底。
    has_reviews = reviews["score"] or reviews["tags"] or reviews["radar"]
    has_pricing = (
        series["dealer_price"]
        or series["min_price"]
        or pricing.get("guide_price")
        or pricing.get("manufacturer_discounts")
        or pricing.get("subsidies")
        or any(model["guide_price"] or model["dealer_price"] for model in series["models"])
    )
    if not has_reviews and not has_pricing:
        print("[DATA_INSUFFICIENT] 当前车系缺少口碑和报价数据。")
        return 2

    # 第二步，数据充足时渲染报告，文件写入成功后才输出交付路径。
    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(render_car_series_report(series, reviews, pricing), encoding="utf-8")
    print(f"报告已保存: {output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
