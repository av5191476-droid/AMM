// KiiSwap dApp — vanilla ES modules + ethers v6.
import { ethers } from "https://cdn.jsdelivr.net/npm/ethers@6.13.4/+esm";
import { NETWORKS, DEFAULT_CHAIN_ID, DEFAULT_TOKENS, NATIVE, DEFAULT_SLIPPAGE_BPS, DEADLINE_MINUTES } from "./config.js";
import { DEPLOYMENTS } from "./deployments.js";
import { ERC20_ABI, WKII_ABI, FACTORY_ABI, PAIR_ABI, ROUTER_ABI } from "./abis.js";
import { getAmountOut, quote, minWithSlippage, priceImpactBps } from "./amm-math.js";

// ─────────────────────────── estado ───────────────────────────
const state = {
  chainId: DEFAULT_CHAIN_ID,
  account: null,
  browserProvider: null,
  signer: null,
  tokens: [],          // [{ address | NATIVE, symbol, decimals }]
  pairs: [],           // [{ address, token0, token1, reserve0, reserve1, totalSupply }]
  swapQuote: null,
};

const $ = (id) => document.getElementById(id);
const net = () => NETWORKS[state.chainId];
const dep = () => DEPLOYMENTS[state.chainId];
const lower = (a) => (a === NATIVE ? NATIVE : a.toLowerCase());

// ─────────────────────────── utilidades UI ───────────────────────────
function toast(msg, kind = "", link = "") {
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = msg;
  if (link) {
    const a = document.createElement("a");
    a.href = link; a.target = "_blank"; a.rel = "noopener"; a.textContent = " Ver en explorer ↗";
    el.appendChild(a);
  }
  $("toasts").appendChild(el);
  setTimeout(() => el.remove(), 8000);
}

function banner(msg) {
  const b = $("banner");
  if (!msg) return b.classList.add("hidden");
  b.textContent = msg;
  b.classList.remove("hidden");
}

function fmt(value, decimals = 18, max = 6) {
  const s = ethers.formatUnits(value, decimals);
  const [i, d = ""] = s.split(".");
  const trimmed = d.slice(0, max).replace(/0+$/, "");
  return (BigInt(i) >= 1000n ? Number(i).toLocaleString("es-CO") : i) + (trimmed ? "," + trimmed : "");
}

function parse(str, decimals) {
  const clean = (str || "").trim().replace(",", ".");
  if (!clean || Number(clean) <= 0 || isNaN(Number(clean))) return 0n;
  try { return ethers.parseUnits(clean, decimals); } catch { return 0n; }
}

function slippageBps() {
  const v = Number($("slippage").value);
  return Number.isFinite(v) && v > 0 && v < 50 ? Math.round(v * 100) : DEFAULT_SLIPPAGE_BPS;
}

const deadline = () => Math.floor(Date.now() / 1000) + DEADLINE_MINUTES * 60;

function storageGet(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* almacenamiento no disponible */ }
}

// ─────────────────────────── proveedores / contratos ───────────────────────────
function readProvider() {
  if (state.browserProvider && state.walletChainId === state.chainId) return state.browserProvider;
  return new ethers.JsonRpcProvider(net().rpcUrls[0], state.chainId, { staticNetwork: true });
}
const contract = (addr, abi, write = false) => new ethers.Contract(addr, abi, write ? state.signer : readProvider());
const routerC = (w) => contract(dep().router, ROUTER_ABI, w);
const factoryC = () => contract(dep().factory, FACTORY_ABI);

const wrapAddr = (a) => (a === NATIVE ? dep().WKII : a);
const tokenBy = (addr) => state.tokens.find((t) => lower(t.address) === lower(addr));

async function ensureToken(address) {
  const existing = tokenBy(address);
  if (existing) return existing;
  const c = contract(address, ERC20_ABI);
  const [symbol, decimals] = await Promise.all([c.symbol().catch(() => "???"), c.decimals().catch(() => 18n)]);
  const t = { address: ethers.getAddress(address), symbol, decimals: Number(decimals) };
  state.tokens.push(t);
  return t;
}

