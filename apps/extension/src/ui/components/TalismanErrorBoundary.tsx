import { Button } from "@ui/components/Button"
import { SiltMonoIcon } from "@ui/theme/logos"
import { Component, type ReactNode } from "react"

type TalismanErrorBoundaryProps = {
  children?: ReactNode
}

type TalismanErrorBoundaryState = {
  hasError: boolean
  error?: unknown
}

export class TalismanErrorBoundary extends Component<
  TalismanErrorBoundaryProps,
  TalismanErrorBoundaryState
> {
  constructor(props: TalismanErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false }
  }

  // an explicit flag rather than gating on the error itself: thrown values may be falsy
  static getDerivedStateFromError(
    error: unknown
  ): Pick<TalismanErrorBoundaryState, "hasError" | "error"> {
    return { hasError: true, error }
  }

  render() {
    if (this.state.hasError) {
      return <ErrorMessage error={this.state.error} />
    }

    return this.props.children
  }
}

function ErrorMessage({ error }: { error: unknown }) {
  const errorMessage = error instanceof Error && error.message ? error.message : "Unknown error"

  return (
    <section className="mx-auto flex h-150 max-h-screen w-100 max-w-screen flex-col overflow-hidden p-10 text-center text-body-secondary">
      <div className="flex w-full grow flex-col items-center justify-center gap-16">
        <h1 className="m-0 font-bold text-3xl text-white">Oops!</h1>
        <SiltMonoIcon className="text-[10rem]" />
        <div className="flex flex-col gap-2">
          <div>Sorry, an error occurred in Silt Wallet</div>
          <div>{errorMessage}</div>
        </div>
      </div>
      <div className="flex w-full shrink-0 flex-col gap-4">
        <Button fullWidth onClick={() => window.close()}>
          Close
        </Button>
      </div>
    </section>
  )
}
