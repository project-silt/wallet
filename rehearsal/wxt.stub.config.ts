// A build whose transactions are never signed or sent: when localStorage.siltStub holds a result,
// signing answers with it. For looking at results a live chain won't give on demand. The wallet
// has no such switch: this config edits submit.ts on its way into a build of its own. There
// localStorage.siltStubFactor also takes the place of the chain's NominatorMinRequiredStake.
//
//   cd apps/extension && SILT_BUILD_DIR=<dir> npx wxt build -c ../../rehearsal/wxt.stub.config.ts
import base from "../apps/extension/wxt.config.ts"

if (!process.env.SILT_BUILD_DIR) throw new Error("Set SILT_BUILD_DIR: never build this into dist")

const submitEdits: [string, string][] = [
  [
    "\n): Promise<SendResult> {\n",
    `
): Promise<SendResult> {
  if (localStorage.siltStub) {
    const stub = JSON.parse(localStorage.siltStub)
    hooks.onSubmitted?.(stub.hash)
    return stub
  }
`,
  ],
  [
    "sent: Sent): Promise<SendResult | undefined> {\n",
    "sent: Sent): Promise<SendResult | undefined> {\n  if (localStorage.siltStub) return undefined\n",
  ],
]

const read = 'client.storageOrDefault("SubtensorModule", "NominatorMinRequiredStake")'
// with localStorage.siltStubUnreadable, numbers of these reads come as something toBig refuses
const unreadable = (file: string, value: string): [string, [string, string][]] => [
  file,
  [[`toBig(${value})`, `toBig(localStorage.siltStubUnreadable ? "?" : ${value})`]],
]
const HOOKS = "/src/ui/domains/Staking/hooks/bittensor"
const files: [string, [string, string][]][] = [
  unreadable("/src/ui/state/bittensor.ts", "value"),
  [
    `${HOOKS}/useGetBittensorColdkeyLock.ts`,
    [["if (lock === null)", "if (lock === null && !localStorage.siltStubUnreadable)"]],
  ],
  unreadable(`${HOOKS}/useGetBittensorMinStake.ts`, "min"),
  [
    `${HOOKS}/dTao/useGetSubnets.ts`,
    [
      [
        "toBig(v)]))\n      const emission",
        'toBig(localStorage.siltStubUnreadable ? "?" : v)]))\n      const emission',
      ],
    ],
  ],
  ["/src/ui/silt/submit.ts", submitEdits],
  [
    "/src/ui/domains/Staking/shared/leftoverStake.ts",
    [[read, `localStorage.siltStubFactor ?? ${read}`]],
  ],
]

export default {
  ...base,
  vite: async (env: any) => {
    const config: any = await (base as any).vite(env)
    return {
      ...config,
      plugins: [
        {
          name: "silt-stub-results",
          enforce: "pre",
          transform(code: string, id: string) {
            const edits = files.find(([file]) => id.endsWith(file))?.[1]
            if (!edits) return
            return edits.reduce((text, [from, to]) => {
              if (text.split(from).length !== 2) throw new Error(`${id} changed: ${from}`)
              return text.replace(from, to)
            }, code)
          },
        },
        ...(config.plugins ?? []),
      ],
    }
  },
}
