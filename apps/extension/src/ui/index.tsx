// SPDX-License-Identifier: GPL-3.0-or-later
import "@ui/styles/styles.css"

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { Component, type ErrorInfo, type ReactNode, StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { HashRouter } from "react-router-dom"

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 4_000 } },
})

class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(_error: Error, _info: ErrorInfo) {}
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ padding: 24, fontFamily: "Inter, sans-serif", color: "#eef4ef" }}>
        <h1 style={{ fontSize: 16, fontWeight: 600 }}>Something went wrong</h1>
        <p style={{ fontSize: 13, color: "#aebfb5" }}>{this.state.error.message}</p>
        <button
          type="button"
          style={{ marginTop: 12, color: "#84ddbd" }}
          onClick={() => location.reload()}
        >
          Reload
        </button>
      </div>
    )
  }
}

export const renderSilt = (app: ReactNode) => {
  const container = document.getElementById("root")
  if (!container) throw new Error("#root element not found.")
  createRoot(container).render(
    <StrictMode>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <HashRouter>{app}</HashRouter>
        </QueryClientProvider>
      </ErrorBoundary>
    </StrictMode>
  )
}
