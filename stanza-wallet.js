/* STANZA wallet component. Progressive enhancement only.
   Connect, Base check, balance read, and add-token work today.
   Buy is feature-flagged off in stanza-config.js until liquidity or a
   sale contract is ready and a verified quote endpoint is configured. */
(function (global) {
  "use strict";

  function parseUnits(value, decimals) {
    var s = String(value == null ? "" : value).trim();
    if (!/^\d+(\.\d+)?$/.test(s)) throw new Error("Enter a positive amount.");
    var parts = s.split(".");
    var frac = (parts[1] || "");
    if (frac.length > decimals) throw new Error("Too many decimal places.");
    var raw = BigInt(parts[0]) * (10n ** BigInt(decimals)) +
      BigInt((frac + "0".repeat(decimals)).slice(0, decimals) || "0");
    if (raw <= 0n) throw new Error("Enter a positive amount.");
    return raw;
  }

  function formatUnits(raw, decimals) {
    var v = BigInt(raw);
    var base = 10n ** BigInt(decimals);
    var whole = v / base;
    var frac = String(v % base).padStart(decimals, "0").replace(/0+$/, "");
    return frac ? whole.toString() + "." + frac.slice(0, 6) : whole.toString();
  }

  function minAmountOut(amountOut, slippageBps) {
    return (BigInt(amountOut) * BigInt(10000 - slippageBps)) / 10000n;
  }

  function assertImpact(priceImpactBps, maxBps) {
    if (priceImpactBps == null || !isFinite(Number(priceImpactBps))) {
      throw new Error("Quote did not report price impact. Buy stays off.");
    }
    if (Number(priceImpactBps) > maxBps) {
      throw new Error("Price impact " + (Number(priceImpactBps) / 100) +
        "% is above the " + (maxBps / 100) + "% guard. Reduce the amount.");
    }
  }

  function padAddress(address) {
    return String(address).toLowerCase().replace(/^0x/, "").padStart(64, "0");
  }
  function padUint(value) {
    return BigInt(value).toString(16).padStart(64, "0");
  }
  function balanceOfData(address) { return "0x70a08231" + padAddress(address); }
  function allowanceData(owner, spender) {
    return "0xdd62ed3e" + padAddress(owner) + padAddress(spender);
  }
  function approveData(spender, amount) {
    return "0x095ea7b3" + padAddress(spender) + padUint(amount);
  }

  var api = {
    parseUnits: parseUnits, formatUnits: formatUnits,
    minAmountOut: minAmountOut, assertImpact: assertImpact,
    balanceOfData: balanceOfData, allowanceData: allowanceData,
    approveData: approveData
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.StanzaWallet = api;
  if (typeof document === "undefined") return;

  var cfg = global.STANZA_CONFIG;
  if (!cfg) return;
  var els = {};
  ["connect", "add", "status", "account", "balance", "amount", "slippage",
   "quote", "buy", "quoteOut", "buyState"].forEach(function (id) {
    els[id] = document.getElementById("stanza-" + id);
  });
  if (!els.connect) return;

  var provider = null, account = null, lastQuote = null;
  var announced = [];
  global.addEventListener("eip6963:announceProvider", function (e) {
    if (e.detail && e.detail.provider) announced.push(e.detail.provider);
  });
  try { global.dispatchEvent(new Event("eip6963:requestProvider")); } catch (e) {}

  function pickProvider() {
    if (announced.length) return announced[0];
    return global.ethereum || null;
  }
  function say(msg) { if (els.status) els.status.textContent = msg; }
  function short(a) { return a.slice(0, 6) + "…" + a.slice(-4); }

  function buyReady() {
    return !!(cfg.buyEnabled && cfg.quoteEndpoint);
  }
  function renderBuyState() {
    if (els.buyState) {
      els.buyState.textContent = buyReady()
        ? "Buying is open. Quotes are live and every transaction needs your wallet approval."
        : "Buying STANZA is coming soon. The pool is not activated yet, so there is no market, no price, and no swap. Connect a wallet to see your balance, or license a work today.";
    }
    if (els.quote) els.quote.disabled = !buyReady();
    if (els.buy) els.buy.disabled = !(buyReady() && lastQuote);
    if (els.amount) els.amount.disabled = !buyReady();
    if (els.slippage) els.slippage.disabled = !buyReady();
  }

  function ensureBase() {
    return provider.request({ method: "eth_chainId" }).then(function (id) {
      if (parseInt(id, 16) === cfg.chainId) return;
      return provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: cfg.chainIdHex }]
      }).catch(function (err) {
        if (err && err.code === 4902) {
          return provider.request({
            method: "wallet_addEthereumChain",
            params: [{
              chainId: cfg.chainIdHex, chainName: cfg.chainName,
              nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
              rpcUrls: [cfg.rpcUrl], blockExplorerUrls: [cfg.explorerUrl]
            }]
          });
        }
        throw err;
      });
    });
  }

  function readBalance() {
    return provider.request({
      method: "eth_call",
      params: [{ to: cfg.stanza.address, data: balanceOfData(account) }, "latest"]
    }).then(function (hex) {
      var bal = formatUnits(BigInt(hex), cfg.stanza.decimals);
      if (els.balance) els.balance.textContent = bal + " STANZA";
      say("Connected on Base. Balance read from the STANZA contract.");
    });
  }

  els.connect.addEventListener("click", function () {
    provider = pickProvider();
    if (!provider) {
      say("No wallet found in this browser. Install Coinbase Wallet, MetaMask, or Rainbow, then reload.");
      return;
    }
    say("Waiting for wallet approval…");
    provider.request({ method: "eth_requestAccounts" })
      .then(function (accounts) {
        account = accounts[0];
        if (els.account) els.account.textContent = short(account);
        els.connect.textContent = "Wallet connected";
        return ensureBase();
      })
      .then(readBalance)
      .catch(function (err) {
        say(err && err.code === 4001
          ? "Connection declined in the wallet. Nothing was shared."
          : "Could not connect. Check the wallet is unlocked and on Base.");
      });
  });

  if (els.add) els.add.addEventListener("click", function () {
    provider = provider || pickProvider();
    if (!provider) { say("No wallet found in this browser."); return; }
    provider.request({
      method: "wallet_watchAsset",
      params: { type: "ERC20", options: {
        address: cfg.stanza.address, symbol: cfg.stanza.symbol,
        decimals: cfg.stanza.decimals } }
    }).then(function () { say("STANZA added to your wallet, or already there."); })
      .catch(function () { say("Add-token was declined or is not supported by this wallet."); });
  });

  function waitReceipt(hash) {
    return provider.request({ method: "eth_getTransactionReceipt", params: [hash] })
      .then(function (r) {
        if (!r) return new Promise(function (res) { setTimeout(res, 3000); })
          .then(function () { return waitReceipt(hash); });
        if (r.status !== "0x1") throw new Error("Transaction failed on Base: " + hash);
        return r;
      });
  }

  if (els.quote) els.quote.addEventListener("click", function () {
    lastQuote = null; renderBuyState();
    if (!buyReady()) { say("Buying is coming soon. No quote is available."); return; }
    if (!account) { say("Connect your wallet first."); return; }
    var amountIn, slippage;
    try {
      amountIn = parseUnits(els.amount.value, cfg.quoteToken.decimals);
      slippage = Math.round(Number(els.slippage.value || cfg.defaultSlippageBps / 100) * 100);
      if (!(slippage >= 0 && slippage <= cfg.maxSlippageBps)) {
        throw new Error("Slippage must be between 0 and " + (cfg.maxSlippageBps / 100) + "%.");
      }
    } catch (e) { say(e.message); return; }
    say("Getting a live quote…");
    fetch(cfg.quoteEndpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chainId: cfg.chainId, mode: cfg.mode,
        tokenIn: cfg.quoteToken.address, tokenOut: cfg.stanza.address,
        amountIn: amountIn.toString(), slippageBps: slippage, recipient: account
      })
    }).then(function (r) {
      if (!r.ok) throw new Error("Quote service returned " + r.status + ".");
      return r.json();
    }).then(function (q) {
      assertImpact(q.priceImpactBps, cfg.maxPriceImpactBps);
      if (!q.amountOut || !q.tx || !q.tx.to || !q.tx.data) {
        throw new Error("Quote was incomplete. Buy stays off.");
      }
      q.amountIn = amountIn.toString();
      q.slippageBps = slippage;
      q.minOut = minAmountOut(q.amountOut, slippage).toString();
      lastQuote = q;
      if (els.quoteOut) {
        els.quoteOut.textContent =
          formatUnits(q.amountIn, cfg.quoteToken.decimals) + " " + cfg.quoteToken.symbol +
          " → about " + formatUnits(q.amountOut, cfg.stanza.decimals) + " STANZA" +
          " · minimum " + formatUnits(q.minOut, cfg.stanza.decimals) +
          " · price impact " + (Number(q.priceImpactBps) / 100) + "%";
      }
      say("Quote ready. Review it, then approve in your wallet.");
      renderBuyState();
    }).catch(function (e) { say(e.message || "Quote failed."); });
  });

  if (els.buy) els.buy.addEventListener("click", function () {
    if (!buyReady() || !lastQuote) { say("Buying is coming soon."); return; }
    var q = lastQuote;
    ensureBase().then(function () {
      if (!q.approval) return null;
      return provider.request({
        method: "eth_call",
        params: [{ to: q.approval.token,
          data: allowanceData(account, q.approval.spender) }, "latest"]
      }).then(function (hex) {
        if (BigInt(hex) >= BigInt(q.approval.amount)) return null;
        say("Approve the token spend in your wallet…");
        return provider.request({
          method: "eth_sendTransaction",
          params: [{ from: account, to: q.approval.token,
            data: approveData(q.approval.spender, q.approval.amount) }]
        }).then(waitReceipt);
      });
    }).then(function () {
      say("Confirm the purchase in your wallet…");
      return provider.request({
        method: "eth_sendTransaction",
        params: [{ from: account, to: q.tx.to, data: q.tx.data,
          value: q.tx.value || "0x0" }]
      });
    }).then(function (hash) {
      say("Transaction sent. Waiting for Base confirmation… " + hash);
      return waitReceipt(hash).then(function () { return hash; });
    }).then(function (hash) {
      say("Confirmed on Base. Transaction " + hash);
      lastQuote = null; renderBuyState();
      return readBalance();
    }).catch(function (err) {
      say(err && err.code === 4001
        ? "Declined in the wallet. No transaction was sent."
        : (err.message || "Purchase failed. No quote was reused."));
      lastQuote = null; renderBuyState();
    });
  });

  renderBuyState();
})(typeof window !== "undefined" ? window : globalThis);
