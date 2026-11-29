# 汽车之家接口

脚本使用汽车之家的公开页面接口。查询与字段归一化位于 [autohome.py](../scripts/autohome.py)，HTML 结构位于 [车系报告模板](../templates/car-series-report.html)。

## 请求

| 接口     | 地址                                                             | 参数                                                    |
| -------- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| 车系搜索 | `https://sou.api.autohome.com.cn/v1/search`                      | `pid=90300023`，`ext` 为包含 `q` 车系名的 JSON          |
| 车系口碑 | `https://koubeiipv6.app.autohome.com.cn/pc/series/list`          | `seriesId`                                              |
| 车型价格 | `https://www.autohome.com.cn/web-main/car/web/spec/getPriceInfo` | `seriesid`、`specid` 和固定的北京城市码 `cityid=110100` |

## 取数顺序

1. **确认车系 ID。** 优先使用 `result.itemlist` 中 `iteminfo.id=144` 的车系卡。若返回选车列表，从同一份响应的 `iteminfo.data.serieslist` 匹配全称或唯一匹配的简称。
2. **获取口碑和报价。** 已有车型 ID 时并行请求。口碑取 `seriesAverage`、`structuredlist`、`seriesScoreList`。报价优先取 `pricelist` 中的新车记录，优惠和补贴来自 `butie.factory` 和 `butie.local`。
3. **补齐列表。** 搜索未提供车型时，从口碑的 `specgroup` 取前 3 个在售版本并查价。未提供竞品时，从 `cmpSeriesScore` 取前 5 个其他车系并补齐价格和图片。保留来源顺序。

价格原始单位是元，报告以万元呈现。北京经销商报价和补贴字段属于查询时的参考数据，实际价格、条件以当地门店和官方发布为准。
