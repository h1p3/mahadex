{
  val sellerPK   = SELF.R4[SigmaProp].get
  val buyerPK    = SELF.R5[SigmaProp].get
  val mediatorPK = SELF.R6[SigmaProp].get
  val state      = SELF.R7[Int].get
  val deadline   = SELF.R8[Int].get

  val price = SELF.value

  val successPath = allOf(Coll(
    buyerPK || (state == 1 && HEIGHT > deadline),
    OUTPUTS(0).propositionBytes == sellerPK.propBytes,
    OUTPUTS(0).value >= price - 1100000L
  ))

  val refundPath = allOf(Coll(
    sellerPK || (state == 0 && HEIGHT > deadline),
    OUTPUTS(0).propositionBytes == buyerPK.propBytes,
    OUTPUTS(0).value >= price - 1100000L
  ))

  val disputePath = allOf(Coll(
    mediatorPK,
    state == 2,
    OUTPUTS(0).propositionBytes == sellerPK.propBytes,
    OUTPUTS(1).propositionBytes == buyerPK.propBytes,
    OUTPUTS(0).value + OUTPUTS(1).value >= price - 1100000L
  ))

  val mutualPath = sellerPK && buyerPK

  successPath || refundPath || disputePath || mutualPath
}
