import { wordlist } from "@scure/bip39/wordlists/english.js"
import { ChevronLeftIcon } from "@talismn/icons"
import { Button } from "@ui/components/Button"
import {
  canUndo,
  isComplete,
  isUsed,
  pickWord,
  removeSlot,
  startCheck,
  undoLast,
} from "@ui/silt/wordCheck"
import { cn } from "@ui/util/cn"
import { type FC, useCallback, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

const WordSlot = ({
  number,
  active = false,
  error = false,
  word = "",
  onRemove,
}: {
  number: number
  active?: boolean
  error?: boolean
  word?: string
  onRemove: () => void
}) => {
  const { t } = useTranslation()
  const className = cn(
    "whitespace-nowrap rounded-xl bg-black-tertiary px-6 py-3 text-left",
    error
      ? "border border-brand-orange border-dashed text-brand-orange"
      : active || word
        ? "border border-body border-solid text-body"
        : "border border-body-secondary border-dashed text-body-secondary"
  )
  // the word sits one level down, so the offered words stay the only buttons with it as a child
  const content = (
    <span>
      <span className="select-none">{number}. </span>
      <span className="notranslate">{word}</span>
    </span>
  )
  if (!word) return <span className={className}>{content}</span>
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={t("Take out word {{number}}", { number })}
      data-testid="word-slot"
      className={cn(className, "cursor-pointer hover:bg-grey-700")}
    >
      {content}
    </button>
  )
}

const WordOption = ({
  selected = false,
  word,
  onClick,
}: {
  selected?: boolean
  word: string
  onClick: () => void
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={selected}
    className={cn(
      "rounded-xl bg-black-tertiary px-8 py-3 text-body enabled:hover:bg-grey-700 disabled:text-body/20"
    )}
  >
    <span className="notranslate">{word}</span>
  </button>
)

type VerifyProps = {
  mnemonic: string
  onComplete: () => void
  onBack: () => void
  onSkip: () => void
}

export const Verify: FC<VerifyProps> = ({ onComplete, onBack, onSkip, mnemonic }) => {
  const { t } = useTranslation()
  const mnemonicWords = useMemo(() => mnemonic?.split(" "), [mnemonic])
  const [check, setCheck] = useState(() => startCheck(mnemonicWords?.length ?? 0))
  // other words (or words that arrive late) start the check over, as the offered list changes too
  const [checkedWords, setCheckedWords] = useState(mnemonic)
  if (checkedWords !== mnemonic) {
    setCheckedWords(mnemonic)
    setCheck(startCheck(mnemonicWords?.length ?? 0))
  }

  const decoyWords = useMemo(() => {
    if (!mnemonicWords) return []
    const decoys = []
    while (decoys.length < 12) {
      const index = Math.floor(Math.random() * wordlist.length)
      if (!mnemonicWords.includes(wordlist[index])) decoys.push(wordlist[index])
    }
    return decoys
  }, [mnemonicWords])

  const displayWords = useMemo(() => {
    if (!mnemonicWords) return []
    return [...mnemonicWords, ...decoyWords].sort()
  }, [mnemonicWords, decoyWords])

  const handleSelectWord = useCallback(
    (displayIdx: number) => {
      if (!mnemonicWords) return
      setCheck((s) => pickWord(s, displayIdx, mnemonicWords, displayWords))
    },
    [displayWords, mnemonicWords]
  )
  const active = check.slots.indexOf(null)

  if (!mnemonic) return <>{t("No recovery words available")}</>

  return (
    <div>
      <div className="flex flex-col gap-12">
        <div className="flex flex-col gap-8">
          <span className="text-body-secondary">
            {t("Select your recovery words below, in the right order.")}{" "}
            {t("To take a word out again, tap it.")}
          </span>
          <div className="group relative overflow-hidden rounded bg-black-secondary p-2">
            <div
              // four columns at every width: in six, the longest words ran past their slot
              className="grid min-h-31.5 grid-cols-4 gap-4 p-2"
            >
              {!!mnemonicWords &&
                mnemonicWords.map((_, i) => (
                  <WordSlot
                    number={i + 1}
                    word={
                      check.slots[i] !== null && check.slots[i] !== undefined
                        ? mnemonicWords[i]
                        : check.wrong?.slot === i
                          ? displayWords[check.wrong.option]
                          : ""
                    }
                    active={active === i}
                    error={check.wrong?.slot === i}
                    onRemove={() => setCheck((s) => removeSlot(s, i))}
                    // biome-ignore lint/suspicious/noArrayIndexKey: legacy
                    key={`mnemonic-${i}`}
                  />
                ))}
            </div>
          </div>
          <div className="-mt-4 flex justify-end">
            <button
              type="button"
              className="cursor-pointer text-grey-300 hover:text-body disabled:cursor-default disabled:opacity-50 disabled:hover:text-grey-300"
              onClick={() => setCheck(undoLast)}
              disabled={!canUndo(check)}
              data-testid="word-undo"
            >
              {t("Undo")}
            </button>
          </div>
          <div className="flex flex-wrap justify-center gap-4 p-2">
            {!!displayWords &&
              displayWords.map((word, i) => (
                <WordOption
                  // biome-ignore lint/suspicious/noArrayIndexKey: legacy
                  key={`decoyWords-${i}`}
                  onClick={() => handleSelectWord(i)}
                  word={word}
                  selected={isUsed(check, i)}
                />
              ))}
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <Button primary onClick={onComplete} disabled={!isComplete(check)} tabIndex={0}>
            {t("Verify recovery words")}
          </Button>
          <div className="flex w-full items-center justify-between gap-2">
            <button
              className="flex cursor-pointer items-center gap-2 text-grey-300 hover:text-body"
              onClick={onBack}
              type="button"
            >
              <ChevronLeftIcon className="-ml-2" />
              <span>{t("Back")}</span>
            </button>
            <button
              className="cursor-pointer text-grey-300 hover:text-body"
              onClick={onSkip}
              type="button"
            >
              {t("Back up later")}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
