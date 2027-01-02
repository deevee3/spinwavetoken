/* STANZA wallet and buy configuration.
   Turn-on is one config change after the checklist in the payment plan:
   set buyEnabled true AND fill quoteEndpoint with a verified quote service
   for the activated pool or the deployed sale contract. With buyEnabled
   false, or quoteEndpoint empty, the public page stays coming soon and no
   buy transaction can be constructed. */
window.STANZA_CONFIG = {
  buyEnabled: false,
  mode: "pool", /* "pool" or "sale" */
  chainId: 8453,
  chainIdHex: "0x2105",
  chainName: "Base",
  rpcUrl: "https://mainnet.base.org",
  explorerUrl: "https://basescan.org",
  stanza: {
    address: "0xf629f16ba91086e266accc417d10742f76207ba3",
    symbol: "STANZA",
    decimals: 18
  },
  quoteToken: {
    address: "0xf3081494b87e8d5fb7960f066e931d1d0e6e3d67",
    symbol: "wTAO",
    decimals: 18
  },
  /* Required before enabling. POST JSON:
     {chainId, mode, tokenIn, tokenOut, amountIn, slippageBps, recipient}
     Must return JSON:
     {amountOut, priceImpactBps,
      approval: {token, spender, amount} | null,
      tx: {to, data, value}}
     amountIn and amountOut are integer strings in smallest units. */
  quoteEndpoint: "",
  defaultSlippageBps: 100,
  maxSlippageBps: 500,
  maxPriceImpactBps: 500,
  licenseUrl: "https://crosschain.spinwave.tech/checkout",
  licenseLookupUrl: "https://crosschain.spinwave.tech/lookup"
};
