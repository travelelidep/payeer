// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title Payeer Nexus v2 (PAYN)
/// @notice ERC-20 mining token with an on-chain split: the claimant receives most
///         of the reward, the owner receives a protocol fee and an optional
///         referrer receives a referral fee. Every payout requires a signed voucher.
contract PayeerNexusTokenV2 is ERC20, Ownable, Pausable {
    uint256 public constant RELAY_WEIGHT = 5;
    uint256 public constant STORE_WEIGHT = 8;
    uint256 public constant UPTIME_WEIGHT = 1;
    uint256 public constant CALL_WEIGHT = 10;
    uint256 public constant REPUTATION_WEIGHT = 3;

    uint256 public constant MAX_UNITS_PER_CATEGORY = 1_000_000;
    uint256 public constant MAX_REWARD_FACTOR = 1e18;
    uint256 public constant YEAR = 365 days;

    uint256 public constant BPS_DENOMINATOR = 10_000;
    uint256 public constant OWNER_FEE_BPS = 500; // 5%
    uint256 public constant REFERRAL_BPS = 500; // 5%

    address public reportSigner;
    uint256 public immutable startTime;
    uint256 public halvingInterval;
    uint256 public rewardFactor;
    uint256 public annualMintCap;
    uint256 public maxRewardPerClaim;
    uint256 public claimCooldown;

    uint256 public yearStart;
    uint256 public paidThisYear;

    mapping(bytes32 => bool) public usedReports;
    mapping(address => uint256) public lastClaimAt;

    event MiningRewardClaimed(
        address indexed user,
        address indexed referrer,
        bytes32 indexed reportHash,
        uint256 score,
        uint256 reward,
        uint256 userReward,
        uint256 ownerFee,
        uint256 referrerReward
    );
    event ReportSignerUpdated(address indexed previousSigner, address indexed newSigner);
    event HalvingIntervalUpdated(uint256 halvingInterval);
    event MiningParametersUpdated(
        uint256 rewardFactor,
        uint256 annualMintCap,
        uint256 maxRewardPerClaim,
        uint256 claimCooldown
    );

    constructor(
        address initialOwner,
        address _reportSigner,
        uint256 initialSupply,
        uint256 ownerAllocation,
        uint256 _halvingInterval,
        uint256 _rewardFactor,
        uint256 _annualMintCap,
        uint256 _maxRewardPerClaim,
        uint256 _claimCooldown
    ) ERC20("payeer nexus", "payn") Ownable(initialOwner) {
        require(_reportSigner != address(0), "Signer zero");
        require(initialSupply > 0, "Supply zero");
        require(ownerAllocation <= initialSupply, "Allocation too high");
        require(_halvingInterval > 0, "Halving zero");
        require(_rewardFactor > 0 && _rewardFactor <= MAX_REWARD_FACTOR, "Bad reward factor");
        require(_annualMintCap > 0, "Cap zero");
        require(_maxRewardPerClaim > 0, "Claim cap zero");

        reportSigner = _reportSigner;
        halvingInterval = _halvingInterval;
        rewardFactor = _rewardFactor;
        annualMintCap = _annualMintCap;
        maxRewardPerClaim = _maxRewardPerClaim;
        claimCooldown = _claimCooldown;
        startTime = block.timestamp;
        yearStart = block.timestamp;

        _mint(initialOwner, ownerAllocation);
        _mint(address(this), initialSupply - ownerAllocation);
    }

    function scoreFor(
        uint256 relayUnits,
        uint256 storeUnits,
        uint256 uptimeUnits,
        uint256 callUnits,
        uint256 reputationUnits
    ) public pure returns (uint256) {
        return
            relayUnits * RELAY_WEIGHT +
            storeUnits * STORE_WEIGHT +
            uptimeUnits * UPTIME_WEIGHT +
            callUnits * CALL_WEIGHT +
            reputationUnits * REPUTATION_WEIGHT;
    }

    function currentHalving() public view returns (uint256) {
        return (block.timestamp - startTime) / halvingInterval;
    }

    function rewardFor(
        uint256 relayUnits,
        uint256 storeUnits,
        uint256 uptimeUnits,
        uint256 callUnits,
        uint256 reputationUnits
    ) public view returns (uint256) {
        uint256 halvings = currentHalving();
        if (halvings >= 256) return 0;
        uint256 score = scoreFor(relayUnits, storeUnits, uptimeUnits, callUnits, reputationUnits);
        return (score * rewardFactor) >> halvings;
    }

    function rewardPool() public view returns (uint256) {
        return balanceOf(address(this));
    }

    function digestFor(
        address user,
        address referrer,
        bytes32 reportHash,
        uint256 relayUnits,
        uint256 storeUnits,
        uint256 uptimeUnits,
        uint256 callUnits,
        uint256 reputationUnits,
        uint256 deadline
    ) public view returns (bytes32) {
        return
            _digest(
                user,
                referrer,
                reportHash,
                relayUnits,
                storeUnits,
                uptimeUnits,
                callUnits,
                reputationUnits,
                deadline
            );
    }

    function claimMiningReward(
        bytes32 reportHash,
        uint256 relayUnits,
        uint256 storeUnits,
        uint256 uptimeUnits,
        uint256 callUnits,
        uint256 reputationUnits,
        address referrer,
        uint256 deadline,
        bytes calldata signature
    ) external whenNotPaused {
        require(reportHash != bytes32(0), "Invalid report hash");
        require(block.timestamp <= deadline, "Voucher expired");
        require(!usedReports[reportHash], "Report already claimed");
        require(
            relayUnits <= MAX_UNITS_PER_CATEGORY &&
                storeUnits <= MAX_UNITS_PER_CATEGORY &&
                uptimeUnits <= MAX_UNITS_PER_CATEGORY &&
                callUnits <= MAX_UNITS_PER_CATEGORY &&
                reputationUnits <= MAX_UNITS_PER_CATEGORY,
            "Units too high"
        );
        require(
            lastClaimAt[msg.sender] == 0 ||
                block.timestamp >= lastClaimAt[msg.sender] + claimCooldown,
            "Claim cooldown"
        );

        address effectiveReferrer = referrer == msg.sender ? address(0) : referrer;
        bytes32 digest = _digest(
            msg.sender,
            effectiveReferrer,
            reportHash,
            relayUnits,
            storeUnits,
            uptimeUnits,
            callUnits,
            reputationUnits,
            deadline
        );
        require(ECDSA.recover(digest, signature) == reportSigner, "Invalid signature");

        uint256 score = scoreFor(relayUnits, storeUnits, uptimeUnits, callUnits, reputationUnits);
        uint256 reward = rewardFor(relayUnits, storeUnits, uptimeUnits, callUnits, reputationUnits);
        require(reward > 0, "Reward zero");
        require(reward <= maxRewardPerClaim, "Reward above claim cap");
        require(reward <= rewardPool(), "Insufficient reward pool");

        _rollYear();
        require(paidThisYear + reward <= annualMintCap, "Annual cap reached");

        uint256 ownerFee = (reward * OWNER_FEE_BPS) / BPS_DENOMINATOR;
        uint256 referrerReward = effectiveReferrer == address(0)
            ? 0
            : (reward * REFERRAL_BPS) / BPS_DENOMINATOR;
        uint256 userReward = reward - ownerFee - referrerReward;

        usedReports[reportHash] = true;
        lastClaimAt[msg.sender] = block.timestamp;
        paidThisYear += reward;

        _transfer(address(this), msg.sender, userReward);
        _transfer(address(this), owner(), ownerFee);
        if (referrerReward > 0) {
            _transfer(address(this), effectiveReferrer, referrerReward);
        }

        emit MiningRewardClaimed(
            msg.sender,
            effectiveReferrer,
            reportHash,
            score,
            reward,
            userReward,
            ownerFee,
            referrerReward
        );
    }

    function setReportSigner(address newSigner) external onlyOwner {
        require(newSigner != address(0), "Signer zero");
        address previous = reportSigner;
        reportSigner = newSigner;
        emit ReportSignerUpdated(previous, newSigner);
    }

    function setHalvingInterval(uint256 newInterval) external onlyOwner {
        require(newInterval > 0, "Halving zero");
        halvingInterval = newInterval;
        emit HalvingIntervalUpdated(newInterval);
    }

    function setRewardFactor(uint256 newFactor) external onlyOwner {
        require(newFactor > 0 && newFactor <= MAX_REWARD_FACTOR, "Bad reward factor");
        rewardFactor = newFactor;
        emit MiningParametersUpdated(newFactor, annualMintCap, maxRewardPerClaim, claimCooldown);
    }

    function setAnnualMintCap(uint256 newCap) external onlyOwner {
        require(newCap > 0, "Cap zero");
        annualMintCap = newCap;
        emit MiningParametersUpdated(rewardFactor, newCap, maxRewardPerClaim, claimCooldown);
    }

    function setMaxRewardPerClaim(uint256 newCap) external onlyOwner {
        require(newCap > 0, "Claim cap zero");
        maxRewardPerClaim = newCap;
        emit MiningParametersUpdated(rewardFactor, annualMintCap, newCap, claimCooldown);
    }

    function setClaimCooldown(uint256 newCooldown) external onlyOwner {
        claimCooldown = newCooldown;
        emit MiningParametersUpdated(rewardFactor, annualMintCap, maxRewardPerClaim, newCooldown);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function _digest(
        address user,
        address referrer,
        bytes32 reportHash,
        uint256 relayUnits,
        uint256 storeUnits,
        uint256 uptimeUnits,
        uint256 callUnits,
        uint256 reputationUnits,
        uint256 deadline
    ) internal view returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    block.chainid,
                    address(this),
                    user,
                    referrer,
                    reportHash,
                    relayUnits,
                    storeUnits,
                    uptimeUnits,
                    callUnits,
                    reputationUnits,
                    deadline
                )
            );
    }

    function _rollYear() internal {
        if (block.timestamp >= yearStart + YEAR) {
            yearStart = block.timestamp;
            paidThisYear = 0;
        }
    }
}
