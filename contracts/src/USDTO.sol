// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";

contract USDTO is ERC20, ERC20Permit, Ownable {
    // USDT usa 6 decimales
    constructor(address initialOwner)
        ERC20("USDT", "USDT")
        ERC20Permit("USDT")
        Ownable(initialOwner)
    {
        // Suministro inicial = 0, el owner mintea seg?n necesite
    }

    // Solo owner puede mint (para respaldar 1:1 con USD real)
    function mint(address to, uint256 amount) external onlyOwner {
        require(amount > 0, "Amount > 0");
        _mint(to, amount);
    }

    // Solo owner puede burn (redenci?n)
    function burn(uint256 amount) external onlyOwner {
        require(amount > 0, "Amount > 0");
        _burn(msg.sender, amount);
    }

    // Owner puede quemar de otra cuenta (redenci?n forzada)
    function burnFrom(address from, uint256 amount) external onlyOwner {
        require(amount > 0, "Amount > 0");
        _burn(from, amount);
    }

    // Pausable para emergencias
    bool public paused;

    function pause() external onlyOwner { paused = true; }
    function unpause() external onlyOwner { paused = false; }

    function _update(address from, address to, uint256 value) internal override(ERC20, Ownable) returns (uint256) {
        require(!paused, "Paused");
        return super._update(from, to, value);
    }

    // Rescue para tokens ERC20 enviados por error
    function rescueToken(address token) external onlyOwner {
        require(token != address(this), "Use burn");
        IERC20 t = IERC20(token);
        uint256 bal = t.balanceOf(address(this));
        require(bal > 0, "No balance");
        t.transfer(owner(), bal);
    }
}

interface IERC20 {
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
}