// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {KiiSwapPair} from "./KiiSwapPair.sol";

/// @title KiiSwapFactory
/// @notice Crea y registra los pares del AMM (un par por combinación de tokens).
contract KiiSwapFactory {
    address public feeTo;
    address public feeToSetter;

    mapping(address => mapping(address => address)) public getPair;
    address[] public allPairs;

    event PairCreated(address indexed token0, address indexed token1, address pair, uint256 allPairsLength);
    event FeeToUpdated(address feeTo);
    event FeeToSetterUpdated(address feeToSetter);

    constructor(address _feeToSetter) {
        require(_feeToSetter != address(0), "KiiSwap: ZERO_ADDRESS");
        feeToSetter = _feeToSetter;
    }

    function allPairsLength() external view returns (uint256) {
        return allPairs.length;
    }

    function createPair(address tokenA, address tokenB) external returns (address pair) {
        require(tokenA != tokenB, "KiiSwap: IDENTICAL_ADDRESSES");
        (address token0, address token1) = tokenA < tokenB ? (tokenA, tokenB) : (tokenB, tokenA);
        require(token0 != address(0), "KiiSwap: ZERO_ADDRESS");
        require(getPair[token0][token1] == address(0), "KiiSwap: PAIR_EXISTS");

        bytes32 salt = keccak256(abi.encodePacked(token0, token1));
        pair = address(new KiiSwapPair{salt: salt}());
        KiiSwapPair(pair).initialize(token0, token1);

        getPair[token0][token1] = pair;
        getPair[token1][token0] = pair;
        allPairs.push(pair);
        emit PairCreated(token0, token1, pair, allPairs.length);
    }

    function setFeeTo(address _feeTo) external {
        require(msg.sender == feeToSetter, "KiiSwap: FORBIDDEN");
        feeTo = _feeTo;
        emit FeeToUpdated(_feeTo);
    }

    function setFeeToSetter(address _feeToSetter) external {
        require(msg.sender == feeToSetter, "KiiSwap: FORBIDDEN");
        require(_feeToSetter != address(0), "KiiSwap: ZERO_ADDRESS");
        feeToSetter = _feeToSetter;
        emit FeeToSetterUpdated(_feeToSetter);
    }
}
