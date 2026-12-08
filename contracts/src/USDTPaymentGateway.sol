// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20 {
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);
    function transfer(address recipient, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
}

contract USDTPaymentGateway {
    IERC20 public immutable USDT;
    address public immutable MERCHANT;
    uint256 public feeBps; // basis points (100 = 1%)

    event PaymentReceived(address indexed payer, uint256 amount, uint256 fee);
    event FeeUpdated(uint256 oldFeeBps, uint256 newFeeBps);
    event FeesSwept(uint256 amount);

    constructor(
        address _usdt,
        address _merchant,
        uint256 _feeBps
    ) {
        require(_usdt != address(0), "USDT address cannot be zero");
        require(_merchant != address(0), "Merchant address cannot be zero");
        require(_feeBps <= 1000, "Fee too high (max 10%)"); // max 10%
        
        USDT = IERC20(_usdt);
        MERCHANT = _merchant;
        feeBps = _feeBps;
    }

    /// @notice User pays with USDT, fee goes to contract, rest to merchant
    function pay(uint256 amount) external {
        require(amount > 0, "Amount must be > 0");
        
        uint256 fee = (amount * feeBps) / 10000;
        uint256 merchantAmount = amount - fee;

        // Transfer from user to merchant (net amount)
        require(USDT.transferFrom(msg.sender, MERCHANT, merchantAmount), "Merchant transfer failed");
        
        // Transfer fee to this contract
        if (fee > 0) {
            require(USDT.transferFrom(msg.sender, address(this), fee), "Fee transfer failed");
        }

        emit PaymentReceived(msg.sender, amount, fee);
    }

    /// @notice Pay with permit (EIP-2612) - supports direct user calls and relayers
    /// @param payer Address that signed the permit
    /// @param amount Payment amount in USDT (feeBps is calculated on this amount)
    /// @param relayerFee Optional fee in USDT reimbursed to msg.sender (relayer) without affecting merchant fee
    function payWithPermit(
        address payer,
        uint256 amount,
        uint256 relayerFee,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        require(payer != address(0), "Payer cannot be zero");
        require(amount > 0, "Amount must be > 0");
        require(deadline >= block.timestamp, "Permit expired");
        
        uint256 fee = (amount * feeBps) / 10000;
        uint256 merchantAmount = amount - fee;
        uint256 totalAllowance = amount + relayerFee;

        // Permit approval for amount + optional relayerFee
        (bool success, ) = address(USDT).call(
            abi.encodeWithSignature(
                "permit(address,address,uint256,uint256,uint8,bytes32,bytes32)",
                payer,
                address(this),
                totalAllowance,
                deadline,
                v,
                r,
                s
            )
        );
        require(success, "Permit failed");

        require(USDT.transferFrom(payer, MERCHANT, merchantAmount), "Merchant transfer failed");
        if (fee > 0) {
            require(USDT.transferFrom(payer, address(this), fee), "Fee transfer failed");
        }
        if (relayerFee > 0) {
            require(USDT.transferFrom(payer, msg.sender, relayerFee), "Relayer fee transfer failed");
        }

        emit PaymentReceived(payer, amount, fee);
    }

    /// @notice Only merchant can update fee (max 10%)
    function updateFee(uint256 newFeeBps) external {
        require(msg.sender == MERCHANT, "Only merchant");
        require(newFeeBps <= 1000, "Fee too high (max 10%)");
        
        uint256 oldFee = feeBps;
        feeBps = newFeeBps;
        emit FeeUpdated(oldFee, newFeeBps);
    }

    /// @notice Only merchant can withdraw accumulated fees
    function sweepFees() external {
        require(msg.sender == MERCHANT, "Only merchant");
        
        uint256 bal = USDT.balanceOf(address(this));
        require(bal > 0, "No fees to sweep");
        
        require(USDT.transfer(MERCHANT, bal), "Sweep transfer failed");
        emit FeesSwept(bal);
    }

    /// @notice Emergency withdraw (if USDT contract has issues)
    function emergencyWithdraw(address token) external {
        require(msg.sender == MERCHANT, "Only merchant");
        require(token != address(USDT), "Use sweepFees for USDT");
        
        IERC20 t = IERC20(token);
        uint256 bal = t.balanceOf(address(this));
        require(bal > 0, "No balance");
        
        require(t.transfer(MERCHANT, bal), "Withdraw transfer failed");
    }

    /// @notice Get contract USDT balance (fees accumulated)
    function getFeeBalance() external view returns (uint256) {
        return USDT.balanceOf(address(this));
    }

    /// @notice Get merchant USDT balance
    function getMerchantBalance() external view returns (uint256) {
        return USDT.balanceOf(MERCHANT);
    }
}