async function balanceOf(token) {
  if (!state.account) return null;
  if (token.address === NATIVE) return readProvider().getBalance(state.account);
  return contract(token.address, ERC20_ABI).balanceOf(state.account);
}

// ─────────────────────────── wallet ───────────────────────────
async function switchToSelectedChain() {
  const n = net();
  const hex = "0x" + state.chainId.toString(16);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (err) {
    if (err.code === 4902 || err?.data?.originalError?.code === 4902) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: hex,
          chainName: n.name,
          rpcUrls: n.rpcUrls,
          nativeCurrency: n.nativeCurrency,
          blockExplorerUrls: n.explorer ? [n.explorer] : [],
        }],
      });
    } else throw err;
  }
}

async function connect() {
  if (!window.ethereum) {
    toast("No se detectó una wallet EVM. Instala MetaMask, Keplr (EVM) o Bybit Wallet.", "err");
    return;
  }
  try {
    await window.ethereum.request({ method: "eth_requestAccounts" });
    await switchToSelectedChain();
    await refreshWallet();
  } catch (err) {
    toast(err.shortMessage || err.message || "Conexión rechazada", "err");
  }
}

async function refreshWallet() {
  if (!window.ethereum) return;
  state.browserProvider = new ethers.BrowserProvider(window.ethereum, "any");
  const accounts = await state.browserProvider.send("eth_accounts", []);
  state.account = accounts[0] ? ethers.getAddress(accounts[0]) : null;
  state.walletChainId = Number((await state.browserProvider.getNetwork()).chainId);
  state.signer = state.account ? await state.browserProvider.getSigner() : null;
  $("connectBtn").textContent = state.account
    ? `${state.account.slice(0, 6)}…${state.account.slice(-4)}`
    : "Conectar wallet";
  if (state.account && state.walletChainId !== state.chainId) {
    banner(`Tu wallet está en otra red (chainId ${state.walletChainId}). Pulsa "Conectar wallet" para cambiar a ${net().name}.`);
  } else {
    checkDeployment();
  }
  await Promise.all([updateSwap(), updateLiquidityForm(), renderPositions()]);
}

function checkDeployment() {
  if (!dep()) {
    banner(`KiiSwap aún no está desplegado en ${net().name}. Ejecuta "npm run deploy:${net().key === "kiiMainnet" ? "mainnet" : "testnet"}" en /contracts.`);
    return false;
  }
  banner(net().testnet && state.chainId !== 31337 ? "Estás en Testnet Oro: los tokens no tienen valor real." : "");
  return true;
}

// ─────────────────────────── tokens y pools ───────────────────────────
function baseTokens() {
  const list = [{ address: NATIVE, symbol: "KII", decimals: 18 }];
  if (dep()) list.push({ address: dep().WKII, symbol: "WKII", decimals: 18 });
  for (const t of DEFAULT_TOKENS[state.chainId] || []) list.push({ ...t });
  for (const t of storageGet(`kiiswap.tokens.${state.chainId}`, [])) list.push(t);
  return list;
}

async function loadPools() {
  state.pairs = [];
  if (!dep()) return renderPools();
  try {
    const f = factoryC();
    const n = Math.min(Number(await f.allPairsLength()), 200);
    const addrs = await Promise.all([...Array(n).keys()].map((i) => f.allPairs(i)));
    state.pairs = await Promise.all(addrs.map(async (address) => {
      const p = contract(address, PAIR_ABI);
      const [token0, token1, [reserve0, reserve1], totalSupply] =
        await Promise.all([p.token0(), p.token1(), p.getReserves(), p.totalSupply()]);
      await Promise.all([ensureToken(token0), ensureToken(token1)]);
      return { address, token0, token1, reserve0, reserve1, totalSupply };
    }));
  } catch (err) {
    console.error(err);
    toast("No se pudieron leer los pools desde el RPC.", "err");
  }
  renderTokenSelects();
  renderPools();
}

