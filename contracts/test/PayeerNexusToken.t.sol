// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/PayeerNexusToken.sol";

contract PayeerNexusTokenTest is Test {
    PayeerNexusToken token;

    uint256 constant SIGNER_KEY = 0xA11CE;
    address signer;
    address owner = address(0xABCD);
    address user = address(0xBEEF);

    uint256 constant SUPPLY = 1_000_000 ether;
    uint256 constant HALVING = 365 days;
    uint256 constant FACTOR = 1e15;
    uint256 constant ANNUAL_CAP = 100_000 ether;
    uint256 constant MAX_CLAIM = 1_000 ether;
    uint256 constant COOLDOWN = 1 hours;

    function setUp() public {
        signer = vm.addr(SIGNER_KEY);
        token = new PayeerNexusToken(
            owner,
            signer,
            SUPPLY,
            HALVING,
            FACTOR,
            ANNUAL_CAP,
            MAX_CLAIM,
            COOLDOWN
        );
    }

    function _voucher(
        uint256 key,
        address account,
        bytes32 reportHash,
        uint256 relayUnits,
        uint256 storeUnits,
        uint256 uptimeUnits,
        uint256 callUnits,
        uint256 reputationUnits,
        uint256 deadline
    ) internal view returns (bytes memory) {
        bytes32 digest = token.digestFor(
            account,
            reportHash,
            relayUnits,
            storeUnits,
            uptimeUnits,
            callUnits,
            reputationUnits,
            deadline
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, digest);
        return abi.encodePacked(r, s, v);
    }

    function testMetadataAndPool() public view {
        assertEq(token.name(), "payeer nexus");
        assertEq(token.symbol(), "payn");
        assertEq(token.decimals(), 18);
        assertEq(token.totalSupply(), SUPPLY);
        assertEq(token.rewardPool(), SUPPLY);
        assertEq(token.owner(), owner);
        assertEq(token.reportSigner(), signer);
        assertEq(token.annualMintCap(), ANNUAL_CAP);
        assertEq(token.halvingInterval(), HALVING);
        assertEq(token.rewardFactor(), FACTOR);
        assertEq(token.maxRewardPerClaim(), MAX_CLAIM);
        assertEq(token.claimCooldown(), COOLDOWN);
        assertFalse(token.paused());
    }

    function testScoreAndReward() public view {
        assertEq(token.scoreFor(1, 1, 1, 1, 1), 27);
        assertEq(token.rewardFor(1, 1, 1, 1, 1), 27e15);
        assertEq(token.rewardFor(0, 0, 0, 0, 0), 0);
    }

    function testDigestMatchesBackendLayout() public view {
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp + 600;
        bytes32 expected = keccak256(
            abi.encode(
                block.chainid,
                address(token),
                user,
                reportHash,
                uint256(1),
                uint256(2),
                uint256(3),
                uint256(4),
                uint256(5),
                deadline
            )
        );
        assertEq(token.digestFor(user, reportHash, 1, 2, 3, 4, 5, deadline), expected);
    }

    function testClaimPaysFromPool() public {
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp + 600;
        bytes memory signature = _voucher(SIGNER_KEY, user, reportHash, 1, 1, 1, 1, 1, deadline);

        vm.prank(user);
        token.claimMiningReward(reportHash, 1, 1, 1, 1, 1, deadline, signature);

        assertEq(token.balanceOf(user), 27e15);
        assertEq(token.rewardPool(), SUPPLY - 27e15);
        assertTrue(token.usedReports(reportHash));
        assertEq(token.lastClaimAt(user), block.timestamp);
        assertEq(token.paidThisYear(), 27e15);
    }

    function testRejectsTamperedSignature() public {
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp + 600;
        bytes memory signature = _voucher(SIGNER_KEY + 1, user, reportHash, 1, 1, 1, 1, 1, deadline);

        vm.prank(user);
        vm.expectRevert("Invalid signature");
        token.claimMiningReward(reportHash, 1, 1, 1, 1, 1, deadline, signature);
    }

    function testRejectsReplay() public {
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp + 600;
        bytes memory signature = _voucher(SIGNER_KEY, user, reportHash, 1, 1, 1, 1, 1, deadline);

        vm.prank(user);
        token.claimMiningReward(reportHash, 1, 1, 1, 1, 1, deadline, signature);

        vm.prank(user);
        vm.expectRevert("Report already claimed");
        token.claimMiningReward(reportHash, 1, 1, 1, 1, 1, deadline, signature);
    }

    function testRejectsExpiredVoucher() public {
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp - 1;
        bytes memory signature = _voucher(SIGNER_KEY, user, reportHash, 1, 1, 1, 1, 1, deadline);

        vm.prank(user);
        vm.expectRevert("Voucher expired");
        token.claimMiningReward(reportHash, 1, 1, 1, 1, 1, deadline, signature);
    }

    function testCooldownBetweenClaims() public {
        uint256 deadline = 1_800_000_000;

        bytes32 first = keccak256("report-1");
        bytes memory firstSignature = _voucher(SIGNER_KEY, user, first, 1, 0, 0, 0, 0, deadline);
        vm.prank(user);
        token.claimMiningReward(first, 1, 0, 0, 0, 0, deadline, firstSignature);

        bytes32 second = keccak256("report-2");
        bytes memory secondSignature = _voucher(SIGNER_KEY, user, second, 1, 0, 0, 0, 0, deadline);
        vm.prank(user);
        vm.expectRevert("Claim cooldown");
        token.claimMiningReward(second, 1, 0, 0, 0, 0, deadline, secondSignature);

        vm.warp(token.startTime() + COOLDOWN);
        vm.prank(user);
        token.claimMiningReward(second, 1, 0, 0, 0, 0, deadline, secondSignature);
        assertEq(token.balanceOf(user), 10e15);
    }

    function testRejectsUnitsAboveLimit() public {
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp + 600;
        bytes memory signature = _voucher(
            SIGNER_KEY,
            user,
            reportHash,
            1_000_001,
            0,
            0,
            0,
            0,
            deadline
        );

        vm.prank(user);
        vm.expectRevert("Units too high");
        token.claimMiningReward(reportHash, 1_000_001, 0, 0, 0, 0, deadline, signature);
    }

    function testPauseBlocksClaims() public {
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp + 600;
        bytes memory signature = _voucher(SIGNER_KEY, user, reportHash, 1, 1, 1, 1, 1, deadline);

        vm.prank(owner);
        token.pause();

        vm.prank(user);
        vm.expectRevert();
        token.claimMiningReward(reportHash, 1, 1, 1, 1, 1, deadline, signature);

        vm.prank(owner);
        token.unpause();

        vm.prank(user);
        token.claimMiningReward(reportHash, 1, 1, 1, 1, 1, deadline, signature);
        assertEq(token.balanceOf(user), 27e15);
    }

    function testAnnualCap() public {
        PayeerNexusToken capped = new PayeerNexusToken(
            owner,
            signer,
            SUPPLY,
            HALVING,
            FACTOR,
            1e15,
            MAX_CLAIM,
            COOLDOWN
        );
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp + 600;
        bytes32 digest = capped.digestFor(user, reportHash, 1, 1, 1, 1, 1, deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SIGNER_KEY, digest);

        vm.prank(user);
        vm.expectRevert("Annual cap reached");
        capped.claimMiningReward(
            reportHash,
            1,
            1,
            1,
            1,
            1,
            deadline,
            abi.encodePacked(r, s, v)
        );
    }

    function testPerClaimCap() public {
        PayeerNexusToken capped = new PayeerNexusToken(
            owner,
            signer,
            SUPPLY,
            HALVING,
            FACTOR,
            ANNUAL_CAP,
            1e15,
            COOLDOWN
        );
        bytes32 reportHash = keccak256("report-1");
        uint256 deadline = block.timestamp + 600;
        bytes32 digest = capped.digestFor(user, reportHash, 1, 1, 1, 1, 1, deadline);
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(SIGNER_KEY, digest);

        vm.prank(user);
        vm.expectRevert("Reward above claim cap");
        capped.claimMiningReward(
            reportHash,
            1,
            1,
            1,
            1,
            1,
            deadline,
            abi.encodePacked(r, s, v)
        );
    }

    function testHalvingAfterInterval() public {
        uint256 start = token.startTime();
        assertEq(token.currentHalving(), 0);
        assertEq(token.rewardFor(1, 1, 1, 1, 1), 27e15);

        vm.warp(start + HALVING);
        assertEq(token.currentHalving(), 1);
        assertEq(token.rewardFor(1, 1, 1, 1, 1), 27e15 / 2);

        vm.warp(start + 2 * HALVING);
        assertEq(token.currentHalving(), 2);
        assertEq(token.rewardFor(1, 1, 1, 1, 1), 27e15 / 4);
    }

    function testOnlyOwnerCanChangeSigner() public {
        vm.prank(user);
        vm.expectRevert();
        token.setReportSigner(user);
    }

    function testOwnerCanChangeSigner() public {
        address nextSigner = address(0xCAFE);
        vm.prank(owner);
        token.setReportSigner(nextSigner);
        assertEq(token.reportSigner(), nextSigner);
    }
}
