import "@nomicfoundation/hardhat-toolbox";
// 引入 OpenZeppelin 可升级合约插件（提供 upgrades.deployProxy / upgradeProxy 等功能）
import "@openzeppelin/hardhat-upgrades";
// 加载 .env 文件中的环境变量（私钥、RPC URL 等）
import "dotenv/config";

/** @type import('hardhat/config').HardhatUserConfig */
const config = {
  solidity: {
    version: "0.8.28",
    settings: {
      // 启用优化器以降低部署 Gas 费用
      optimizer: {
        enabled: true,
        runs: 200,
      },
      // OpenZeppelin v5 使用 mcopy 指令，需要 Cancun EVM
      evmVersion: "cancun",
    },
  },

  // 网络配置
  networks: {
    // Hardhat 内置本地网络
    hardhat: {},

    // Sepolia 以太坊测试网
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL || "",
      accounts: process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : [],
    },

  },

  // 各类文件的目录配置
  paths: {
    sources: "./contracts",
    tests: "./test",
    scripts: "./scripts",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};

export default config;
