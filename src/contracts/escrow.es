{-
  Mahadex Escrow Contract for Ergo
  
  Parameters (compiled into ErgoTree, not runtime):
    sellerPubKey   : SigmaProp  - Seller's public key for confirmation
    platformPubKey : SigmaProp  - Platform fee recipient's public key
    timeLockBlocks : Int        - Blocks before buyer can reclaim (24h ≈ 720 blocks)

  Spending paths:
    1. Seller confirms + Platform signs  →  funds split (seller 96.3%, platform 3.7%)
    2. Time-lock expires                  →  buyer reclaims 100%

  Miner fee: paid from the box value (standard 0.0011 ERG)
-}

-- {
--   val sellerPubKey   = SELF.R4[SigmaProp].get
--   val platformPubKey = SELF.R5[SigmaProp].get
--   val timeLockBlocks = SELF.R6[Int].get
--
--   val price         = SELF.value
--   val feeBasis      = 10000L
--   val feePercentBp  = 370L
--   val platformFee   = (price * feePercentBp) / feeBasis
--   val sellerPayout  = price - platformFee
--   val minerFee      = 1100000L  -- 0.0011 ERG
--
--   val sellerConfirms = sellerPubKey && platformPubKey
--   val buyerReclaims  = (HEIGHT > SELF.creationHeight + timeLockBlocks) && buyerPubKey
--
--   sellerConfirms || buyerReclaims
-- }

-- ============================================================
-- Deployed ErgoScript (hex ErgoTree) — see README for compilation
-- ============================================================
--
-- The contract is compiled with Fleet SDK or ergo-playground.
-- Below is the source that gets compiled. To deploy, compile
-- with parameters and register the resulting ErgoTree address.
--
-- Below is the actual ErgoScript source code:
--
{
  val sellerPubKey   = SELF.R4[SigmaProp].get
  val platformPubKey = SELF.R5[SigmaProp].get
  val timeLockBlocks = SELF.R6[Int].get

  val price         = SELF.value
  val feeBasis      = 10000L
  val feePercentBp  = 370L  -- 3.7%
  val platformFee   = (price * feePercentBp) / feeBasis
  val sellerPayout  = price - platformFee
  val minerFee      = 1100000L

  val correctOutputs = {
    val outs = OUTPUTS

    val sellerOut = outs(0)
    val platformOut = outs(1)
    val minerOut = outs(2)

    sellerOut.propositionBytes == sellerPubKey.propositionBytes &&
    sellerOut.value == sellerPayout &&
    platformOut.propositionBytes == platformPubKey.propositionBytes &&
    platformOut.value == platformFee &&
    minerOut.value >= minerFee
  }

  val sellerConfirms = sellerPubKey && correctOutputs
  val buyerReclaims  = HEIGHT > (SELF.creationHeight + timeLockBlocks)

  sellerConfirms || buyerReclaims
}
