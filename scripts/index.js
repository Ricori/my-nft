import hre from "hardhat";
import { createHash } from "crypto";
import https from "https";

const { ethers } = hre;

// Sepolia 上已部署的代理合约地址
const PROXY_ADDRESS = process.env.PROXY_ADDRESS || "0x0c965ED98538ADE30bCdd201D7A2226f66FEfA18";

// 测试图片
const IMAGE_URL = 'https://lovelive-sif2.bushimo.jp/wp-content/uploads/2022/12/img_chika_3SK8MeQ013Sj.png';

// 从 HTTPS URL 下载图片，返回 Buffer
function fetchImage(url) {
  return new Promise((resolve, reject) => {
    https
      .get(url, { timeout: 10000 }, (res) => {
        // 跟随 3xx 重定向
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          resolve(fetchImage(res.headers.location));
          return;
        }
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => resolve(Buffer.concat(chunks)));
        res.on("error", reject);
      })
      .on("error", reject);
  });
}

// 计算 SHA-256，返回 bytes32 hex 字符串（0x 前缀）
function sha256Bytes32(data) {
  return "0x" + createHash("sha256").update(data).digest("hex");
}

async function main() {
  const [deployer] = await ethers.getSigners();
  const network = hre.network.name;
  const balance = await ethers.provider.getBalance(deployer.address);

  console.log("========================================");
  console.log("  ArtConsentNFT 测试铸造");
  console.log("========================================");
  console.log(`网络:     ${network}`);
  console.log(`铸造账户: ${deployer.address}`);
  console.log(`账户余额: ${ethers.formatEther(balance)} ETH`);
  console.log();

  // ── 步骤 1: 连接 Sepolia 上已部署的代理合约 ──────────────────
  console.log("步骤 1: 连接已部署的代理合约...");
  const proxy = await ethers.getContractAt("ArtConsentNFT", PROXY_ADDRESS);
  console.log(`代理合约: ${PROXY_ADDRESS}`);
  console.log();

  // ── 步骤 2: 下载公开图片，计算 SHA-256 workHash ───────────────
  console.log("步骤 2: 下载公开图片，计算哈希...");
  console.log(`图片 URL: ${IMAGE_URL}`);

  let workHash;
  try {
    const imageData = await fetchImage(IMAGE_URL);
    console.log(`图片大小: ${imageData.length} bytes`);
    workHash = sha256Bytes32(imageData);
    console.log(`SHA-256 workHash:  ${workHash}`);
  } catch (err) {
    console.error(`图片下载失败 (${err.message})`);
    return;
  }

  // 感知哈希：测试时用图片文件名的 keccak256 占位
  // 生产环境应由 sharp + blockhash-js 等库实际计算 pHash/dHash
  const perceptualHash = ethers.keccak256(ethers.toUtf8Bytes('takamichika'));
  console.log(`感知哈希 (placeholder): ${perceptualHash}`);
  console.log();

  // ── 步骤 3: 调用 registerWork ────────────────────────────────
  // TrainingConsent 枚举: Undeclared=0, Allow=1, Deny=2
  const CONSENT_ALLOW = 1n;

  console.log("步骤 3: 调用 registerWork (consent=Allow)...");
  const tx = await proxy.registerWork(
    workHash,
    perceptualHash,
    CONSENT_ALLOW,
    IMAGE_URL
  );
  console.log(`交易哈希: ${tx.hash}`);
  const receipt = await tx.wait();
  console.log(`区块高度: ${receipt.blockNumber}  Gas 消耗: ${receipt.gasUsed}`);
  console.log();

  // ── 步骤 4: 解析事件，验证链上数据 ──────────────────────────
  console.log("步骤 4: 验证链上数据...");

  let tokenId;
  for (const log of receipt.logs) {
    try {
      const parsed = proxy.interface.parseLog(log);
      if (parsed?.name === "WorkRegistered") {
        tokenId = parsed.args.tokenId;
        console.log("事件 WorkRegistered:");
        console.log(`  tokenId:  ${tokenId}`);
        console.log(`  creator:  ${parsed.args.creator}`);
        console.log(`  workHash: ${parsed.args.workHash}`);
        console.log(`  consent:  ${parsed.args.consent}`);
        break;
      }
    } catch {
      // 跳过无法解析的日志（ProxyAdmin 等）
    }
  }

  if (tokenId === undefined) {
    throw new Error("未找到 WorkRegistered 事件，铸造可能失败");
  }

  const work = await proxy.works(tokenId);

  console.log();
  console.log(`works[${tokenId}]:`);
  console.log(`  workHash:       ${work.workHash}`);
  console.log(`  perceptualHash: ${work.perceptualHash}`);
  console.log(`  creator:        ${work.creator}`);
  console.log(`  timestamp:      ${new Date(Number(work.timestamp) * 1000).toLocaleString()}`);
  console.log(`  consent:        ${work.consent}`);
  console.log(`  uri:            ${work.uri}`);

  // 断言校验
  if (work.workHash !== workHash) throw new Error("workHash 不匹配");
  if (work.creator.toLowerCase() !== deployer.address.toLowerCase())
    throw new Error("creator 地址不匹配");
  if (work.consent !== CONSENT_ALLOW) throw new Error("consent 状态不匹配");

  console.log();
  console.log("========================================");
  console.log("  铸造成功! 所有断言通过 ✓");
  console.log("========================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