function findPair(a, b) {
  const [x, y] = [wrapAddr(a).toLowerCase(), wrapAddr(b).toLowerCase()];
  return state.pairs.find((p) => {
    const [t0, t1] = [p.token0.toLowerCase(), p.token1.toLowerCase()];
    return (t0 === x && t1 === y) || (t0 === y && t1 === x);
  });
}

function reservesFor(pair, tokenIn) {
  return pair.token0.toLowerCase() === wrapAddr(tokenIn).toLowerCase()
    ? [pair.reserve0, pair.reserve1]
    : [pair.reserve1, pair.reserve0];
}

function renderTokenSelects() {
  const ids = ["swapTokenIn", "swapTokenOut", "liqTokenA", "liqTokenB"];
  ids.forEach((id, idx) => {
    const sel = $(id);
    const prev = sel.value;
    sel.innerHTML = "";
    for (const t of state.tokens) {
      const o = document.createElement("option");
      o.value = t.address; o.textContent = t.symbol;
      sel.appendChild(o);
    }
    if (prev && tokenBy(prev)) sel.value = prev;
    else if (idx % 2 === 1 && state.tokens.length > 1) sel.value = state.tokens[Math.min(2, state.tokens.length - 1)].address;
  });
}

function renderPools() {
  const body = $("poolsBody");
  if (!dep()) { body.innerHTML = `<tr><td colspan="5" class="muted">Sin despliegue en esta red.</td></tr>`; return; }
  if (!state.pairs.length) { body.innerHTML = `<tr><td colspan="5" class="muted">Aún no hay pools. Crea el primero en «Liquidez».</td></tr>`; return; }
  body.innerHTML = "";
  for (const p of state.pairs) {
    const t0 = tokenBy(p.token0), t1 = tokenBy(p.token1);
    const price = p.reserve0 > 0n
      ? Number(ethers.formatUnits(p.reserve1, t1.decimals)) / Number(ethers.formatUnits(p.reserve0, t0.decimals))
      : 0;
    const tr = document.createElement("tr");
    tr.innerHTML = `<td><b>${t0.symbol}/${t1.symbol}</b></td>
      <td>${fmt(p.reserve0, t0.decimals, 4)} ${t0.symbol}</td>
      <td>${fmt(p.reserve1, t1.decimals, 4)} ${t1.symbol}</td>
      <td>1 ${t0.symbol} = ${price.toPrecision(6)} ${t1.symbol}</td>
      <td class="mono">${p.address.slice(0, 10)}…</td>`;
    body.appendChild(tr);
  }
}

// ─────────────────────────── approvals ───────────────────────────
async function ensureAllowance(tokenAddr, amount, spender) {
  if (tokenAddr === NATIVE) return;
  const c = contract(tokenAddr, ERC20_ABI, true);
  const current = await c.allowance(state.account, spender);
  if (current >= amount) return;
  const sym = tokenBy(tokenAddr)?.symbol || "token";
  toast(`Aprobando ${sym}…`);
  await sendTx(() => c.approve(spender, ethers.MaxUint256), `${sym} aprobado`);
}

async function sendTx(fn, okMsg) {
  const tx = await fn();
  toast("Transacción enviada…", "", net().explorerTx(tx.hash));
  const rc = await tx.wait();
  if (rc.status !== 1) throw new Error("La transacción falló");
  toast(okMsg, "ok", net().explorerTx(tx.hash));
  return rc;
}

// ─────────────────────────── SWAP ───────────────────────────
function buildRoute(tIn, tOut) {
  const a = wrapAddr(tIn), b = wrapAddr(tOut), w = dep().WKII;
  if (findPair(a, b)) return [a, b];
  if (lower(a) !== lower(w) && lower(b) !== lower(w) && findPair(a, w) && findPair(w, b)) return [a, w, b];
  return null;
}

