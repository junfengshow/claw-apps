---
name: car-series-report
description: 从汽车之家查询指定车系的在售车型、口碑、北京经销商参考报价和竞品，生成 HTML 报告。
---

# 汽车之家车系解读报告

1. **确认车系。** 从用户问题里提取车系名，去掉年款和配置。用户只给预算或用途时，先确认想看的车系。
2. **运行脚本。** 把 `{baseDir}` 换成本技能目录。每次生成使用独立的文件名。车系名作为单个参数传入，按当前 shell 的规则引用。

   ```sh
   python3 -B "{baseDir}/scripts/generate_car_series_report.py" --output "reports/cx5-示例.html" -- "马自达CX-5"
   ```

   Windows 可用 `py -3 -B`。脚本只依赖 Python 3 标准库。 [接口说明](references/autohome-api.md)

3. **按结果交付。** 成功时给出脚本返回的文件路径，并注明经销商报价为北京参考价。`SERIES_NOT_FOUND` 时请用户核对车系全称。`DATA_INSUFFICIENT` 时说明资料不足，按需提供一般介绍。命令出错时说明实际问题，确认文件存在后再交付。
