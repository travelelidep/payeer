// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";
import "../src/USDTPaymentGateway.sol";

interface IERC20 {
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);
    function transfer(address recipient, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function mint(address to, uint256 amount) external;
}

contract MockUSDT {
    mapping(address => uint256) balances;
    mapping(address => mapping(address => uint256)) allowances;
    string public name = "Mock USDT";
    string public symbol = "USDT";
    uint8 public decimals = 6;

    function mint(address to, uint256 amount) external {
        balances[to] += amount;
    }

    function balanceOf(address account) external view returns (uint256) {
        return balances[account];
    }

    function transfer(address recipient, uint256 amount) external returns (bool) {
        balances[msg.sender] -= amount;
        balances[recipient] += amount;
        return true;
    }

    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool) {
        require(allowances[sender][msg.sender] >= amount, "Insufficient allowance");
        allowances[sender][msg.sender] -= amount;
        balances[sender] -= amount;
        balances[recipient] += amount;
        return true;
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowances[msg.sender][spender] = amount;
        return true;
    }

    function allowance(address owner, address spender) external view returns (uint256) {
        return allowances[owner][spender];
    }
}

contract USDTPaymentGatewayTest is Test {
    MockUSDT usdt;
    USDTPaymentGateway gateway;
    address merchant = address(0x1234);
    address payer = address(0x5678);
    uint256 constant FEE_BPS = 50; // 0.5%

    function setUp() public {
        usdt = new MockUSDT();
        gateway = new USDTPaymentGateway(address(usdt), merchant, FEE_BPS);
        
        // Mint USDT to payer
        usdt.mint(payer, 10000 * 1e6); // 10,000 USDT
        // Approve gateway
        vm.prank(payer);
        usdt.approve(address(gateway), type(uint256).max);
    }

    function testPay() public {
        uint256 amount = 100 * 1e6; // 100 USDT
        uint256 expectedFee = (amount * FEE_BPS) / 10000; // 0.5 USDT
        uint256 expectedMerchant = amount - expectedFee; // 99.5 USDT

        vm.prank(payer);
        gateway.pay(amount);

        assertEq(usdt.balanceOf(merchant), expectedMerchant);
        assertEq(usdt.balanceOf(address(gateway)), expectedFee);
    }

    function testPayZeroAmountReverts() public {
        vm.prank(payer);
        vm.expectRevert("Amount must be > 0");
        gateway.pay(0);
    }

    function testUpdateFee() public {
        vm.prank(merchant);
        gateway.updateFee(100); // 1%
        
        assertEq(gateway.feeBps(), 100);
    }

    function testUpdateFeeNonMerchantReverts() public {
        vm.prank(payer);
        vm.expectRevert("Only merchant");
        gateway.updateFee(100);
    }

    function testUpdateFeeTooHighReverts() public {
        vm.prank(merchant);
        vm.expectRevert("Fee too high");
        gateway.updateFee(2000); // 20%
    }

    function testSweepFees() public {
        // First pay to accumulate fees
        vm.prank(payer);
        gateway.pay(1000 * 1e6); // 1000 USDT -> 5 USDT fee

        uint256 feeBalanceBefore = usdt.balanceOf(address(gateway));
        assertGt(feeBalanceBefore, 0);

        vm.prank(merchant);
        gateway.sweepFees();

        assertEq(usdt.balanceOf(address(gateway)), 0);
        assertEq(usdt.balanceOf(merchant), feeBalanceBefore);
    }

    function testSweepFeesEmptyReverts() public {
        vm.prank(merchant);
        vm.expectRevert("No fees to sweep");
        gateway.sweepFees();
    }
}