async function updateSwap() {
  const btn = $("swapBtn");
  const tIn = tokenBy($("swapTokenIn").value), tOut = tokenBy($("swapTokenOut").value);
  state.swapQuote = null;
  $("swapAmountOut").value = "";
  ["swapRoute", "swapPrice", "swapImpact", "swapMin"].forEach((id) => ($(id).textContent = "–"));
  $("swapImpact").classList.remove("warn");

  if (tIn) balanceOf(tIn).then((b) => ($("swapBalIn").textContent = b == null ? "Saldo: –" : `Saldo: ${fmt(b, tIn.decimals)}`));
  if (tOut) balanceOf(tOut).then((b) => ($("swapBalOut").textContent = b == null ? "Saldo: –" : `Saldo: ${fmt(b, tOut.decimals)}`));

  const setBtn = (text, enabled = false) => { btn.textContent = text; btn.disabled = !enabled; };
  if (!state.account) return setBtn("Conecta tu wallet");
  if (!dep()) return setBtn("Sin despliegue en esta red");
  if (!tIn || !tOut || lower(tIn.address) === lower(tOut.address)) return setBtn("Selecciona dos tokens distintos");

  const amountIn = parse($("swapAmountIn").value, tIn.decimals);
  if (amountIn === 0n) return setBtn("Introduce una cantidad");

  // KII ⇄ WKII es wrap/unwrap 1:1
  const isWrap = tIn.address === NATIVE && lower(tOut.address) === lower(dep().WKII);
  const isUnwrap = tOut.address === NATIVE && lower(tIn.address) === lower(dep().WKII);
  if (isWrap || isUnwrap) {
    $("swapAmountOut").value = ethers.formatUnits(amountIn, 18);
    state.swapQuote = { kind: isWrap ? "wrap" : "unwrap", amountIn };
    $("swapRoute").textContent = isWrap ? "Wrap KII → WKII" : "Unwrap WKII → KII";
    return setBtn(isWrap ? "Wrap" : "Unwrap", true);
  }

  const path = buildRoute(tIn.address, tOut.address);
  if (!path) return setBtn("No hay liquidez para este par");

  let amount = amountIn, impact = 0n;
  try {
    for (let i = 0; i < path.length - 1; i++) {
      const [rIn, rOut] = reservesFor(findPair(path[i], path[i + 1]), path[i]);
      impact += priceImpactBps(amount, rIn, rOut);
      amount = getAmountOut(amount, rIn, rOut);
    }
  } catch { return setBtn("Liquidez insuficiente"); }

  const min = minWithSlippage(amount, slippageBps());
  state.swapQuote = { kind: "swap", amountIn, amountOut: amount, min, path, tIn, tOut };

  $("swapAmountOut").value = ethers.formatUnits(amount, tOut.decimals);
  $("swapRoute").textContent = path.map((a) => tokenBy(a)?.symbol || "?").join(" → ");
  const px = Number(ethers.formatUnits(amount, tOut.decimals)) / Number(ethers.formatUnits(amountIn, tIn.decimals));
  $("swapPrice").textContent = `1 ${tIn.symbol} ≈ ${px.toPrecision(6)} ${tOut.symbol}`;
  $("swapImpact").textContent = `${(Number(impact) / 100).toFixed(2)} %`;
  if (impact > 500n) $("swapImpact").classList.add("warn");
  $("swapMin").textContent = `${fmt(min, tOut.decimals)} ${tOut.symbol}`;

  const bal = await balanceOf(tIn);
  if (bal != null && bal < amountIn) return setBtn(`Saldo de ${tIn.symbol} insuficiente`);
  setBtn(impact > 1500n ? "Swap (impacto alto)" : "Swap", true);
}

