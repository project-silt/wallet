import { useBittensorBondWizard } from "../../hooks/useBittensorBondWizard"
import { BittensorBondFollowUp } from "../BittensorBondFollowUp"
import { BittensorStakingPositionSelect } from "./BittensorStakingPositionSelect"
import { BittensorSubnetBondForm } from "./BittensorSubnetBondForm"
import { BittensorSubnetBondReview } from "./BittensorSubnetBondReview"
import { BittensorSubnetSelect } from "./BittensorSubnetSelect"
import { BittensorValidatorSelect } from "./BittensorValidatorSelect"

export const BittensorBondModalRouter = () => {
  const { step } = useBittensorBondWizard()

  switch (step) {
    case "form":
      return <BittensorSubnetBondForm />
    case "select-delegate":
      return <BittensorValidatorSelect />
    case "select-subnet":
      return <BittensorSubnetSelect />
    case "select-position":
      return <BittensorStakingPositionSelect />
    case "review":
      return <BittensorSubnetBondReview />
    case "follow-up":
      return <BittensorBondFollowUp />
  }
}
