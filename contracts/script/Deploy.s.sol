// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "../src/USDTPaymentGateway.sol";

contract DeployScript is Script {
    // Polygon Mainnet
    address constant USDT_POLYGON = 0xc2132D05D31c914a87C6611C10748AEb04B58e8F;
    address constant MERCHANT = 0x43f1a0cdf0D8214bbA53B21F942c9b4f56376d65;
    uint256 constant FEE_BPS = 50; // 0.5%

    function run() external {
        vm.startBroadcast(vm.envString("PRIVATE_KEY"));
        
        USDTPaymentGateway gateway = new USDTPaymentGateway(
            USDT_POLYGON,
            MERCHANT,
            FEE_BPS
        );
        
        console.log("USDTPaymentGateway deployed at:", address(gateway));
        console.log("USDT:", USDT_POLYGON);
        console.log("Merchant:", MERCHANT);
        console.log("Fee:", FEE_BPS, "bps (", FEE_BPS / 100, "%)");
        
        vm.stopBroadcast();
    }
}