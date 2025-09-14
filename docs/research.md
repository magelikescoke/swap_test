# swap 调研文档

## 需求分析

### 功能需求

- 可用网络列表 chain
- 币种列表 token
- 询价（币种之间的转换，各个渠道商的报价和 fee，获取最优解）
- 构建交易

### 简单流程梳理

#### 可用网络列表

经过调研 openocean 文档和查询类似 dex 比如 1inch 的 api 文档未发现有 api 可以调用，只在文档上列出。考虑应该设计后台配置渠道商和渠道商支持的 chain，如果更新不频繁可先简单写在代码配置里。

#### 币种列表

通过渠道商 Get TokenList 获取，其中有价格信息，更新频率高。

#### 询价

通过调用 Get GasPrice
和 token info 中的 usd 自主计算？
通过聚合支持当前 chain 所有渠道的结果

#### 构建交易

生成订单
调用 swap 接口，获取交易信息
send transaction (mock)
修改订单状态

## 疑问

- ✅ Q：openocean 上的 swap 相关 api，param 都有:chain，如果币种是不同的 chain 进行 swap，该如何操作？A： 应该是不支持，onekey 上强制选相同 chain
- Q：slippage 不太理解是什么意思，目前理解为用户对于实际交易关于预期交易（估价？）的价格差值比例。为什么在 Quote 接口要传递这个值？
- Q：每次询价不应该都调用 Quote 接口吧，是否可以通过 token 的信息和 gas 计算出估价，在真正构建交易时再去调用 Quote 获取更准确的值？
- Q：Get Dexes List 接口的作用是什么？当前设计没有用到

## 参考文档

- [openocean swap api guide](https://apis.openocean.finance/developer/apis/swap-api/guide)
- [1lich swap api](https://portal.1inch.dev/documentation/apis/swap/introduction)
