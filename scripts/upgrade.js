/**
 * 升级脚本 — 透明代理模式合约升级
 *
 * 升级流程：
 *   1. 部署新版本实现合约（ArtConsentNFTv2 或同名新版本）
 *   2. 通过 ProxyAdmin 将代理指向新实现合约
 *   3. 代理地址和链上状态（storage）保持不变，用户无感知
 *
 * 前置条件：
 *   - .env 中必须填写 PROXY_ADDRESS（首次部署时获得的代理合约地址）
 *   - 执行账户必须是 ProxyAdmin 的 owner（通常为首次部署的账户）
 *   - 新实现合约必须遵守存储布局兼容规则（不可删除/重排已有状态变量）
 *
 * 使用方法：
 *   本地网络：npm run upgrade:local
 *   Sepolia：  npm run upgrade:sepolia
 */

import hre from "hardhat";

const { ethers, upgrades } = hre;

async function main() {
  // 从环境变量读取代理合约地址（首次部署时记录的 PROXY_ADDRESS）
  const proxyAddress = process.env.PROXY_ADDRESS;
  if (!proxyAddress) {
    throw new Error(
      "未设置 PROXY_ADDRESS。请在 .env 文件中填入首次部署时的代理合约地址。"
    );
  }

  const [deployer] = await ethers.getSigners();
  const network = hre.network.name;
  const balance = await ethers.provider.getBalance(deployer.address);

  console.log("========================================");
  console.log("  ArtConsentNFT 透明代理升级");
  console.log("========================================");
  console.log(`网络:       ${network}`);
  console.log(`执行账户:   ${deployer.address}`);
  console.log(`账户余额:   ${ethers.formatEther(balance)} ETH`);
  console.log(`代理地址:   ${proxyAddress}`);
  console.log("----------------------------------------");

  // 读取升级前的实现合约地址（用于对比确认升级成功）
  const oldImplAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);
  console.log(`升级前实现合约: ${oldImplAddress}`);

  // 获取新版本合约工厂
  const ArtConsentNFTNew = await ethers.getContractFactory("ArtConsentNFT");

  console.log("正在升级合约...");

  // upgradeProxy 会部署新实现合约并通过 ProxyAdmin 切换指向
  const upgraded = await upgrades.upgradeProxy(proxyAddress, ArtConsentNFTNew, {
    kind: "transparent",
  });

  await upgraded.waitForDeployment();

  // 读取升级后的新实现合约地址
  const newImplAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);

  console.log("========================================");
  console.log("  升级成功");
  console.log("========================================");
  console.log(`代理地址（不变）:   ${proxyAddress}`);
  console.log(`旧实现合约地址:     ${oldImplAddress}`);
  console.log(`新实现合约地址:     ${newImplAddress}`);
  console.log("链上状态（storage）已完整保留。");

  // 非本地网络时提示新实现合约的验证命令
  if (network !== "hardhat" && network !== "localhost") {
    console.log("\n新实现合约验证命令：");
    console.log(`npx hardhat verify --network ${network} ${newImplAddress}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
