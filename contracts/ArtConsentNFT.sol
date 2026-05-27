// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// 导入可升级版 ERC-721 实现（NFT 标准）
import "@openzeppelin/contracts-upgradeable/token/ERC721/ERC721Upgradeable.sol";
// 导入可升级版 EIP-2981 版税标准
import "@openzeppelin/contracts-upgradeable/token/common/ERC2981Upgradeable.sol";
// 导入可升级版所有权控制（用于合约管理员权限）
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
// 导入初始化基类（替代 constructor，防止重复初始化）
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";

/**
 * ArtConsentNFT — 创作者版权保护 NFT 合约
 */
contract ArtConsentNFT is
    Initializable,
    ERC721Upgradeable,
    ERC2981Upgradeable,
    OwnableUpgradeable
{
    // =========================================================
    // 类型定义
    // =========================================================

    /**
     * AI 训练同意状态枚举
     *   Undeclared : 未声明（默认值）
     *   Allow      : 允许 AI 训练
     *   Deny       : 拒绝 AI 训练（可作为未来权利诉讼的链上证据）
     */
    enum TrainingConsent {
        Undeclared,
        Allow,
        Deny
    }

    /**
     * 单件作品关联的确权元数据
     *   workHash       : 作品文件的 SHA-256 哈希（防篡改校验）
     *   perceptualHash : 感知哈希（pHash/dHash）即使对图像做细微修改，也能通过汉明距离比对证明与原作同源
     *   creator        : 原创者地址（登记后不可变，链上身份证明）
     *   timestamp      : 登记时的区块时间戳
     *   consent        : AI 训练同意状态
     *   uri            : 作品元数据 URI（指向 IPFS 等链下存储的 JSON 元数据）
     */
    struct Work {
        bytes32 workHash;
        bytes32 perceptualHash;
        address creator;
        uint64 timestamp;
        TrainingConsent consent;
        string uri;
    }

    // =========================================================
    // 状态变量
    // =========================================================

    // 下一个待发行的 tokenId（从 0 开始，每次 mint 后 +1）
    uint256 private _nextId;

    // tokenId => 作品确权元数据
    mapping(uint256 => Work) public works;

    // =========================================================
    // 事件
    // =========================================================

    /**
     * 作品完成链上登记（mint）时触发
     * @param tokenId  发行的 NFT ID
     * @param creator  登记的创作者地址
     * @param workHash 作品的 SHA-256 哈希
     * @param consent  登记时的 AI 训练同意状态
     */
    event WorkRegistered(
        uint256 indexed tokenId,
        address indexed creator,
        bytes32 workHash,
        TrainingConsent consent
    );

    /**
     * AI 训练同意状态发生变更时触发（动态同意变更历史）
     * @param tokenId    变更的 tokenId
     * @param oldConsent 变更前的同意状态
     * @param newConsent 变更后的同意状态
     */
    event ConsentUpdated(
        uint256 indexed tokenId,
        TrainingConsent oldConsent,
        TrainingConsent newConsent
    );

    // =========================================================
    // 构造函数 & 初始化
    // =========================================================

    /**
     * 禁用实现合约自身的初始化，防止攻击者直接调用实现合约的 initialize。
     * 透明代理模式中，用户只与代理合约交互，实现合约本身不应被初始化。
     */
    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * 代理部署后的一次性初始化函数（替代传统构造函数）。
     * initializer 修饰符确保此函数在代理的整个生命周期内只能被调用一次。
     *
     * @param initialOwner 合约初始管理员地址（通常为部署账户）
     */
    function initialize(address initialOwner) public initializer {
        // 初始化 ERC-721，设置 NFT 名称与符号
        __ERC721_init("ArtConsentNFT", "ACN");
        // 初始化 ERC-2981 版税模块
        __ERC2981_init();
        // 初始化所有权控制，将 initialOwner 设为合约管理员
        __Ownable_init(initialOwner);
    }

    // =========================================================
    // 主要功能
    // =========================================================

    /**
     * 【原子作品登记】
     * mint（NFT 发行）、确权元数据写入、AI 训练同意声明一次完成，确保链上登记的不可篡改性和时序性。
     *
     * @param workHash       作品文件的 SHA-256 哈希（链下计算后传入）
     * @param perceptualHash 作品的感知哈希（pHash/dHash 等）
     * @param consent        AI 训练同意状态（Allow / Deny / Undeclared）
     * @return               发行的 tokenId
     */
    function registerWork(
        bytes32 workHash,
        bytes32 perceptualHash,
        TrainingConsent consent,
        string memory uri
    ) public returns (uint256) {
        // 取出当前 _nextId 作为本次 tokenId，并自增供下次使用
        uint256 id = _nextId++;

        // 安全 mint：若接收方是合约，会验证其实现了 onERC721Received
        _safeMint(msg.sender, id);

        // 将确权元数据写入链上存储（creator 字段永久固定为登记者）
        works[id] = Work({
            workHash: workHash,
            perceptualHash: perceptualHash,
            creator: msg.sender,
            timestamp: uint64(block.timestamp),
            consent: consent,
            uri: uri
        });

        // 将登记信息永久写入区块链事件日志
        emit WorkRegistered(id, msg.sender, workHash, consent);

        return id;
    }

    /**
     * 【动态同意】事后变更 AI 训练同意状态
     *
     * 呼应 GDPR 等法规对"同意可撤回权"的要求。
     * 每次变更都会发出 ConsentUpdated 事件，在链上形成时序变更日志，
     * 可作为法律维权的证据链。
     *
     * @param tokenId    变更目标 NFT 的 tokenId
     * @param newConsent 新的同意状态
     */
    function setConsent(uint256 tokenId, TrainingConsent newConsent) public {
        // 仅 NFT 当前所有者可变更同意状态
        require(ownerOf(tokenId) == msg.sender, "not owner");

        // 保存变更前状态用于事件记录
        TrainingConsent old = works[tokenId].consent;

        // 写入新的同意状态
        works[tokenId].consent = newConsent;

        // 将变更历史永久记录为事件（动态同意的时序证据）
        emit ConsentUpdated(tokenId, old, newConsent);
    }

    /**
     * 【同意状态查询】
     * 供 AI 训练商或权利核查方查询特定作品当前同意状态的只读函数，不消耗 Gas。
     *
     * @param tokenId 查询的 NFT tokenId
     * @return        当前的 AI 训练同意状态
     */
    function getConsent(uint256 tokenId) public view returns (TrainingConsent) {
        return works[tokenId].consent;
    }

    /**
     * 【版税设置】
     * 设置 EIP-2981 版税信息，使 NFT 市场在二次流通时自动向指定地址支付版税。
     * 仅 NFT 当前所有者可调用。
     *
     * @param tokenId      设置版税的 tokenId
     * @param receiver     版税接收地址（通常为创作者地址）
     * @param feeNumerator 版税比例分子（分母为 10000，例：500 = 5%）
     */
    function setTokenRoyalty(
        uint256 tokenId,
        address receiver,
        uint96 feeNumerator
    ) public {
        // 仅 NFT 所有者可设置版税
        require(ownerOf(tokenId) == msg.sender, "not owner");
        // 调用 ERC2981 内部函数写入版税信息
        _setTokenRoyalty(tokenId, receiver, feeNumerator);
    }

    /**
     * 【元数据 URI 查询】
     * 覆写 ERC-721 的 tokenURI，直接返回登记时存储的 uri 字段。
     * 链下客户端（市场、钱包）通过此接口获取作品元数据 JSON。
     *
     * @param tokenId 查询的 NFT tokenId
     * @return        元数据 URI 字符串
     */
    function tokenURI(
        uint256 tokenId
    ) public view override returns (string memory) {
        _requireOwned(tokenId);
        return works[tokenId].uri;
    }

    // =========================================================
    // ERC-165 接口检测（多重继承冲突解决）
    // =========================================================

    /**
     * ERC-165 兼容的接口检测。
     * ERC721Upgradeable 与 ERC2981Upgradeable 均继承了 ERC165 并各自实现了 supportsInterface，
     * Solidity 的 C3 线性化规则要求在子合约中显式 override，
     * 通过 super.supportsInterface 委托给 MRO 链上的下一个合约，
     * 确保 ERC721 和 ERC2981 的 interfaceId 均能被正确识别。
     *
     * @param id 待查询的 interfaceId（ERC-165 格式的 4 字节标识符）
     * @return   本合约是否支持该接口
     */
    function supportsInterface(
        bytes4 id
    )
        public
        view
        override(ERC721Upgradeable, ERC2981Upgradeable)
        returns (bool)
    {
        return super.supportsInterface(id);
    }
}
