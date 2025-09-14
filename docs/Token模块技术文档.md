# Token模块技术文档

## 概述
Token模块是交易系统的核心模块，负责代币信息管理、交易报价获取和交易执行。该模块实现了完整的DEX聚合功能，支持多链、多渠道商的代币交易。

## 1. 模块架构

### 1.1 核心组件
- **TokenController**: 处理HTTP请求，提供RESTful API
- **TokenService**: 业务逻辑实现，包括代币管理、报价和交易
- **TokenEntity**: 代币数据模型定义
- **TokenDTO**: 数据传输对象定义

### 1.2 依赖关系
```
TokenController
    └── TokenService
        ├── DexService (DEX聚合服务)
        ├── RedisService (缓存服务)
        ├── RedisLockService (分布式锁)
        ├── SwapTransactionService (交易记录)
        └── TokenModel (数据模型)
```

## 2. API接口设计

### 2.1 获取代币列表
**接口：** `GET /token/`
**功能：** 获取支持的代币列表

**请求参数：**
```typescript
{
  chainId?: number;    // 链ID（可选）
  cursor?: string;     // 分页游标
  limit?: number;      // 每页数量，默认20
}
```

**响应格式：**
```typescript
{
  tokens: TokenInfoDto[];  // 代币列表
  chainId?: number;        // 链ID
  cursor?: string;         // 下一页游标
}
```

### 2.2 获取交易报价
**接口：** `GET /token/quote`
**功能：** 获取代币交易报价

**请求参数：**
```typescript
{
  chainId: number;           // 链ID（必填）
  inTokenCode: string;       // 输入代币代码
  outTokenCode: string;      // 输出代币代码
  amountDecimals: string;    // 交易数量（含精度）
  slippage?: string;         // 滑点设置
}
```

**响应格式：**
```typescript
{
  quotes: AggregatedQuote[]; // 聚合报价列表
  chainId: number;           // 链ID
  cursor?: string;           // 分页游标
}
```

### 2.3 执行交易
**接口：** `POST /token/swap`
**功能：** 执行代币交易

**请求参数：**
```typescript
{
  chainId: number;          // 链ID
  provider: string;         // 渠道商名称
  inTokenCode: string;      // 输入代币代码
  outTokenCode: string;     // 输出代币代码
  amountDecimals: string;   // 交易数量
  slippage?: string;        // 滑点设置
}
```

## 3. 核心功能实现

### 3.1 代币列表管理

#### 3.1.1 数据获取流程
1. **缓存检查**: 首先检查Redis缓存
2. **分布式锁**: 使用Redis锁避免并发请求
3. **聚合获取**: 从多个DEX渠道商获取代币信息
4. **数据合并**: 按地址去重，合并多链信息
5. **异步存储**: 后台异步保存到MongoDB
6. **缓存更新**: 更新Redis缓存（TTL: 25秒）

#### 3.1.2 并发控制
```typescript
await Bluebird.map(providerInfo.supportedChains, async supportedChainId => {
  // 获取代币信息
}, { concurrency: 10 }) // 限制并发数为10
```

#### 3.1.3 数据持久化策略
- 使用批量写入（bulkWrite）提升性能
- 实现upsert逻辑，避免重复数据
- 定期清理过期数据（30秒未更新）

### 3.2 交易报价系统

#### 3.2.1 报价聚合流程
1. **代币地址解析**: 将代币code转换为链上地址
2. **多渠道请求**: 并行请求所有支持的DEX
3. **价格排序**: 按输出金额降序排列
4. **结果缓存**: 缓存30秒，减少API调用

#### 3.2.2 缓存策略
```typescript
const cacheKey = `quote:${chainId}:${inToken}:${outToken}:${amount}:${slippage}`;
// 缓存键包含所有查询参数，确保准确性
```

#### 3.2.3 最优价格选择
- 自动选择输出金额最大的报价
- 考虑Gas费用的综合成本
- 支持自定义滑点设置

### 3.3 交易执行系统

#### 3.3.1 交易流程
1. **地址解析**: 获取代币合约地址
2. **Gas价格获取**: 从指定渠道商获取当前Gas价格
3. **账户获取**: 获取用户钱包地址（当前为Mock实现）
4. **交易记录创建**: 在数据库创建交易记录
5. **余额检查**: 验证账户余额（Mock实现，90%成功率）
6. **交易执行**: 调用DEX接口执行交易
7. **状态更新**: 更新交易状态和结果

#### 3.3.2 交易状态管理
```typescript
enum TransactionStatus {
  PENDING = 'pending',       // 待处理
  PROCESSING = 'processing', // 处理中
  COMPLETED = 'completed',   // 已完成
  FAILED = 'failed'         // 失败
}
```

## 4. 数据模型设计

### 4.1 Token实体
```typescript
interface Token {
  code?: string;        // 代币代码（如ETH、USDT）
  name: string;         // 代币名称
  icon?: string;        // 图标URL
  chains: [{
    chainId: number;    // 链ID
    address: string;    // 合约地址
    decimals: number;   // 精度
    provider: string;   // 数据来源
    lastUpdated: Date;  // 更新时间
  }];
  usd?: string;         // USD价格
  isActive: boolean;    // 是否启用
}
```

### 4.2 交易记录
```typescript
interface SwapTransaction {
  userId: string;           // 用户ID
  chainId: number;          // 链ID
  provider: string;         // 渠道商
  inTokenCode: string;      // 输入代币
  inTokenAddress: string;   // 输入代币地址
  outTokenCode: string;     // 输出代币
  outTokenAddress: string;  // 输出代币地址
  amountIn: string;         // 输入数量
  amountOut?: string;       // 输出数量
  slippage: number;         // 滑点
  gasPriceDecimals: string; // Gas价格
  estimatedGas?: string;    // 预估Gas
  status: TransactionStatus; // 交易状态
  errorMessage?: string;    // 错误信息
  userAccount: string;      // 用户账户
  balanceChecked: boolean;  // 余额检查标记
  executedAt?: Date;        // 执行时间
  completedAt?: Date;       // 完成时间
}
```

#
## 总结
Token模块作为交易系统的核心，实现了完整的代币管理和交易功能。通过合理的缓存策略、并发控制和错误处理，确保了系统的高性能和高可用性。模块化的设计也为未来的扩展提供了良好的基础。
