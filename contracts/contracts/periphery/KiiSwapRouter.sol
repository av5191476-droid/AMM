// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IKiiSwapFactory} from "../interfaces/IKiiSwapFactory.sol";
import {IKiiSwapPair} from "../interfaces/IKiiSwapPair.sol";
import {IWKII} from "../interfaces/IWKII.sol";
import {KiiSwapLibrary} from "../libraries/KiiSwapLibrary.sol";
import {TransferHelper} from "../libraries/TransferHelper.sol";

/// @title KiiSwapRouter
/// @notice Punto de entrada para usuarios: liquidez y swaps con protección de slippage y deadline.
///         Las funciones *KII* aceptan / devuelven el token nativo de KiiChain envolviéndolo en WKII.
contract KiiSwapRouter {
    address public immutable factory;
    address public immutable WKII;

    modifier ensure(uint256 deadline) {
        require(deadline >= block.timestamp, "KiiSwapRouter: EXPIRED");
        _;
    }

    constructor(address _factory, address _wkii) {
        factory = _factory;
        WKII = _wkii;
    }

    receive() external payable {
        require(msg.sender == WKII, "KiiSwapRouter: ONLY_WKII"); // solo vía WKII.withdraw
    }

    // ───────────────────────────── LIQUIDEZ ─────────────────────────────

    function _addLiquidity(
        address tokenA,
        address tokenB,
        uint256 amountADesired,
        uint256 amountBDesired,
        uint256 amountAMin,
        uint256 amountBMin
    ) internal returns (uint256 amountA, uint256 amountB) {
        if (IKiiSwapFactory(factory).getPair(tokenA, tokenB) == address(0)) {
            IKiiSwapFactory(factory).createPair(tokenA, tokenB);
        }
        (uint256 reserveA, uint256 reserveB) = KiiSwapLibrary.getReserves(factory, tokenA, tokenB);
        if (reserveA == 0 && reserveB == 0) {
            (amountA, amountB) = (amountADesired, amountBDesired);
        } else {
            uint256 amountBOptimal = KiiSwapLibrary.quote(amountADesired, reserveA, reserveB);
            if (amountBOptimal <= amountBDesired) {
                require(amountBOptimal >= amountBMin, "KiiSwapRouter: INSUFFICIENT_B_AMOUNT");
                (amountA, amountB) = (amountADesired, amountBOptimal);
            } else {
                uint256 amountAOptimal = KiiSwapLibrary.quote(amountBDesired, reserveB, reserveA);
                assert(amountAOptimal <= amountADesired);
                require(amountAOptimal >= amountAMin, "KiiSwapRouter: INSUFFICIENT_A_AMOUNT");
                (amountA, amountB) = (amountAOptimal, amountBDesired);
            }
        }
    }

    function addLiquidity(
        address tokenA,
        address tokenB,
        uint256 amountADesired,
        uint256 amountBDesired,
        uint256 amountAMin,
        uint256 amountBMin,
        address to,
        uint256 deadline
    ) external ensure(deadline) returns (uint256 amountA, uint256 amountB, uint256 liquidity) {
        (amountA, amountB) = _addLiquidity(tokenA, tokenB, amountADesired, amountBDesired, amountAMin, amountBMin);
        address pair = KiiSwapLibrary.pairFor(factory, tokenA, tokenB);
        TransferHelper.safeTransferFrom(tokenA, msg.sender, pair, amountA);
        TransferHelper.safeTransferFrom(tokenB, msg.sender, pair, amountB);
        liquidity = IKiiSwapPair(pair).mint(to);
    }

    function addLiquidityKII(
        address token,
        uint256 amountTokenDesired,
        uint256 amountTokenMin,
        uint256 amountKIIMin,
        address to,
        uint256 deadline
    ) external payable ensure(deadline) returns (uint256 amountToken, uint256 amountKII, uint256 liquidity) {
        (amountToken, amountKII) =
            _addLiquidity(token, WKII, amountTokenDesired, msg.value, amountTokenMin, amountKIIMin);
        address pair = KiiSwapLibrary.pairFor(factory, token, WKII);
        TransferHelper.safeTransferFrom(token, msg.sender, pair, amountToken);
        IWKII(WKII).deposit{value: amountKII}();
        assert(IWKII(WKII).transfer(pair, amountKII));
        liquidity = IKiiSwapPair(pair).mint(to);
        if (msg.value > amountKII) TransferHelper.safeTransferKII(msg.sender, msg.value - amountKII); // devuelve el sobrante
    }

    function removeLiquidity(
        address tokenA,
        address tokenB,
        uint256 liquidity,
        uint256 amountAMin,
        uint256 amountBMin,
        address to,
        uint256 deadline
    ) public ensure(deadline) returns (uint256 amountA, uint256 amountB) {
        address pair = KiiSwapLibrary.pairFor(factory, tokenA, tokenB);
        IKiiSwapPair(pair).transferFrom(msg.sender, pair, liquidity);
        (uint256 amount0, uint256 amount1) = IKiiSwapPair(pair).burn(to);
        (address token0, ) = KiiSwapLibrary.sortTokens(tokenA, tokenB);
        (amountA, amountB) = tokenA == token0 ? (amount0, amount1) : (amount1, amount0);
        require(amountA >= amountAMin, "KiiSwapRouter: INSUFFICIENT_A_AMOUNT");
        require(amountB >= amountBMin, "KiiSwapRouter: INSUFFICIENT_B_AMOUNT");
    }

    function removeLiquidityKII(
        address token,
        uint256 liquidity,
        uint256 amountTokenMin,
        uint256 amountKIIMin,
        address to,
        uint256 deadline
    ) external ensure(deadline) returns (uint256 amountToken, uint256 amountKII) {
        (amountToken, amountKII) =
            removeLiquidity(token, WKII, liquidity, amountTokenMin, amountKIIMin, address(this), deadline);
        TransferHelper.safeTransfer(token, to, amountToken);
        IWKII(WKII).withdraw(amountKII);
        TransferHelper.safeTransferKII(to, amountKII);
    }

    // ─────────────────────────────── SWAPS ───────────────────────────────

    /// @dev Requiere que amounts[0] ya esté en el primer par.
    function _swap(uint256[] memory amounts, address[] memory path, address _to) internal {
        for (uint256 i; i < path.length - 1; i++) {
            (address input, address output) = (path[i], path[i + 1]);
            (address token0, ) = KiiSwapLibrary.sortTokens(input, output);
            uint256 amountOut = amounts[i + 1];
            (uint256 amount0Out, uint256 amount1Out) =
                input == token0 ? (uint256(0), amountOut) : (amountOut, uint256(0));
            address to = i < path.length - 2 ? KiiSwapLibrary.pairFor(factory, output, path[i + 2]) : _to;
            IKiiSwapPair(KiiSwapLibrary.pairFor(factory, input, output)).swap(
                amount0Out, amount1Out, to, new bytes(0)
            );
        }
    }

    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external ensure(deadline) returns (uint256[] memory amounts) {
        amounts = KiiSwapLibrary.getAmountsOut(factory, amountIn, path);
        require(amounts[amounts.length - 1] >= amountOutMin, "KiiSwapRouter: INSUFFICIENT_OUTPUT_AMOUNT");
        TransferHelper.safeTransferFrom(path[0], msg.sender, KiiSwapLibrary.pairFor(factory, path[0], path[1]), amounts[0]);
        _swap(amounts, path, to);
    }

    function swapTokensForExactTokens(
        uint256 amountOut,
        uint256 amountInMax,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external ensure(deadline) returns (uint256[] memory amounts) {
        amounts = KiiSwapLibrary.getAmountsIn(factory, amountOut, path);
        require(amounts[0] <= amountInMax, "KiiSwapRouter: EXCESSIVE_INPUT_AMOUNT");
        TransferHelper.safeTransferFrom(path[0], msg.sender, KiiSwapLibrary.pairFor(factory, path[0], path[1]), amounts[0]);
        _swap(amounts, path, to);
    }

    function swapExactKIIForTokens(uint256 amountOutMin, address[] calldata path, address to, uint256 deadline)
        external
        payable
        ensure(deadline)
        returns (uint256[] memory amounts)
    {
        require(path[0] == WKII, "KiiSwapRouter: INVALID_PATH");
        amounts = KiiSwapLibrary.getAmountsOut(factory, msg.value, path);
        require(amounts[amounts.length - 1] >= amountOutMin, "KiiSwapRouter: INSUFFICIENT_OUTPUT_AMOUNT");
        IWKII(WKII).deposit{value: amounts[0]}();
        assert(IWKII(WKII).transfer(KiiSwapLibrary.pairFor(factory, path[0], path[1]), amounts[0]));
        _swap(amounts, path, to);
    }

    function swapExactTokensForKII(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external ensure(deadline) returns (uint256[] memory amounts) {
        require(path[path.length - 1] == WKII, "KiiSwapRouter: INVALID_PATH");
        amounts = KiiSwapLibrary.getAmountsOut(factory, amountIn, path);
        require(amounts[amounts.length - 1] >= amountOutMin, "KiiSwapRouter: INSUFFICIENT_OUTPUT_AMOUNT");
        TransferHelper.safeTransferFrom(path[0], msg.sender, KiiSwapLibrary.pairFor(factory, path[0], path[1]), amounts[0]);
        _swap(amounts, path, address(this));
        IWKII(WKII).withdraw(amounts[amounts.length - 1]);
        TransferHelper.safeTransferKII(to, amounts[amounts.length - 1]);
    }

    function swapKIIForExactTokens(uint256 amountOut, address[] calldata path, address to, uint256 deadline)
        external
        payable
        ensure(deadline)
        returns (uint256[] memory amounts)
    {
        require(path[0] == WKII, "KiiSwapRouter: INVALID_PATH");
        amounts = KiiSwapLibrary.getAmountsIn(factory, amountOut, path);
        require(amounts[0] <= msg.value, "KiiSwapRouter: EXCESSIVE_INPUT_AMOUNT");
        IWKII(WKII).deposit{value: amounts[0]}();
        assert(IWKII(WKII).transfer(KiiSwapLibrary.pairFor(factory, path[0], path[1]), amounts[0]));
        _swap(amounts, path, to);
        if (msg.value > amounts[0]) TransferHelper.safeTransferKII(msg.sender, msg.value - amounts[0]);
    }

    // ───────────────────────────── LECTURAS ─────────────────────────────

    function quote(uint256 amountA, uint256 reserveA, uint256 reserveB) external pure returns (uint256) {
        return KiiSwapLibrary.quote(amountA, reserveA, reserveB);
    }

    function getAmountOut(uint256 amountIn, uint256 reserveIn, uint256 reserveOut) external pure returns (uint256) {
        return KiiSwapLibrary.getAmountOut(amountIn, reserveIn, reserveOut);
    }

    function getAmountIn(uint256 amountOut, uint256 reserveIn, uint256 reserveOut) external pure returns (uint256) {
        return KiiSwapLibrary.getAmountIn(amountOut, reserveIn, reserveOut);
    }

    function getAmountsOut(uint256 amountIn, address[] calldata path) external view returns (uint256[] memory) {
        return KiiSwapLibrary.getAmountsOut(factory, amountIn, path);
    }

    function getAmountsIn(uint256 amountOut, address[] calldata path) external view returns (uint256[] memory) {
        return KiiSwapLibrary.getAmountsIn(factory, amountOut, path);
    }
}
