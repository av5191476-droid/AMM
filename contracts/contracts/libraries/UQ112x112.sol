// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @dev Números de punto fijo binario (Q112.112) para el oráculo TWAP.
library UQ112x112 {
    uint224 internal constant Q112 = 2 ** 112;

    function encode(uint112 y) internal pure returns (uint224 z) {
        z = uint224(y) * Q112; // nunca desborda
    }

    function uqdiv(uint224 x, uint112 y) internal pure returns (uint224 z) {
        z = x / uint224(y);
    }
}
