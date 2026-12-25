import { Button, type ButtonProps } from "@ui/components/Button"
import type { FC } from "react"

export const SignApproveButton: FC<ButtonProps> = (props) => (
  <Button {...props} color={props.color ?? "primary"} />
)
