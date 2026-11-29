# 工具调用

OpenClaw 会为 MCP 工具加上服务器名前缀。服务注册为 `sijia-car` 时，查找 `sijia-car__diagnose_fault` 和 `sijia-car__recommend_repair_garages`。具体字段以工具声明为准。工具不可用、报错或超时时，如实说明，可以继续给安全处置和需要向技师确认的事项。

## 故障诊断（`diagnose_fault`）

- `symptoms` 保留用户描述症状的原话和细节。车型、年款、里程等放入 `context`。用户明确提到的故障灯可传入 `fault_lights`，例如 `[{"name":"胎压警告灯","color":"amber"}]`。颜色未知时省略。
- 同一轮调用一次。返回 JSON 字符串时解析现有结果。不要把内部字段名和原始响应直接交给用户。

## 维修厂推荐（`recommend_repair_garages`）

- 传成对的 `latitude`、`longitude`，或同时传 `address`、`city`。只有模糊位置时先追问。
- `keywords` 可传用户明确提到的项目。查询依据是位置，服务能力和车型适配需向门店核实。默认取 5 个候选，按维修厂推荐规则过滤后再展示。

## 车系报告

按 `car-series-report` 的说明运行脚本，使用脚本返回的路径交付 HTML。
