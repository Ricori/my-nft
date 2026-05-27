/**
 * 首次部署脚本
 *
 * 执行此脚本会依次部署三个合约：
 *   1. ArtConsentNFT（实现合约）— 包含业务逻辑
 *   2. ProxyAdmin            — 管理代理升级权限的管理员合约
 *   3. TransparentUpgradeableProxy — 用户实际交互的代理合约
 *
 * 使用方法：
 *   本地网络：npm run deploy:local
 *   Sepolia：npm run deploy:sepolia
 */

import hre from "hardhat";

const { ethers, upgrades } = hre;

async function main() {
  // 获取部署账户信息
  const [deployer] = await ethers.getSigners();
  const network = hre.network.name;
  const balance = await ethers.provider.getBalance(deployer.address);

  console.log("========================================");
  console.log("  ArtConsentNFT 透明代理部署");
  console.log("========================================");
  console.log(`网络:     ${network}`);
  console.log(`部署账户: ${deployer.address}`);
  console.log(`账户余额: ${ethers.formatEther(balance)} ETH`);
  console.log("----------------------------------------");

  // 获取合约工厂
  const ArtConsentNFT = await ethers.getContractFactory("ArtConsentNFT");

  console.log("正在部署代理合约...");

  // deployProxy 会自动部署：实现合约 + ProxyAdmin + TransparentUpgradeableProxy
  // initializer 指定初始化函数名称，kind 指定代理类型为透明代理
  const proxy = await upgrades.deployProxy(
    ArtConsentNFT,
    [deployer.address], // initialize(address initialOwner) 的参数
    {
      kind: "transparent",
      initializer: "initialize",
    }
  );

  // 等待交易上链确认
  await proxy.waitForDeployment();

  // 读取各合约地址
  const proxyAddress = await proxy.getAddress();
  const implAddress = await upgrades.erc1967.getImplementationAddress(proxyAddress);
  const adminAddress = await upgrades.erc1967.getAdminAddress(proxyAddress);

  console.log("========================================");
  console.log("  部署成功");
  console.log("========================================");
  console.log(`代理合约地址 (PROXY_ADDRESS): ${proxyAddress}`);
  console.log(`实现合约地址:                 ${implAddress}`);
  console.log(`ProxyAdmin 地址:              ${adminAddress}`);
  console.log("----------------------------------------");
  console.log("请将 PROXY_ADDRESS 填入 .env 文件，供升级脚本使用。");

  // 非本地网络时提示合约验证命令
  if (network !== "hardhat" && network !== "localhost") {
    console.log("\n合约源码验证命令：");
    console.log(`npx hardhat verify --network ${network} ${implAddress}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
