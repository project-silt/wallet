import { LoaderIcon } from "@talismn/icons"
import { formatCompactNumber } from "@ui/domains/TaoDashboard/shared/util"
import { formatPriceValue } from "@ui/silt/chain/units"
import { useTheme } from "@ui/state/theme"
import type { IChartApi, ISeriesApi, SeriesType, UTCTimestamp } from "lightweight-charts"
import { type FC, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { createChartOptions } from "../chartOptions"
import { CHART_LAYOUT, getChartColors, INDICATOR_CONFIG } from "./chartConfig"
import { calculateBollingerBands, calculateRSI, calculateSMA } from "./indicators"
import { PriceChartToolbar } from "./PriceChartToolbar"
import type { IndicatorConfig, OhlcvBar, OhlcvResolution } from "./types"
import { DEFAULT_INDICATORS } from "./types"
import { useOhlcvData } from "./useOhlcvData"

// ────────────────────────────────────────────────────────────────────────────
// Type aliases for cleaner ref declarations
// ────────────────────────────────────────────────────────────────────────────
type ChartApi = IChartApi
type SeriesApi = ISeriesApi<SeriesType>
type PriceLine = ReturnType<SeriesApi["createPriceLine"]>

// ────────────────────────────────────────────────────────────────────────────
// Utility functions
// ────────────────────────────────────────────────────────────────────────────

const formatVolume = (vol: number) => `${formatCompactNumber(vol)} SILT`

/**
 * The axis steps as finely as the last price's digits, and every label, the price line included,
 * has 4 significant digits, as everywhere a price is read (Lee, Dec 15).
 */
const axisFormat = (price: number) => {
  const decimals = Math.max(4, formatPriceValue(price).split(".")[1]?.length ?? 0)
  return { type: "custom", formatter: formatPriceValue, minMove: 1 / 10 ** decimals } as const
}

/** RSI autoscale: always 0–100 range */
const rsiAutoscaleProvider = () => ({
  priceRange: { minValue: 0, maxValue: 100 },
})

// ────────────────────────────────────────────────────────────────────────────
// Chart configuration
// ────────────────────────────────────────────────────────────────────────────

const candlestickOptions = () => {
  const { bullish, bearish } = getChartColors()
  return {
    upColor: bullish,
    downColor: bearish,
    borderUpColor: bullish,
    borderDownColor: bearish,
    wickUpColor: bullish,
    wickDownColor: bearish,
    // the line below is the one label of the current price
    lastValueVisible: false,
    priceLineVisible: false,
  } as const
}

const VOLUME_OPTIONS = {
  priceFormat: { type: "volume" },
  priceScaleId: "", // overlay scale — no visible labels
  lastValueVisible: false,
  priceLineVisible: false,
} as const

// ────────────────────────────────────────────────────────────────────────────
// Component interfaces
// ────────────────────────────────────────────────────────────────────────────

interface PriceChartGraphProps {
  netuid: number
}

export const PriceChartGraph: FC<PriceChartGraphProps> = ({ netuid }) => {
  const { t } = useTranslation()
  const theme = useTheme()
  const [resolution, setResolution] = useState<OhlcvResolution>("60")
  const [indicators, setIndicators] = useState<IndicatorConfig>(DEFAULT_INDICATORS)

  const { bars, isLoading, isError } = useOhlcvData({ netuid, resolution })

  const toggleIndicator = useCallback((key: keyof IndicatorConfig) => {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])

  if (isLoading) {
    return (
      <PriceChartGraphSkeleton
        indicators={indicators}
        toggleIndicator={toggleIndicator}
        resolution={resolution}
        setResolution={setResolution}
      />
    )
  }

  if (isError || bars.length === 0) {
    return (
      <div className="flex h-[400px] items-center justify-center text-body-secondary">
        {isError ? t("Failed to fetch data") : t("This subnet's token hasn't been traded yet")}
      </div>
    )
  }

  return (
    <div className="relative flex size-full flex-col overflow-hidden">
      <PriceChartToolbar
        indicators={indicators}
        toggleIndicator={toggleIndicator}
        resolution={resolution}
        setResolution={setResolution}
        className="my-5 px-12"
      />
      <div className="min-h-0 grow">
        <PriceChartGraphContent
          key={`${netuid}-${resolution}-${theme}`}
          bars={bars}
          indicators={indicators}
        />
      </div>
      <ChartNotice />
    </div>
  )
}

/** What the chart library's licence asks for, below the chart instead of a logo on top of it. */
const ChartNotice = () => {
  const { t } = useTranslation()
  return (
    <div className="flex shrink-0 justify-end px-12 pb-4 text-body-secondary text-tiny">
      <a
        href="https://www.tradingview.com/"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-body-secondary"
      >
        {t("Chart: TradingView Lightweight Charts™, © 2025 TradingView, Inc.")}
      </a>
    </div>
  )
}

const PriceChartGraphSkeleton: FC<{
  indicators: IndicatorConfig
  toggleIndicator: (key: keyof IndicatorConfig) => void
  resolution: OhlcvResolution
  setResolution: (resolution: OhlcvResolution) => void
}> = ({ indicators, toggleIndicator, resolution, setResolution }) => (
  <div className="relative size-full overflow-hidden">
    <div className="absolute inset-x-12 top-5 z-10">
      <PriceChartToolbar
        indicators={indicators}
        toggleIndicator={toggleIndicator}
        resolution={resolution}
        setResolution={setResolution}
      />
    </div>
    <div className="absolute inset-0 flex items-center justify-center">
      <LoaderIcon className="animate-spin-slow text-[40px] text-body-inactive" />
    </div>
  </div>
)

// Internal component that renders the actual chart (no loading handling)
interface PriceChartGraphContentProps {
  bars: OhlcvBar[]
  indicators: IndicatorConfig
}

const PriceChartGraphContent: FC<PriceChartGraphContentProps> = ({ bars, indicators }) => {
  // ── Chart refs (cleaned up on unmount) ────────────────────────────────
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<ChartApi | null>(null)
  const candlestickSeriesRef = useRef<SeriesApi | null>(null)
  const volumeSeriesRef = useRef<SeriesApi | null>(null)
  const rsiSeriesRef = useRef<SeriesApi | null>(null)
  const overlaySeriesRef = useRef<SeriesApi[]>([])
  const priceLineRef = useRef<PriceLine | null>(null)
  const volumeLegendRef = useRef<HTMLDivElement | null>(null)
  const initialFitDoneRef = useRef(false)
  const lcRef = useRef<typeof import("lightweight-charts") | null>(null)
  const [chartReady, setChartReady] = useState(false)

  // Stable refs for scroll handler to avoid stale closures
  const barsCountRef = useRef(bars.length)
  barsCountRef.current = bars.length

  // ── Effect 1: Load library & create chart instance (mount-only) ───────
  useEffect(() => {
    const container = chartContainerRef.current
    if (!container) return
    const colors = getChartColors()

    let cancelled = false
    let resizeObserver: ResizeObserver | undefined
    let onWheel: ((event: WheelEvent) => void) | undefined

    ;(async () => {
      const lc = await import("lightweight-charts")
      if (cancelled) return

      lcRef.current = lc

      const chart = lc.createChart(
        container,
        createChartOptions({
          width: container.clientWidth,
          height: container.clientHeight,
          backgroundColor: colors.background,
          textColor: colors.text,
          gridLineColor: colors.gridLine,
          crosshairColor: colors.crosshair,
          rightPriceScaleMargins: { top: 0.05, bottom: 0.25 },
          hideVerticalGridLines: true,
          handleScale: {
            mouseWheel: false,
            pinch: true,
            axisPressedMouseMove: true,
            axisDoubleClickReset: true,
          },
        })
      )
      const candlestickSeries = chart.addSeries(lc.CandlestickSeries, candlestickOptions())
      const volumeSeries = chart.addSeries(lc.HistogramSeries, VOLUME_OPTIONS)

      chartRef.current = chart
      candlestickSeriesRef.current = candlestickSeries
      volumeSeriesRef.current = volumeSeries

      // ── Volume legend (shows value on hover) ────────────────────────────
      const volumeLegend = document.createElement("div")
      Object.assign(volumeLegend.style, {
        position: "absolute",
        left: "8px",
        zIndex: "10",
        fontSize: "11px",
        lineHeight: "16px",
        color: colors.textSecondary,
        pointerEvents: "none",
        fontFamily: "monospace",
      } satisfies Partial<CSSStyleDeclaration>)
      container.appendChild(volumeLegend)
      volumeLegendRef.current = volumeLegend

      chart.subscribeCrosshairMove((param) => {
        if (volumeSeriesRef.current && volumeLegendRef.current) {
          const volData = param.seriesData?.get(volumeSeriesRef.current) as
            | { value?: number }
            | undefined
          volumeLegendRef.current.textContent =
            volData?.value != null ? `Vol ${formatVolume(volData.value)}` : ""
        }
      })

      onWheel = (event: WheelEvent) => {
        if (!event.deltaY) return

        const visibleRange = chart.timeScale().getVisibleLogicalRange()
        if (!visibleRange) return

        event.preventDefault()

        const currentSpan = visibleRange.to - visibleRange.from
        if (!Number.isFinite(currentSpan) || currentSpan <= 0) return

        const zoomFactor = event.deltaY > 0 ? 1.1 : 0.9
        const minSpan = 10
        const maxSpan = Math.max(barsCountRef.current, minSpan)

        const nextSpan = Math.min(maxSpan, Math.max(minSpan, currentSpan * zoomFactor))
        const rightEdge = visibleRange.to

        chart.timeScale().setVisibleLogicalRange({
          from: rightEdge - nextSpan,
          to: rightEdge,
        })
      }
      container.addEventListener("wheel", onWheel, { passive: false })

      // ── Resize observer ──────────────────────────────────────────────────
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          chart.applyOptions({
            width: entry.contentRect.width,
            height: entry.contentRect.height,
          })
        }
      })
      resizeObserver.observe(container)

      setChartReady(true)
    })()

    return () => {
      cancelled = true
      resizeObserver?.disconnect()
      if (onWheel) {
        container.removeEventListener("wheel", onWheel)
      }
      chartRef.current?.remove()
      chartRef.current = null
      candlestickSeriesRef.current = null
      volumeSeriesRef.current = null
      overlaySeriesRef.current = []
      rsiSeriesRef.current = null
      volumeLegendRef.current = null
      initialFitDoneRef.current = false
      lcRef.current = null
      setChartReady(false)
    }
  }, []) // mount-only — chart lifecycle is independent of data

  // ── Memoised chart & indicator data (recomputed only when bars change) ─
  const chartData = useMemo(() => {
    if (bars.length === 0) return null

    const candleData = bars.map((b) => ({
      time: b.time as UTCTimestamp,
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
    }))

    const volumeData = bars.map((b) => ({
      time: b.time as UTCTimestamp,
      value: b.volume,
      isUp: b.close >= b.open,
    }))

    const closePrices = candleData.map((d) => d.close)
    const times = candleData.map((d) => d.time)

    return {
      candleData,
      volumeData,
      closePrices,
      times,
      sma7:
        closePrices.length >= INDICATOR_CONFIG.sma7.period
          ? calculateSMA(closePrices, INDICATOR_CONFIG.sma7.period)
          : null,
      sma25:
        closePrices.length >= INDICATOR_CONFIG.sma25.period
          ? calculateSMA(closePrices, INDICATOR_CONFIG.sma25.period)
          : null,
      sma99:
        closePrices.length >= INDICATOR_CONFIG.sma99.period
          ? calculateSMA(closePrices, INDICATOR_CONFIG.sma99.period)
          : null,
      bollingerBands:
        closePrices.length >= INDICATOR_CONFIG.bollingerBands.period
          ? calculateBollingerBands(
              closePrices,
              INDICATOR_CONFIG.bollingerBands.period,
              INDICATOR_CONFIG.bollingerBands.stdDev
            )
          : null,
      rsi:
        closePrices.length >= INDICATOR_CONFIG.rsi.period
          ? calculateRSI(closePrices, INDICATOR_CONFIG.rsi.period)
          : null,
    }
  }, [bars])

  // ── Effect 2: update series data when bars / indicators change ────────
  useEffect(() => {
    if (!chartReady) return
    const lc = lcRef.current
    const chart = chartRef.current
    const candlestickSeries = candlestickSeriesRef.current
    const volumeSeries = volumeSeriesRef.current
    if (!lc || !chart || !candlestickSeries || !volumeSeries || !chartData) return

    const { LineSeries, AreaSeries } = lc
    const { candleData, volumeData, times } = chartData
    const colors = getChartColors()

    // ── Remove previous overlay series (indicators, price lines, etc.) ──
    for (const s of overlaySeriesRef.current) {
      try {
        chart.removeSeries(s)
      } catch {
        /* series may already have been removed */
      }
    }
    overlaySeriesRef.current = []
    rsiSeriesRef.current = null

    // ── Primary data ────────────────────────────────────────────────────
    candlestickSeries.applyOptions({ priceFormat: axisFormat(candleData.at(-1)?.close ?? 1) })
    candlestickSeries.setData(candleData)
    volumeSeries.setData(
      volumeData.map(({ isUp, ...bar }) => ({
        ...bar,
        color: `${isUp ? colors.bullish : colors.bearish}80`,
      }))
    )

    const rsiVisible = indicators.rsi && chartData.rsi !== null
    const { VOLUME_RATIO, RSI_RATIO, SECTION_GAP } = CHART_LAYOUT

    // ── Configure layout margins ────────────────────────────────────────
    const bottomMargin = VOLUME_RATIO + SECTION_GAP + (rsiVisible ? RSI_RATIO + SECTION_GAP : 0)
    const volumeTop = 1 - VOLUME_RATIO - (rsiVisible ? SECTION_GAP + RSI_RATIO : 0)
    const volumeBottom = rsiVisible ? SECTION_GAP + RSI_RATIO : 0

    chart.priceScale("right").applyOptions({
      scaleMargins: { top: 0.05, bottom: bottomMargin },
    })

    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: volumeTop, bottom: volumeBottom },
    })

    // ── Update volume legend position ───────────────────────────────────
    if (volumeLegendRef.current) {
      volumeLegendRef.current.style.top = `${volumeTop * 100}%`
    }

    // ── Helper to add line overlays ─────────────────────────────────────
    const addOverlay = (data: (number | null)[], opts: Parameters<typeof chart.addSeries>[1]) => {
      const series = chart.addSeries(LineSeries, {
        priceLineVisible: false,
        lastValueVisible: false,
        ...opts,
      })
      const lineData = times
        .map((time, i) => ({ time, value: data[i] }))
        .filter((d) => d.value !== null) as { time: UTCTimestamp; value: number }[]
      series.setData(lineData)
      overlaySeriesRef.current.push(series)
      return series
    }

    // ── Moving averages ─────────────────────────────────────────────────
    if (indicators.sma7 && chartData.sma7) {
      addOverlay(chartData.sma7, { color: INDICATOR_CONFIG.sma7.color, lineWidth: 1 })
    }

    if (indicators.sma25 && chartData.sma25) {
      addOverlay(chartData.sma25, { color: INDICATOR_CONFIG.sma25.color, lineWidth: 1 })
    }

    if (indicators.sma99 && chartData.sma99) {
      addOverlay(chartData.sma99, { color: INDICATOR_CONFIG.sma99.color, lineWidth: 1 })
    }

    // ── Bollinger Bands ─────────────────────────────────────────────────
    if (indicators.bollingerBands && chartData.bollingerBands) {
      const { color } = INDICATOR_CONFIG.bollingerBands
      const bb = chartData.bollingerBands

      // Area fill from upper band with gradient fading to transparent
      const bbFillSeries = chart.addSeries(AreaSeries, {
        priceScaleId: "right",
        topColor: colors.bollingerBandFill,
        bottomColor: "transparent",
        lineColor: "transparent",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
      })
      const bbUpperData = times
        .map((time, i) => ({ time, value: bb.upper[i] }))
        .filter((d) => d.value !== null) as { time: UTCTimestamp; value: number }[]
      bbFillSeries.setData(bbUpperData)
      overlaySeriesRef.current.push(bbFillSeries)

      // Upper and lower lines (dashed)
      addOverlay(bb.upper, { color: colors.bollingerBandFaded, lineWidth: 1, lineStyle: 2 })
      addOverlay(bb.lower, { color: colors.bollingerBandFaded, lineWidth: 1, lineStyle: 2 })
      // Middle line (solid)
      addOverlay(bb.middle, { color, lineWidth: 1 })
    }

    // ── RSI indicator ───────────────────────────────────────────────────
    if (rsiVisible) {
      const rsiData = chartData.rsi!

      // Band fill (70 → 30 zone)
      const bandFillSeries = chart.addSeries(AreaSeries, {
        topColor: colors.rsiBandTop,
        bottomColor: colors.rsiBandBottom,
        lineColor: "transparent",
        lineWidth: 1,
        lineStyle: 2,
        priceScaleId: "rsi",
        lastValueVisible: false,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
        autoscaleInfoProvider: rsiAutoscaleProvider,
      })
      bandFillSeries.setData(times.map((time) => ({ time, value: 70 })))
      overlaySeriesRef.current.push(bandFillSeries)

      // Configure RSI scale
      chart.priceScale("rsi").applyOptions({
        scaleMargins: { top: 1 - RSI_RATIO, bottom: 0 },
        visible: true,
        alignLabels: true,
      })

      // Mask below 30 to clip the band fill
      const maskSeries = chart.addSeries(AreaSeries, {
        topColor: colors.background,
        bottomColor: colors.background,
        lineColor: "transparent",
        lineWidth: 1,
        lineStyle: 2,
        priceScaleId: "rsi",
        lastValueVisible: false,
        priceLineVisible: false,
        crosshairMarkerVisible: false,
        autoscaleInfoProvider: rsiAutoscaleProvider,
      })
      maskSeries.setData(times.map((time) => ({ time, value: 30 })))
      overlaySeriesRef.current.push(maskSeries)

      // RSI line (renders on top of the band)
      const rsiSeries = chart.addSeries(LineSeries, {
        color: INDICATOR_CONFIG.rsi.color,
        lineWidth: 1,
        priceScaleId: "rsi",
        priceLineVisible: false,
        lastValueVisible: true,
        crosshairMarkerVisible: true,
        priceFormat: { type: "custom", formatter: (v: number) => v.toFixed(0) },
        autoscaleInfoProvider: rsiAutoscaleProvider,
      })
      const rsiLineData = times
        .map((time, i) => ({ time, value: rsiData[i] }))
        .filter((d) => d.value !== null) as { time: UTCTimestamp; value: number }[]
      rsiSeries.setData(rsiLineData)
      overlaySeriesRef.current.push(rsiSeries)
      rsiSeriesRef.current = rsiSeries

      // Threshold lines at 30 and 70 (grey)
      rsiSeries.createPriceLine({
        price: 70,
        color: colors.rsiThreshold,
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: "",
      })
      rsiSeries.createPriceLine({
        price: 30,
        color: colors.rsiThreshold,
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: "",
      })
    }

    // ── Current price line ──────────────────────────────────────────────
    if (priceLineRef.current) {
      try {
        candlestickSeries.removePriceLine(priceLineRef.current)
      } catch {
        /* already removed */
      }
      priceLineRef.current = null
    }
    if (candleData.length > 0) {
      const lastCandle = candleData[candleData.length - 1]
      priceLineRef.current = candlestickSeries.createPriceLine({
        price: lastCandle.close,
        color: colors.currentPrice,
        lineWidth: 1,
        lineStyle: 0,
        axisLabelVisible: true,
        title: "",
      })
    }

    // ── Initial visible range ────────────────────────────────────────────
    if (!initialFitDoneRef.current && candleData.length > 0) {
      const total = candleData.length
      chart.timeScale().setVisibleLogicalRange({
        from: total - CHART_LAYOUT.INITIAL_VISIBLE_CANDLES,
        to: total - 1,
      })
      initialFitDoneRef.current = true
    }
  }, [chartReady, chartData, indicators])

  return (
    <div className="relative size-full">
      <div ref={chartContainerRef} className="absolute inset-0" />
    </div>
  )
}