async function doSwap() {
  const q = state.swapQuote;
  if (!q) return;
  const btn = $("swapBtn");
  btn.disabled = true;
  try {
    if (q.kind === "wrap" || q.kind === "unwrap") {
      const w = contract(dep().WKII, WKII_ABI, true);
      await sendTx(
        () => (q.kind === "wrap" ? w.deposit({ value: q.amountIn }) : w.withdraw(q.amountIn)),
        q.kind === "wrap" ? "KII envuelto" : "WKII desenvuelto"
      );
    } else {
      const r = routerC(true);
      const routerAddr = dep().router;
      if (q.tIn.address === NATIVE) {
        await sendTx(() => r.swapExactKIIForTokens(q.min, q.path, state.account, deadline(), { value: q.amountIn }), "Swap completado");
      } else if (q.tOut.address === NATIVE) {
        await ensureAllowance(q.tIn.address, q.amountIn, routerAddr);
        await sendTx(() => r.swapExactTokensForKII(q.amountIn, q.min, q.path, state.account, deadline()), "Swap completado");
      } else {
        await ensureAllowance(q.tIn.address, q.amountIn, routerAddr);
        await sendTx(() => r.swapExactTokensForTokens(q.amountIn, q.min, q.path, state.account, deadline()), "Swap completado");
      }
    }
    $("swapAmountIn").value = "";
    await loadPools();
  } catch (err) {
    console.error(err);
    toast(err.shortMessage || err.reason || err.message, "err");
  } finally {
    await updateSwap();
  }
}

// ─────────────────────────── LIQUIDEZ ───────────────────────────
async function updateLiquidityForm(source = "A") {
  const btn = $("addLiqBtn");
  const tA = tokenBy($("liqTokenA").value), tB = tokenBy($("liqTokenB").value);
  const setBtn = (text, enabled = false) => { btn.textContent = text; btn.disabled = !enabled; };

  if (tA) balanceOf(tA).then((b) => ($("liqBalA").textContent = b == null ? "Saldo: –" : `Saldo: ${fmt(b, tA.decimals)}`));
  if (tB) balanceOf(tB).then((b) => ($("liqBalB").textContent = b == null ? "Saldo: –" : `Saldo: ${fmt(b, tB.decimals)}`));

  if (!state.account) return setBtn("Conecta tu wallet");
  if (!dep()) return setBtn("Sin despliegue en esta red");
  if (!tA || !tB || lower(wrapAddr(tA.address)) === lower(wrapAddr(tB.address))) return setBtn("Selecciona dos tokens distintos");
  if (tA.address === NATIVE && tB.address === NATIVE) return setBtn("Selecciona dos tokens distintos");

  const pair = findPair(tA.address, tB.address);
  if (pair && pair.reserve0 > 0n) {
    const [rA, rB] = reservesFor(pair, tA.address);
    if (source === "A") {
      const a = parse($("liqAmountA").value, tA.decimals);
      $("liqAmountB").value = a > 0n ? ethers.formatUnits(quote(a, rA, rB), tB.decimals) : "";
    } else {
      const b = parse($("liqAmountB").value, tB.decimals);
      $("liqAmountA").value = b > 0n ? ethers.formatUnits(quote(b, rB, rA), tA.decimals) : "";
    }
    const px = Number(ethers.formatUnits(rB, tB.decimals)) / Number(ethers.formatUnits(rA, tA.decimals));
    $("liqInfo").textContent = `Precio del pool: 1 ${tA.symbol} = ${px.toPrecision(6)} ${tB.symbol}`;
  } else {
    $("liqInfo").textContent = "Este pool no existe: tu depósito fijará el precio inicial. Revisa la proporción con cuidado.";
  }

  const a = parse($("liqAmountA").value, tA.decimals), b = parse($("liqAmountB").value, tB.decimals);
  if (a === 0n || b === 0n) return setBtn("Introduce cantidades");
  const [balA, balB] = await Promise.all([balanceOf(tA), balanceOf(tB)]);
  if (balA < a) return setBtn(`Saldo de ${tA.symbol} insuficiente`);
  if (balB < b) return setBtn(`Saldo de ${tB.symbol} insuficiente`);
  setBtn(pair ? "Añadir liquidez" : "Crear pool y añadir liquidez", true);
}

