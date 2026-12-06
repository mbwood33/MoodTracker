import { Download, Printer, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

import { Button } from '@/components/ui/button';

import {
  buildSmoothPaths,
  formatChartDate,
  type ChartDay,
  type ChartView,
} from './stats-page-utils';
import './mood-chart-dialog.css';

const width = 1200;
const height = 470;
const plot = { left: 68, top: 116, right: 1176, bottom: 405 };
const moodColors = [
  'var(--mood-awful, #c83762)',
  'var(--mood-bad, #c66519)',
  'var(--mood-meh, #a77b08)',
  'var(--mood-good, #648d23)',
  'var(--mood-rad, #168359)',
];

export function MoodChartDialog({
  days,
  rangeLabel,
  view,
  onViewChange,
  onClose,
}: {
  days: readonly ChartDay[];
  rangeLabel: string;
  view: ChartView;
  onViewChange: (view: ChartView) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const graphic = useRef<SVGSVGElement>(null);
  const dayButtons = useRef<Array<HTMLButtonElement | null>>([]);
  const [selectedIndex, setSelectedIndex] = useState(() =>
    Math.max(
      0,
      days.findIndex((day) => day.average !== null),
    ),
  );
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const titleId = useId();
  const gradientId = useId();
  const instructionsId = useId();
  const dayDetails = useMemo(
    () =>
      days.map((day) => ({
        date: describeDate(day.date),
        mood: describeMood(day),
        shortDate: formatChartDate(day.date, {
          month: 'numeric',
          day: 'numeric',
        }),
      })),
    [days],
  );
  const activeIndex = hoveredIndex ?? (showDetails ? selectedIndex : null);
  const activeDay = activeIndex === null ? undefined : dayDetails[activeIndex];
  const plotWidth = plot.right - plot.left;
  const plotHeight = plot.bottom - plot.top;
  const dayWidth = plotWidth / days.length;
  const xFor = (index: number) => plot.left + (index + 0.5) * dayWidth;
  const minimum = view === 'bar' ? 0 : 1;
  const yFor = (average: number) =>
    plot.bottom - ((average - minimum) / (5 - minimum)) * plotHeight;
  const paths =
    view === 'line' ? buildSmoothPaths(days, xFor, yFor, dayWidth * 0.18) : [];
  const lastIndex = days.length - 1;
  const labelStep = Math.ceil(days.length / 30);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function handleDayKey(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const destinations: Record<string, number> = {
      ArrowLeft: Math.max(index - 1, 0),
      ArrowRight: Math.min(index + 1, lastIndex),
      Home: 0,
      End: lastIndex,
    };
    const next = destinations[event.key];
    if (typeof next !== 'number') return;
    event.preventDefault();
    dayButtons.current[next]?.focus();
  }

  async function exportPng() {
    if (!graphic.current) return;
    setExporting(true);
    setExportError('');
    try {
      const first = days[0]?.date;
      const last = days.at(-1)?.date;
      await downloadChartPng(
        graphic.current,
        `daily-mood-${first}-to-${last}-${view}.png`,
      );
    } catch {
      setExportError('The chart could not be exported. Please try again.');
    } finally {
      setExporting(false);
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      className="mood-chart-dialog bg-card text-card-foreground fixed inset-0 m-auto max-h-[94dvh] w-[calc(100%-1.5rem)] max-w-7xl overflow-auto overscroll-contain rounded-2xl border shadow-2xl backdrop:bg-black/55"
    >
      <div className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-6 print:hidden">
        <h2 id={titleId} className="text-lg font-semibold">
          Explore daily mood
        </h2>
        <Button
          variant="ghost"
          size="icon"
          type="button"
          aria-label="Close mood graph"
          onClick={() => dialog.current?.close()}
        >
          <X className="size-5" aria-hidden="true" />
        </Button>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div
            aria-label="Expanded chart type"
            role="group"
            className="bg-muted flex gap-1 rounded-xl p-1"
          >
            <Button
              type="button"
              size="sm"
              variant={view === 'bar' ? 'outline' : 'ghost'}
              aria-pressed={view === 'bar'}
              onClick={() => onViewChange('bar')}
            >
              Bars
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === 'line' ? 'outline' : 'ghost'}
              aria-pressed={view === 'line'}
              onClick={() => onViewChange('line')}
            >
              Smooth line
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => window.print()}
            >
              <Printer className="size-4" aria-hidden="true" /> Print
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void exportPng()}
              disabled={exporting}
            >
              <Download className="size-4" aria-hidden="true" />{' '}
              {exporting ? 'Exporting…' : 'Export PNG'}
            </Button>
          </div>
        </div>
        {exportError && (
          <p className="text-destructive w-full text-sm" role="alert">
            {exportError}
          </p>
        )}
      </div>
      <div className="mood-chart-body p-4 sm:p-6">
        <div className="border-border bg-muted/40 mb-3 grid min-h-20 content-center rounded-xl border px-4 py-2.5 text-sm sm:min-h-16 print:hidden">
          <p
            id={instructionsId}
            className={activeDay ? 'sr-only' : 'text-muted-foreground'}
          >
            Hover or tap a day for details. Use arrow keys when focused. Scroll
            sideways on smaller screens.
          </p>
          {activeDay && (
            <p role="status">
              <span className="font-semibold">{activeDay.date}</span>
              <span className="text-muted-foreground block sm:ml-3 sm:inline">
                {activeDay.mood}
              </span>
            </p>
          )}
        </div>
        <div className="mood-chart-scroll border-border overflow-x-auto rounded-xl border">
          <div className="mood-chart-plot relative min-w-[900px]">
            <svg
              ref={graphic}
              className="mood-chart-graphic block h-auto w-full"
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              xmlns="http://www.w3.org/2000/svg"
              fontFamily="system-ui, sans-serif"
              role="img"
              aria-label={`Daily mood ${view === 'bar' ? 'bar' : 'smooth line'} graph, ${rangeLabel}`}
            >
              <defs>
                <linearGradient
                  id={gradientId}
                  gradientUnits="userSpaceOnUse"
                  x1="0"
                  x2="0"
                  y1={plot.bottom}
                  y2={plot.top}
                >
                  {moodColors.map((color, index) => (
                    <stop
                      key={color}
                      offset={`${index * 25}%`}
                      stopColor={color}
                    />
                  ))}
                </linearGradient>
              </defs>
              <rect
                width={width}
                height={height}
                fill="var(--plot-background, #ffffff)"
              />
              <text
                x={plot.left}
                y={39}
                fontSize="27"
                fontWeight="700"
                fill="var(--plot-foreground, #231d33)"
              >
                Daily mood
              </text>
              <text
                x={plot.left}
                y={67}
                fontSize="17"
                fill="var(--plot-foreground, #231d33)"
              >
                {rangeLabel}
              </text>
              <text
                x={plot.left}
                y={94}
                fontSize="14"
                fill="var(--plot-muted, #534e65)"
              >
                Daily average on a 1–5 scale · Gaps indicate no entries
              </text>
              {(view === 'bar' ? [5, 4, 3, 2, 1, 0] : [5, 4, 3, 2, 1]).map(
                (rating) => (
                  <g key={rating}>
                    <line
                      x1={plot.left}
                      x2={plot.right}
                      y1={yFor(rating)}
                      y2={yFor(rating)}
                      stroke="var(--plot-border, #d7d3df)"
                    />
                    <text
                      x={plot.left - 16}
                      y={yFor(rating)}
                      textAnchor="end"
                      dominantBaseline="middle"
                      fontSize="14"
                      fill="var(--plot-muted, #534e65)"
                    >
                      {rating}
                    </text>
                  </g>
                ),
              )}
              {view === 'bar' &&
                days.map((day, index) => {
                  if (day.average === null) return null;
                  return (
                    <rect
                      key={day.date}
                      x={xFor(index) - dayWidth * 0.33}
                      y={yFor(day.average)}
                      width={dayWidth * 0.66}
                      height={plot.bottom - yFor(day.average)}
                      rx="2"
                      fill={moodColors[Math.round(day.average) - 1]}
                    />
                  );
                })}
              {paths.map((path) => (
                <path
                  key={path}
                  d={path}
                  fill="none"
                  stroke={`url(#${gradientId})`}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
              ))}
              {days.map(
                (day, index) =>
                  (index === lastIndex ||
                    (index % labelStep === 0 &&
                      lastIndex - index >= labelStep)) && (
                    <text
                      key={day.date}
                      x={xFor(index)}
                      y={432}
                      textAnchor="middle"
                      fontSize="12"
                      fill="var(--plot-muted, #534e65)"
                    >
                      {dayDetails[index]?.shortDate}
                    </text>
                  ),
              )}
              {!days.some((day) => day.average !== null) && (
                <text
                  x={width / 2}
                  y={(plot.top + plot.bottom) / 2}
                  textAnchor="middle"
                  fontSize="18"
                  fill="var(--plot-foreground, #231d33)"
                >
                  No mood entries in this period
                </text>
              )}
            </svg>
            <div
              className="absolute flex print:hidden"
              style={{
                left: `${(plot.left / width) * 100}%`,
                top: `${(plot.top / height) * 100}%`,
                width: `${(plotWidth / width) * 100}%`,
                height: `${(plotHeight / height) * 100}%`,
              }}
              role="group"
              aria-label="Explore individual days"
              aria-describedby={instructionsId}
              onPointerLeave={() => setHoveredIndex(null)}
            >
              {days.map((day, index) => (
                <button
                  key={day.date}
                  ref={(button) => {
                    dayButtons.current[index] = button;
                  }}
                  type="button"
                  tabIndex={index === selectedIndex ? 0 : -1}
                  aria-label={`${dayDetails[index]?.date}. ${dayDetails[index]?.mood}`}
                  className="hover:bg-primary/10 focus-visible:bg-primary/10 focus-visible:ring-ring relative min-w-0 flex-1 cursor-crosshair focus-visible:ring-2 focus-visible:ring-inset"
                  onPointerEnter={(event) => {
                    if (event.pointerType === 'mouse') setHoveredIndex(index);
                  }}
                  onFocus={() => {
                    setSelectedIndex(index);
                    setShowDetails(true);
                    setHoveredIndex(null);
                  }}
                  onClick={() => {
                    setSelectedIndex(index);
                    setShowDetails(true);
                    setHoveredIndex(null);
                  }}
                  onKeyDown={(event) => handleDayKey(event, index)}
                >
                  {activeIndex === index && (
                    <span
                      aria-hidden="true"
                      className="border-primary pointer-events-none absolute inset-y-0 left-1/2 border-l border-dashed"
                    />
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </dialog>,
    document.body,
  );
}

function describeDate(date: string) {
  return formatChartDate(date, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function describeMood(day: ChartDay) {
  if (day.average === null) return 'No entries';
  return `Average mood ${day.average.toFixed(2)} / 5 · ${day.entryCount} ${day.entryCount === 1 ? 'entry' : 'entries'}`;
}

async function downloadChartPng(graphic: SVGSVGElement, filename: string) {
  const source = new XMLSerializer().serializeToString(graphic);
  const svgUrl = URL.createObjectURL(
    new Blob([source], { type: 'image/svg+xml;charset=utf-8' }),
  );
  let png: Blob;
  try {
    const image = new Image();
    image.src = svgUrl;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = width * 2;
    canvas.height = height * 2;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas unavailable.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG encoding failed.'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(svgUrl);
  }

  const pngUrl = URL.createObjectURL(png);
  const link = document.createElement('a');
  link.href = pngUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
}
