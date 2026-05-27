# ArtConsentNFT

## 概述

`ArtConsentNFT` 是创作者版权保护作品登记的 NFT 合约，
将"铸造权利证凭证"与"AI 训练同意/拒绝声明"在同一笔交易内原子完成，
并支持事后动态变更同意，每次变更记入事件时序日志。

---

### 1. 原子登记（Atomic Registration）

```
registerWork(workHash, perceptualHash, consent, uri)
  └─ _safeMint()      ← NFT 发行
  └─ works[id] = ...  ← 确权元数据写入
  └─ consentOf[id]    ← AI 训练同意写入
  └─ emit WorkRegistered
```

**为什么不拆成两个合约/两步交易？**

| 两步方案 | 原子方案 |
|---|---|
| 有状态冗余风险（mint 成功但 consent 失败） | 全成功或全回滚，无中间状态 |
| Gas 消耗 × 2 | 单次交易，Gas 最优 |
| 逻辑分散在两合约之间 | 单合约，逻辑内聚 |

---

### 2. 动态同意（Dynamic Consent）

```
setConsent(tokenId, newConsent)
  └─ require(ownerOf == msg.sender)
  └─ consentOf[tokenId] = newConsent
  └─ emit ConsentUpdated(tokenId, old, new)
```

- **可撤回**：`Allow → Deny` 对应"我撤回对 AI 训练的授权"
- **可恢复**：`Deny → Allow` 对应"我重新授权"
- **变更留痕**：每次 `ConsentUpdated` 事件都带有旧状态和新状态，
  在链上形成**时序变更日志**，可作为法律证据

这呼应了 GDPR 等个人信息保护法对"同意可撤回权"的要求。

---

### 3. 数据结构设计

| 字段 | 类型 | 作用 |
|---|---|---|
| `workHash` | `bytes32` | SHA-256 哈希，文件级别的完整性证明 |
| `perceptualHash` | `bytes32` | 感知哈希（pHash/dHash），即使图像被微调也能识别同源性 |
| `creator` | `address` | 原创者地址，登记后**不可更改**，构成链上身份证明 |
| `timestamp` | `uint256` | `block.timestamp`，提供**时间戳公证**（先登记者占优） |
| `consentOf` | `TrainingConsent` | `Undeclared / Allow / Deny`，AI 学习意思表示 |

**perceptualHash 的意义**：
盗用者常通过轻微裁剪、缩放、色调调整来规避 SHA-256 比对，
而感知哈希基于图像视觉特征，汉明距离足够近即判定为同一作品，
可在维权诉讼中用于举证"被告作品来源于原告作品"。

---

### 4. ERC-2981 版税

```solidity
setTokenRoyalty(tokenId, receiver, feeNumerator)
```

- 遵循 EIP-2981 标准，NFT 在 OpenSea 等市场二次流通时，
  市场会自动查询 `royaltyInfo()` 并向 `receiver` 支付版税
- `feeNumerator / 10000` 为版税比例（例：`500` = 5%）
- 版税收款人通常设为 `creator` 地址


---

## 合约函数一览

| 函数 | 类型 | 说明 |
|---|---|---|
| `registerWork(...)` | `public` | 原子铸造 + 确权 + 同意 |
| `setConsent(tokenId, consent)` | `public` | 动态变更 AI 训练同意（仅所有者） |
| `getConsent(tokenId)` | `view` | 查询当前同意状态（免 Gas） |
| `setTokenRoyalty(tokenId, receiver, fee)` | `public` | 设置 ERC-2981 版税（仅所有者） |
| `supportsInterface(id)` | `view override` | ERC-165 接口检测 |

---

## 事件一览

| 事件 | 触发时机 | 用途 |
|---|---|---|
| `WorkRegistered` | `registerWork` 时 | 作品上链证明，可被 indexer 索引 |
| `ConsentUpdated` | `setConsent` 时 | 动态同意的时序变更日志，法律证据链 |

---

## 编译环境

```
Solidity : ^0.8.24
EVM      : Cancun（支持 mcopy 指令，OpenZeppelin v5 要求）
Hardhat  : 2.x
OpenZeppelin : v5.x（ERC721 + ERC2981）
```