async function addLiquidity() {
  const tA = tokenBy($("liqTokenA").value), tB = tokenBy($("liqTokenB").value);
  const a = parse($("liqAmountA").value, tA.decimals), b = parse($("liqAmountB").value, tB.decimals);
  const s = slippageBps();
  const r = routerC(true), routerAddr = dep().router;
  $("addLiqBtn").disabled = true;
  try {
    if (tA.address === NATIVE || tB.address === NATIVE) {
      const [tok, amtTok, amtKii] = tA.address === NATIVE ? [tB, b, a] : [tA, a, b];
      await ensureAllowance(tok.address, amtTok, routerAddr);
      await sendTx(() => r.addLiquidityKII(
        tok.address, amtTok, minWithSlippage(amtTok, s), minWithSlippage(amtKii, s), state.account, deadline(), { value: amtKii }
      ), "Liquidez añadida");
    } else {
      await ensureAllowance(tA.address, a, routerAddr);
      await ensureAllowance(tB.address, b, routerAddr);
      await sendTx(() => r.addLiquidity(
        tA.address, tB.address, a, b, minWithSlippage(a, s), minWithSlippage(b, s), state.account, deadline()
      ), "Liquidez añadida");
    }
    $("liqAmountA").value = ""; $("liqAmountB").value = "";
    await loadPools();
    await renderPositions();
  } catch (err) {
    console.error(err);
    toast(err.shortMessage || err.reason || err.message, "err");
  } finally {
    await updateLiquidityForm();
  }
}

async function renderPositions() {
  const box = $("positions");
  if (!state.account) { box.innerHTML = `<p class="muted">Conecta tu wallet para ver tus posiciones.</p>`; return; }
  if (!dep()) { box.innerHTML = `<p class="muted">Sin despliegue en esta red.</p>`; return; }
  const rows = [];
  for (const p of state.pairs) {
    const lp = await contract(p.address, PAIR_ABI).balanceOf(state.account);
    if (lp > 0n) rows.push({ p, lp });
  }
  if (!rows.length) { box.innerHTML = `<p class="muted">No tienes posiciones de liquidez.</p>`; return; }
  box.innerHTML = "";
  for (const { p, lp } of rows) {
    const t0 = tokenBy(p.token0), t1 = tokenBy(p.token1);
    const share = Number((lp * 1_000_000n) / p.totalSupply) / 10_000;
    const u0 = (lp * p.reserve0) / p.totalSupply, u1 = (lp * p.reserve1) / p.totalSupply;
    const el = document.createElement("div");
    el.className = "position";
    el.innerHTML = `<div><b>${t0.symbol}/${t1.symbol}</b><div class="muted small">
        ${fmt(u0, t0.decimals, 4)} ${t0.symbol} + ${fmt(u1, t1.decimals, 4)} ${t1.symbol} · ${share.toFixed(4)} % del pool</div></div>
      <div><input type="range" min="1" max="100" value="100" aria-label="Porcentaje a retirar" />
        <button class="btn small">Retirar 100 %</button></div>`;
    const range = el.querySelector("input"), btn = el.querySelector("button");
    range.oninput = () => (btn.textContent = `Retirar ${range.value} %`);
    btn.onclick = () => removeLiquidity(p, (lp * BigInt(range.value)) / 100n, btn);
    box.appendChild(el);
  }
}

