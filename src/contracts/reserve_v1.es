{
  val sellerPK     = SELF.R4[SigmaProp].get
  val platformPK   = SELF.R5[SigmaProp].get
  val mediatorPK   = SELF.R6[SigmaProp].get

  val reserveAmount = SELF.value

  val feeDeduction = allOf(Coll(
    platformPK,
    OUTPUTS(0).propositionBytes == platformPK.propBytes,
    OUTPUTS(0).value >= SELF.value - (SELF.value - OUTPUTS(0).value)
  ))

  val sellerWithdraw = allOf(Coll(
    sellerPK,
    OUTPUTS(0).propositionBytes == sellerPK.propBytes,
    OUTPUTS(0).value >= SELF.value - 1100000L
  ))

  val forfeitOnBadFaith = allOf(Coll(
    platformPK,
    mediatorPK,
    OUTPUTS(0).propositionBytes == platformPK.propBytes
  ))

  feeDeduction || sellerWithdraw || forfeitOnBadFaith
}
