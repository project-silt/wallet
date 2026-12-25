import type { AccountAddPageProps } from "../types"
import { AccountAddMnemonicForm } from "./MnemonicForm"

const AccountAddMnemonicWizard = (props: AccountAddPageProps & { isMined?: boolean }) => (
  // its own form each: words typed for one account are never carried to the other
  <AccountAddMnemonicForm key={props.isMined ? "mined" : "words"} {...props} />
)

export default AccountAddMnemonicWizard
