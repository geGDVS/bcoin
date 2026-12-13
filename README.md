# BBcoin API 手册

本文档面向需要集成 BBcoin 服务的第三方开发者。接口行为以当前 Worker 实现为准。

## 基本信息

- 当前 API 地址：`https://bcoin.blaze-awa.workers.dev`
- 请求和响应均使用 UTF-8 JSON；POST 请求请设置 `Content-Type: application/json`。
- 成功响应格式：`{"success":true,"data":{...}}`。
- 错误响应格式：`{"success":false,"error":"错误说明"}`。HTTP 状态码同时表示结果。
- 服务端允许跨域请求（CORS）；支持 `GET`、`POST`、`OPTIONS`，允许 `Authorization` 和 `Content-Type` 请求头。
- 本地 Wrangler 开发地址通常为 `http://localhost:8787`。部署地址或本地端口不同时，请相应替换 Base URL。

示例中的完整 URL 可用 `BASE_URL + path` 组成。请勿在客户端硬编码管理密码。

## 货币精度

BB 币支持最多 8 位小数，最小单位为 `0.00000001 BB`。涉及金额的请求建议以十进制字符串提交，避免客户端浮点数精度损失；金额响应字段均为保留 8 位小数的字符串，例如 `"12.34000000"`。利息按完整天数计算，并向下取整至最小单位。旧账户、贷款和红包数据会在首次读取时从整数 BB 自动迁移，旧余额数值保持不变。

## 认证

普通账户通过 `/api/auth/login` 登录。成功后使用返回的 `token` 调用受保护接口：

```http
Authorization: Bearer <token>
```

令牌为服务端签名的 Bearer token，有效期 24 小时；过期后需重新登录。不要将 token 写入公开日志或分享给他人。

中央银行接口要求登录中央银行账户；管理接口不使用 Bearer token，而是在每次 JSON 请求体中传入 `password`，由服务端的 `ADMIN_PASSWORD` 配置校验。管理密码仅应在可信的服务端环境使用，并且只能通过 HTTPS 发送。

## 接口目录

### 认证与公开数据

#### 注册

`POST /api/auth/register`，无需认证。

```json
{"username":"Alice","password":"your-password","trip":"ABC123"}
```

- `username`：非空字符串，最多 32 个字符。
- `password`：非空字符串。
- `trip`：6 位字母、数字、`+` 或 `/`。
- 注册成功获得 100 BB 币。用户名或 Trip 已占用时返回 `409`；央行保留的账户标识不可注册。

成功数据：`{"message":"注册成功，已赠送100 BB币体验金！"}`。

#### 登录

`POST /api/auth/login`，无需认证。

```json
{"trip":"ABC123","password":"your-password"}
```

成功数据包含 `token` 和 `message`。Trip 不存在或密码错误返回 `401`。

#### 查看公开操作日志

`GET /api/public/logs`，无需认证。

成功数据：`{"logs":[{"text":"...","time":"...","trip":"..."}]}`。单条日志可能没有 `trip` 字段；服务端最多保留 50 条。

#### 财富榜

`GET /api/leaderboard`，无需认证。

成功数据：`{"leaderboard":[{"username":"Alice","trip":"ABC123","points":"100.00000000"}]}`。按余额降序，最多返回 50 个非央行账户。

### 用户账户

#### 查询账户和银行信息

`GET /api/user/points`，需要用户认证。

成功数据字段：`username`、`trip`、`points`、`last_sign_in`、`isBank`、`savings`、`bank_loan`、`deposit_rate`、`loan_rate`、`server_time`。`points`、存款金额和贷款金额均为 8 位小数的十进制字符串。无存款或央行贷款时，相应字段为 `null`；利率是每日利率的小数值，`server_time` 为 Unix 毫秒时间戳。

#### 每日签到

`POST /api/user/signin`，需要普通用户认证，无请求字段。

成功数据：`{"message":"签到成功","reward_points":"20.00000000"}`。每天按 UTC 日期最多签到一次，奖励 20 BB 币。重复签到返回 `400`。

