import { expect } from "chai";
import hre from "hardhat";

const { ethers, upgrades } = hre;

// TrainingConsent 枚举值
const Undeclared = 0n;
const Allow = 1n;
const Deny = 2n;

const WORK_HASH = ethers.keccak256(ethers.toUtf8Bytes("sample-artwork"));
const PERCEPTUAL_HASH = ethers.keccak256(ethers.toUtf8Bytes("sample-phash"));
const TOKEN_URI = "ipfs://QmSampleMetadata";

async function deployFixture() {
  const [owner, user, other] = await ethers.getSigners();
  const ArtConsentNFT = await ethers.getContractFactory("ArtConsentNFT");
  const proxy = await upgrades.deployProxy(ArtConsentNFT, [owner.address], {
    kind: "transparent",
    initializer: "initialize",
  });
  await proxy.waitForDeployment();
  return { proxy, owner, user, other };
}

describe("ArtConsentNFT", function () {
  // ── 初始化 ──────────────────────────────────────────────────
  describe("initialize", function () {
    it("应设置正确的 NFT 名称与符号", async function () {
      const { proxy } = await deployFixture();
      expect(await proxy.name()).to.equal("ArtConsentNFT");
      expect(await proxy.symbol()).to.equal("ACN");
    });

    it("应将 initialOwner 设为合约所有者", async function () {
      const { proxy, owner } = await deployFixture();
      expect(await proxy.owner()).to.equal(owner.address);
    });
  });

  // ── registerWork ────────────────────────────────────────────
  describe("registerWork", function () {
    it("应铸造 NFT 并触发 WorkRegistered 事件", async function () {
      const { proxy, owner } = await deployFixture();
      await expect(proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI))
        .to.emit(proxy, "WorkRegistered")
        .withArgs(0n, owner.address, WORK_HASH, Allow);
    });

    it("应正确存储作品元数据", async function () {
      const { proxy, owner } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Deny, TOKEN_URI);

      const work = await proxy.works(0n);
      expect(work.workHash).to.equal(WORK_HASH);
      expect(work.perceptualHash).to.equal(PERCEPTUAL_HASH);
      expect(work.creator).to.equal(owner.address);
      expect(work.consent).to.equal(Deny);
      expect(work.uri).to.equal(TOKEN_URI);
      expect(work.timestamp).to.be.gt(0n);
    });

    it("creator 字段应固定为调用者地址", async function () {
      const { proxy, user } = await deployFixture();
      await proxy.connect(user).registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);

      const work = await proxy.works(0n);
      expect(work.creator).to.equal(user.address);
    });

    it("tokenId 应从 0 开始依次递增", async function () {
      const { proxy } = await deployFixture();
      const tx1 = await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);
      const tx2 = await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Deny, TOKEN_URI);

      const r1 = await tx1.wait();
      const r2 = await tx2.wait();

      const parse = (r) =>
        r.logs.map((l) => { try { return proxy.interface.parseLog(l); } catch { return null; } })
             .find((p) => p?.name === "WorkRegistered");

      expect(parse(r1).args.tokenId).to.equal(0n);
      expect(parse(r2).args.tokenId).to.equal(1n);
    });

    it("应将 NFT 转入调用者", async function () {
      const { proxy, user } = await deployFixture();
      await proxy.connect(user).registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);
      expect(await proxy.ownerOf(0n)).to.equal(user.address);
    });

    it("应支持 Undeclared 同意状态", async function () {
      const { proxy } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Undeclared, TOKEN_URI);
      expect(await proxy.getConsent(0n)).to.equal(Undeclared);
    });
  });

  // ── setConsent ──────────────────────────────────────────────
  describe("setConsent", function () {
    it("NFT 所有者可更新同意状态并触发 ConsentUpdated 事件", async function () {
      const { proxy, owner } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);

      await expect(proxy.setConsent(0n, Deny))
        .to.emit(proxy, "ConsentUpdated")
        .withArgs(0n, Allow, Deny);
    });

    it("更新后 getConsent 应返回新状态", async function () {
      const { proxy } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);
      await proxy.setConsent(0n, Deny);
      expect(await proxy.getConsent(0n)).to.equal(Deny);
    });

    it("非 NFT 所有者调用应被拒绝", async function () {
      const { proxy, other } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);

      await expect(proxy.connect(other).setConsent(0n, Deny)).to.be.revertedWith("not owner");
    });

    it("应可在多种状态之间反复切换", async function () {
      const { proxy } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Undeclared, TOKEN_URI);

      await proxy.setConsent(0n, Allow);
      expect(await proxy.getConsent(0n)).to.equal(Allow);

      await proxy.setConsent(0n, Deny);
      expect(await proxy.getConsent(0n)).to.equal(Deny);

      await proxy.setConsent(0n, Undeclared);
      expect(await proxy.getConsent(0n)).to.equal(Undeclared);
    });
  });

  // ── getConsent ──────────────────────────────────────────────
  describe("getConsent", function () {
    it("应返回 registerWork 时声明的初始同意状态", async function () {
      const { proxy } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Deny, TOKEN_URI);
      expect(await proxy.getConsent(0n)).to.equal(Deny);
    });
  });

  // ── setTokenRoyalty ─────────────────────────────────────────
  describe("setTokenRoyalty", function () {
    it("NFT 所有者可设置版税信息", async function () {
      const { proxy, owner } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);
      // 5% 版税 (500 / 10000)
      await proxy.setTokenRoyalty(0n, owner.address, 500);

      const salePrice = ethers.parseEther("1");
      const [receiver, amount] = await proxy.royaltyInfo(0n, salePrice);
      expect(receiver).to.equal(owner.address);
      expect(amount).to.equal(salePrice * 500n / 10000n);
    });

    it("非 NFT 所有者调用应被拒绝", async function () {
      const { proxy, other } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);

      await expect(
        proxy.connect(other).setTokenRoyalty(0n, other.address, 500)
      ).to.be.revertedWith("not owner");
    });
  });

  // ── tokenURI ────────────────────────────────────────────────
  describe("tokenURI", function () {
    it("应返回 registerWork 时存入的 URI", async function () {
      const { proxy } = await deployFixture();
      await proxy.registerWork(WORK_HASH, PERCEPTUAL_HASH, Allow, TOKEN_URI);
      expect(await proxy.tokenURI(0n)).to.equal(TOKEN_URI);
    });

    it("查询不存在的 tokenId 应回滚", async function () {
      const { proxy } = await deployFixture();
      await expect(proxy.tokenURI(999n)).to.be.reverted;
    });
  });

  // ── supportsInterface ───────────────────────────────────────
  describe("supportsInterface", function () {
    it("应支持 ERC-721 接口", async function () {
      const { proxy } = await deployFixture();
      expect(await proxy.supportsInterface("0x80ac58cd")).to.be.true;
    });

    it("应支持 ERC-2981 版税接口", async function () {
      const { proxy } = await deployFixture();
      expect(await proxy.supportsInterface("0x2a55205a")).to.be.true;
    });

    it("不应支持未知接口", async function () {
      const { proxy } = await deployFixture();
      expect(await proxy.supportsInterface("0xdeadbeef")).to.be.false;
    });
  });
});
