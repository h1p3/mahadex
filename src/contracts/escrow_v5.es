{
  SELF.R4[SigmaProp].get && OUTPUTS(0).value >= SELF.value - ((SELF.value * 370L) / 10000L)
  ||
  sigmaProp(HEIGHT > SELF.creationHeight + SELF.R6[Int].get)
}