### P2P 借贷

#### 申请借款

`POST /api/loan/apply`，需要普通用户认证。

```json
{"lender_trip":"XYZ789","amount":"50.12500000"}
```

- `lender_trip`：放贷人的 Trip，不能是本人或央行。
- `amount`：正数，最多 8 位小数，单位 BB 币。

成功后创建 `PENDING` 申请，数据为 `{"message":"申请成功"}`。申请本身不会立即改变余额。

#### 查询与本人相关的借贷记录

`GET /api/loan/list`，需要用户认证。

成功数据：`{"loans":[...]}`。返回当前用户作为借款人或放贷人的记录，记录包含 `id`、`borrower`、`lender`、`amount`、`status`、`created_at` 等字段。

#### 审核借款申请

`POST /api/loan/audit`，需要普通用户认证，且必须是该申请的放贷人。

```json
{"loan_id":"loan_<id>","action":"APPROVE"}
```

`action` 为 `APPROVE` 或 `REJECT`。批准时从放贷人余额转给借款人；放贷人余额不足返回 `400`。成功数据：`{"message":"处理成功"}`。

#### 偿还 P2P 借款

`POST /api/loan/repay`，需要普通用户认证。

```json
{"loan_id":"loan_<id>"}
```

仅借款人可偿还状态为 `APPROVED` 的 P2P 贷款。偿还本金后转给放贷人并将状态改为 `REPAID`。P2P 贷款不计利息；央行贷款请使用银行还款接口。

#### 删除已还清的借贷记录

`POST /api/loan/delete`，需要普通用户认证。

```json
{"loan_id":"loan_<id>"}
```

仅记录中的借款人或放贷人可以删除已还清（`REPAID`）的 P2P 或央行借贷记录。待处理或未还清记录不可删除。删除后不会调整任何账户余额，且无法恢复；成功数据：`{"message":"已删除借贷记录"}`。

### 游戏与红包

#### 猜单双

`POST /api/game/dice`，需要普通用户认证。

```json
{"betAmount":"10.12500000","choice":"EVEN"}
```

- `betAmount`：正数，最多 8 位小数，不能超过账户余额。
- `choice`：`EVEN` 或 `ODD`。

成功数据包含 `win`、`diceResult`（1 至 6）、`resultText`、`delta` 和 `current_points`。输赢金额均等于下注金额。若央行余额不足以兑付，返回 `400`。

#### 创建红包

`POST /api/redpacket/create`，需要普通用户认证。

```json
{"totalAmount":"100.12500000","count":5}
```

`totalAmount` 为正数且最多 8 位小数；`count` 为正安全整数，红包个数不得超过总金额对应的最小货币单位数，余额必须足够。创建后立即扣除总额。成功数据包含 `message` 和 8 位小数的 `current_points`。

#### 查看红包列表

`GET /api/redpacket/list`，无需认证。

成功数据：`{"packets":[{"id":"pkg_<id>","creator":"Alice","totalAmount":"100.12500000","initialCount":5,"leftCount":3,"claimed":[...]}]}`。列表会包含已结束红包（最多保留 20 个），`claimed` 含领取者及 8 位小数的领取金额。

#### 领取红包

`POST /api/redpacket/claim`，需要普通用户认证。

```json
{"packet_id":"pkg_<id>"}
```

每个用户对同一个红包最多领取一次。成功数据：`{"message":"恭喜","amount":"20.02500000"}`。红包不存在、已领完或该用户已领取时返回 `400`。

### 中央银行

银行服务接口使用普通账户认证；银行管理接口要求以中央银行账户登录。中央银行账户的 Trip 为 `BANK01`。银行账户不能执行存款、取款、借款、还款等普通用户操作。

#### 查询银行状态

`GET /api/bank/status`，需要央行账户认证。

成功数据包含 `bankBalance`、`depositRate`、`loanRate`、`depositors` 和 `bankLoans`。只列出已批准的央行贷款。

