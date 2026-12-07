/**
 * 兼容旧入口：统一转发到《走神金句库》quotesPool。
 */
export {
  ZOUSEN_QUOTES_POOL as SPIRIT_QUOTES,
  pickQuotesFromPool as pickSpiritQuotes,
  buildQuotesInspirationBlock as buildSpiritQuoteInspirationBlock,
} from "@/lib/quotesPool";
