// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @notice Immutable LP-token time lock. No owner, no admin, no early withdrawal.
contract LiquidityLock {
    IERC20 public immutable lpToken;
    address public immutable beneficiary;
    uint256 public unlockTime;
    uint256 public lockedAmount;
    bool public released;

    event Locked(address indexed sender, uint256 amount, uint256 unlockTime);
    event Released(address indexed beneficiary, uint256 amount);
    event Extended(uint256 newUnlockTime);

    constructor(address _lpToken, address _beneficiary, uint256 _unlockTime) {
        require(_lpToken != address(0), "LP token zero");
        require(_beneficiary != address(0), "Beneficiary zero");
        require(_unlockTime > block.timestamp, "Unlock in the past");
        lpToken = IERC20(_lpToken);
        beneficiary = _beneficiary;
        unlockTime = _unlockTime;
    }

    function lock(uint256 amount) external {
        require(!released, "Already released");
        require(amount > 0, "Amount zero");
        require(lpToken.transferFrom(msg.sender, address(this), amount), "Transfer failed");
        lockedAmount += amount;
        emit Locked(msg.sender, amount, unlockTime);
    }

    function release() external {
        require(!released, "Already released");
        require(block.timestamp >= unlockTime, "Still locked");
        require(msg.sender == beneficiary, "Not beneficiary");
        uint256 amount = lpToken.balanceOf(address(this));
        require(amount > 0, "Nothing to release");
        released = true;
        require(lpToken.transfer(beneficiary, amount), "Transfer failed");
        emit Released(beneficiary, amount);
    }

    function extend(uint256 newUnlockTime) external {
        require(msg.sender == beneficiary, "Not beneficiary");
        require(!released, "Already released");
        require(newUnlockTime > unlockTime, "Must extend");
        unlockTime = newUnlockTime;
        emit Extended(newUnlockTime);
    }
}