#### 存款

`POST /api/bank/deposit`，需要普通用户认证。

```json
{"amount":"100.12500000"}
```

`amount` 为正数且最多 8 位小数。存款每日按当前存款日利率计息；如已有存款，本次操作会先结算旧存款本息，再开启一笔新存款。成功数据包含 `message`。

#### 取款

`POST /api/bank/withdraw`，需要普通用户认证，无请求字段。

取回本金及已计利息，利息按完整天数计算并向下取整至 `0.00000001 BB`。央行可用余额不足时返回 `503`。

#### 申请央行贷款

`POST /api/bank/borrow`，需要普通用户认证。

```json
{"amount":"500.12500000"}
```

借款金额大于 0 且不超过 1000 BB，最多 8 位小数；每个用户同一时间只能有一笔未偿还的央行贷款。利率在借款时固定记录，成功数据包含 `message`。

#### 偿还央行贷款

`POST /api/bank/repay`，需要普通用户认证，无请求字段。

按贷款时记录的每日利率及完整天数计算本息，利息向下取整至 `0.00000001 BB`；余额不足返回 `400`。

#### 央行转账或收回余额

`POST /api/bank/transfer`，需要央行账户认证。

```json
{"trip":"ABC123","amount":"100.12500000"}
```

`amount` 为非零金额且最多 8 位小数：正数向目标用户发放 BB 币，负数从目标用户收回 BB 币。目标用户 Trip 不存在返回 `404`；央行或目标用户余额不足返回 `400`。

#### 设置利率

`POST /api/bank/setrates`，需要央行账户认证。

```json
{"deposit_rate":0.0005,"loan_rate":0.001}
```

至少提供一个字段。两个字段均可单独设置，数值范围为 0 至 1（含），代表每日利率；此设置影响后续存款计息以及新发放的央行贷款。

#### 强制清除央行贷款记录

`POST /api/bank/force_clear`，需要央行账户认证。

```json
{"trip":"ABC123"}
```

移除该用户未偿还的央行贷款记录，但不调整用户或央行余额。此操作用于管理异常账目，请谨慎使用。

### 管理接口

以下接口均为 `POST`，要求服务端配置 `ADMIN_PASSWORD`，且 JSON 请求体必须包含正确的 `password`。

#### 列出用户

`POST /admin/users`

```json
{"password":"<admin-password>"}
```

成功数据：`{"users":[{"username":"Alice","trip":"ABC123","points":"100.00000000"}]}`。

#### 设置用户余额

`POST /admin/setpoints`

```json
{"password":"<admin-password>","trip":"ABC123","points":"200.12500000"}
```

`points` 为非负金额且最多 8 位小数。Trip 不存在返回 `404`。

#### 删除用户

`POST /admin/deleteuser`

```json
{"password":"<admin-password>","trip":"ABC123"}
```

删除对应用户账户；找不到用户返回 `404`。

#### 清空操作日志

`POST /admin/clearlogs`

```json
{"password":"<admin-password>"}
```

#### 重置整个系统

`POST /admin/resetall`

```json
{"password":"<admin-password>","confirm":"YES_DELETE_EVERYTHING"}
```

删除 KV 中全部数据并清空用户数据库，无法撤销。必须提供精确的确认字符串。

## 错误处理

| HTTP 状态码 | 含义 |
| --- | --- |
| `400` | 请求参数无效、余额不足或当前状态不允许操作 |
| `401` | 用户未登录、token 无效/过期，或登录凭据无效 |
| `403` | 权限不足、管理密码错误或禁止的操作 |
| `404` | 接口、用户或目标资源不存在 |
| `409` | 注册用户名或 Trip 已被占用 |
| `500` | 服务端错误或服务配置缺失 |
| `503` | 服务依赖未配置，或银行暂时无法兑付存款 |

调用方应同时检查 HTTP 状态码和 JSON 中的 `success` 字段；错误消息用于诊断，不建议依赖其具体中文文本进行程序分支判断。