async function removeLiquidity(p, liquidity, btn) {
  btn.disabled = true;
  try {
    const s = slippageBps();
    const min0 = minWithSlippage((liquidity * p.reserve0) / p.totalSupply, s);
    const min1 = minWithSlippage((liquidity * p.reserve1) / p.totalSupply, s);
    await ensureAllowance(p.address, liquidity, dep().router);
    const r = routerC(true), w = dep().WKII.toLowerCase();
    if (p.token0.toLowerCase() === w || p.token1.toLowerCase() === w) {
      // pool con WKII → se recibe KII nativo
      const isT0W = p.token0.toLowerCase() === w;
      const token = isT0W ? p.token1 : p.token0;
      const [minTok, minKii] = isT0W ? [min1, min0] : [min0, min1];
      await sendTx(() => r.removeLiquidityKII(token, liquidity, minTok, minKii, state.account, deadline()), "Liquidez retirada");
    } else {
      await sendTx(() => r.removeLiquidity(p.token0, p.token1, liquidity, min0, min1, state.account, deadline()), "Liquidez retirada");
    }
    await loadPools();
    await renderPositions();
  } catch (err) {
    console.error(err);
    toast(err.shortMessage || err.reason || err.message, "err");
    btn.disabled = false;
  }
}

// ─────────────────────────── importar token ───────────────────────────
async function importToken() {
  const addr = $("importAddr").value.trim();
  if (!ethers.isAddress(addr)) return toast("Dirección no válida", "err");
  try {
    const t = await ensureToken(addr);
    const key = `kiiswap.tokens.${state.chainId}`;
    const saved = storageGet(key, []);
    if (!saved.some((s) => lower(s.address) === lower(t.address))) storageSet(key, [...saved, t]);
    renderTokenSelects();
    toast(`${t.symbol} importado`, "ok");
    $("importAddr").value = "";
  } catch {
    toast("No se pudo leer el token en esta red", "err");
  }
}

// ─────────────────────────── arranque ───────────────────────────
async function selectNetwork(chainId) {
  state.chainId = Number(chainId);
  state.tokens = baseTokens();
  renderTokenSelects();
  checkDeployment();
  await loadPools();
  if (state.account) {
    if (state.walletChainId !== state.chainId) await connect();
  }
  await Promise.all([updateSwap(), updateLiquidityForm(), renderPositions()]);
}

function initUI() {
  const sel = $("networkSelect");
  for (const [id, n] of Object.entries(NETWORKS)) {
    const o = document.createElement("option");
    o.value = id; o.textContent = n.name;
    sel.appendChild(o);
  }
  sel.value = String(DEFAULT_CHAIN_ID);
  sel.onchange = () => selectNetwork(sel.value);

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.onclick = () => {
      document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
      ["swap", "liquidity", "pools"].forEach((k) => $(`tab-${k}`).classList.toggle("hidden", k !== tab.dataset.tab));
    };
  });

  $("connectBtn").onclick = connect;
  $("swapBtn").onclick = doSwap;
  $("addLiqBtn").onclick = addLiquidity;
  $("refreshPools").onclick = loadPools;
  $("importBtn").onclick = importToken;
  $("flipBtn").onclick = () => {
    const a = $("swapTokenIn").value;
    $("swapTokenIn").value = $("swapTokenOut").value;
    $("swapTokenOut").value = a;
    updateSwap();
  };

  let t;
  const debounce = (fn) => () => { clearTimeout(t); t = setTimeout(fn, 250); };
  ["swapAmountIn", "slippage"].forEach((id) => ($(id).oninput = debounce(updateSwap)));
  ["swapTokenIn", "swapTokenOut"].forEach((id) => ($(id).onchange = updateSwap));
  $("liqAmountA").oninput = debounce(() => updateLiquidityForm("A"));
  $("liqAmountB").oninput = debounce(() => updateLiquidityForm("B"));
  ["liqTokenA", "liqTokenB"].forEach((id) => ($(id).onchange = () => updateLiquidityForm("A")));

  if (window.ethereum) {
    window.ethereum.on?.("accountsChanged", refreshWallet);
    window.ethereum.on?.("chainChanged", refreshWallet);
  }
}

initUI();
selectNetwork(DEFAULT_CHAIN_ID).then(() => refreshWallet().catch(() => {}));
