import { Download, ImageOff, Printer } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getDownloadURL, ref } from 'firebase/storage';

import { Button } from '@/components/ui/button';
import {
  buildYearlyMoodReport,
  listMoodReportYears,
  type MoodEntry,
} from '@/domain';
import { getFirebaseServices } from '@/data/remote/firebase';

import './yearly-mood-report.css';

type ReportPhoto = { id: string; storagePath: string; date: string };
type ResolvedPhoto = ReportPhoto & { url: string | null };
const photosPerPage = 16;

const weekdayNames = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function displayMood(value: number | null) {
  return value === null ? 'No data' : `${value.toFixed(2)} / 5`;
}

function displayDate(date: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
}

function moodColor(value: number) {
  if (value < 1.8) return 'var(--mood-awful)';
  if (value < 2.6) return 'var(--mood-bad)';
  if (value < 3.4) return 'var(--mood-meh)';
  if (value < 4.2) return 'var(--mood-good)';
  return 'var(--mood-rad)';
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>'"]/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' })[
        character
      ]!,
  );
}

async function privatePhotoAsDataUrl(storagePath: string, signal: AbortSignal) {
  const firebase = getFirebaseServices();
  if (!firebase) throw new Error('Private photo storage is unavailable.');
  const url = await getDownloadURL(ref(firebase.storage, storagePath));
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  });
  if (!response.ok) throw new Error('Could not read private photo.');
  const blob = await response.blob();
  const photoUrl = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = photoUrl;
    await image.decode();
    const scale = Math.min(
      1,
      720 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Photo resizing unavailable.');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    URL.revokeObjectURL(photoUrl);
  }
}

function downloadFile(contents: string, name: string, type: string) {
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([contents], { type }));
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function printReport(contents: string) {
  const frame = document.createElement('iframe');
  frame.title = 'Printable yearly mood report';
  frame.className = 'yearly-mood-print-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  return new Promise<void>((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      frame.remove();
      reject(new Error('The print document did not load.'));
    }, 20_000);
    frame.addEventListener(
      'load',
      () => {
        window.clearTimeout(timeout);
        const preview = frame.contentWindow;
        if (!preview) {
          frame.remove();
          reject(new Error('The print document is unavailable.'));
          return;
        }
        preview.addEventListener('afterprint', () => frame.remove(), {
          once: true,
        });
        try {
          preview.print();
          resolve();
        } catch (error) {
          frame.remove();
          reject(error);
        }
      },
      { once: true },
    );
    frame.srcdoc = contents;
    document.body.append(frame);
  });
}

function bestByAverage<T extends { average: number | null }>(
  items: readonly T[],
) {
  return items.reduce<T | null>(
    (best, item) =>
      item.average !== null && item.average > (best?.average ?? 0)
        ? item
        : best,
    null,
  );
}

/** A portable, self-contained report. It deliberately contains no Firebase URLs. */
// eslint-disable-next-line react-refresh/only-export-components
export function createYearlyReportHtml(
  report: ReturnType<typeof buildYearlyMoodReport>,
  embeddedPhotos: readonly { date: string; dataUrl: string }[],
) {
  const bestWeekday = bestByAverage(report.weekdays);
  const bestMonth = bestByAverage(report.months);
  const title = `${report.year}${report.year === new Date().getFullYear() ? ' year to date' : ''} mood report`;
  const streak = report.longestPositiveStreak;

  const photos = embeddedPhotos.filter((photo) =>
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(
      photo.dataUrl,
    ),
  );
  const missingPhotos = Math.max(0, report.photos.length - photos.length);
  const summary = [
    [report.entries, 'entries'],
    [report.loggedDays, 'logged days'],
    [displayMood(report.averageDailyMood), 'average daily mood'],
    [report.uniqueTagCount, 'unique activities / tags'],
    [report.tagUseCount, 'total tag uses'],
    [report.noteWordCount, 'note words'],
  ];
  const describeBest = (
    item: { average: number | null; loggedDays: number } | null,
    name: string | undefined,
  ) =>
    item && name
      ? `${name} · ${displayMood(item.average)} over ${item.loggedDays} logged days`
      : 'No data';
  const streakLabel = streak
    ? `${streak.days} ${streak.days === 1 ? 'day' : 'days'} · ${displayDate(streak.startDate)} – ${displayDate(streak.endDate)}`
    : 'No qualifying streak';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font: 1rem/1.4 system-ui, sans-serif; color: #201b25; margin: clamp(1rem, 4vw, 2rem); }
    h1 { margin: 0 0 1rem; }
    h2 { margin: 1.2rem 0 0.5rem; }
    p { margin: 0.4rem 0; }
    .summary, .photos { display: grid; gap: 0.5rem; }
    .summary { grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr)); }
    .card, figure { break-inside: avoid; margin: 0; }
    .card { border: 1px solid #ddd3e2; border-radius: 0.5rem; padding: 0.5rem; }
    .photos { grid-template-columns: repeat(auto-fit, minmax(7rem, 1fr)); }
    img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 0.4rem; }
    figcaption { font-size: 0.8rem; }
    @media print {
      body { margin: 0; font-size: 10pt; }
      h2 { break-after: avoid; }
      .photos { display: block; }
      figure { display: inline-block; width: 23%; margin: 0 1% 0.5rem 0; vertical-align: top; }
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="summary">${summary.map(([value, label]) => `<div class="card"><strong>${escapeHtml(String(value))}</strong><br>${label}</div>`).join('')}</div>
  <h2>Yearly highlights</h2>
  <p><strong>Best weekday</strong> ${escapeHtml(describeBest(bestWeekday, bestWeekday ? weekdayNames[bestWeekday.weekday] : undefined))}</p>
  <p><strong>Best month</strong> ${escapeHtml(describeBest(bestMonth, bestMonth ? monthNames[bestMonth.month - 1] : undefined))}</p>
  <p><strong>Longest positive-day streak</strong> ${escapeHtml(streakLabel)}</p>
  <h2>Monthly daily averages</h2>
  <div class="summary">${report.months
    .map(
      (month) => `
    <div class="card"><strong>${monthNames[month.month - 1]}</strong><br>${displayMood(month.average)}<br>${month.loggedDays} logged days</div>`,
    )
    .join('')}</div>
  <h2>Photo memories</h2>
  ${missingPhotos ? `<p>${missingPhotos} ${missingPhotos === 1 ? 'photo was' : 'photos were'} unavailable when the report was prepared.</p>` : ''}
  ${
    photos.length
      ? `<div class="photos">${photos
          .map((photo) => {
            const date = escapeHtml(displayDate(photo.date));
            return `<figure><img alt="Entry photo from ${date}" src="${photo.dataUrl}"><figcaption>${date}</figcaption></figure>`;
          })
          .join('')}</div>`
      : '<p>No photos to display.</p>'
  }
</body>
</html>`;
}

export function YearlyMoodReport({
  entries,
}: {
  entries: readonly MoodEntry[];
}) {
  const years = useMemo(() => listMoodReportYears(entries), [entries]);
  const [selectedYear, setSelectedYear] = useState<number | null>(
    years[0] ?? null,
  );
  const [photoPage, setPhotoPage] = useState(0);
  const [photoResult, setPhotoResult] = useState<{
    selection: readonly ReportPhoto[];
    photos: ResolvedPhoto[];
  } | null>(null);
  const [preparing, setPreparing] = useState<'print' | 'download' | null>(null);
  const [exportError, setExportError] = useState('');
  const reportPreparation = useRef<AbortController | null>(null);
  useEffect(() => () => reportPreparation.current?.abort(), []);

  const activeYear =
    selectedYear !== null && years.includes(selectedYear)
      ? selectedYear
      : (years[0] ?? null);

  const report = useMemo(
    () =>
      activeYear === null ? null : buildYearlyMoodReport(entries, activeYear),
    [activeYear, entries],
  );
  const displayedPhotos = useMemo(
    () =>
      report?.photos.slice(
        photoPage * photosPerPage,
        (photoPage + 1) * photosPerPage,
      ) ?? [],
    [report, photoPage],
  );
  const photos =
    photoResult?.selection === displayedPhotos ? photoResult.photos : [];

  useEffect(() => {
    let cancelled = false;
    if (displayedPhotos.length === 0) return;
    const firebase = getFirebaseServices();
    void Promise.all(
      displayedPhotos.map(async (photo) => {
        try {
          return {
            ...photo,
            url: firebase
              ? await getDownloadURL(ref(firebase.storage, photo.storagePath))
              : null,
          };
        } catch {
          return { ...photo, url: null };
        }
      }),
    ).then((resolved) => {
      if (!cancelled)
        setPhotoResult({ selection: displayedPhotos, photos: resolved });
    });
    return () => {
      cancelled = true;
    };
  }, [displayedPhotos]);

  if (!report || activeYear === null) return null;
  const selectedReport = report;

  const bestWeekday = bestByAverage(report.weekdays);
  const bestMonth = bestByAverage(report.months);
  const isCurrentYear = selectedReport.year === new Date().getFullYear();

  async function prepareReport(action: 'print' | 'download') {
    if (reportPreparation.current) return;
    const preparation = new AbortController();
    reportPreparation.current = preparation;
    setPreparing(action);
    setExportError('');
    try {
      const embedded: Array<{ date: string; dataUrl: string } | null> = [];
      // Keep downloads deliberately small: this is a user-requested local export,
      // but a long history should not create hundreds of simultaneous reads.
      for (let index = 0; index < selectedReport.photos.length; index += 3) {
        if (preparation.signal.aborted) return;
        const batch = selectedReport.photos.slice(index, index + 3);
        embedded.push(
          ...(await Promise.all(
            batch.map(async (photo) => {
              try {
                return {
                  date: photo.date,
                  dataUrl: await privatePhotoAsDataUrl(
                    photo.storagePath,
                    preparation.signal,
                  ),
                };
              } catch {
                return null;
              }
            }),
          )),
        );
      }
      const available = embedded.filter(
        (photo): photo is { date: string; dataUrl: string } => photo !== null,
      );
      if (preparation.signal.aborted) return;
      const html = createYearlyReportHtml(selectedReport, available);
      if (action === 'print') {
        await printReport(html);
      } else {
        downloadFile(
          html,
          `mood-tracker-${selectedReport.year}-report.html`,
          'text/html;charset=utf-8',
        );
      }
      if (
        !preparation.signal.aborted &&
        available.length !== selectedReport.photos.length
      )
        setExportError(
          `${selectedReport.photos.length - available.length} private photo${selectedReport.photos.length - available.length === 1 ? '' : 's'} could not be included.`,
        );
    } catch {
      if (!preparation.signal.aborted) {
        setExportError('The report could not be prepared on this device.');
      }
    } finally {
      if (reportPreparation.current === preparation) {
        reportPreparation.current = null;
      }
      if (!preparation.signal.aborted) setPreparing(null);
    }
  }

  return (
    <section
      className="yearly-mood-report"
      aria-labelledby="yearly-report-title"
    >
      <div className="yearly-mood-report__heading">
        <div>
          <p className="yearly-mood-report__eyebrow">Your private summary</p>
          <h2 id="yearly-report-title">{report.year} yearly report</h2>
          {isCurrentYear ? (
            <p className="yearly-mood-report__subtle">
              Year to date — this report grows as you log.
            </p>
          ) : null}
        </div>
        <div className="yearly-mood-report__actions">
          <label className="sr-only" htmlFor="yearly-report-year">
            Report year
          </label>
          <select
            id="yearly-report-year"
            value={activeYear}
            disabled={preparing !== null}
            onChange={(event) => {
              setSelectedYear(Number(event.target.value));
              setPhotoPage(0);
              setExportError('');
            }}
          >
            <>
              {years.map((year) => (
                <option key={year} value={year}>
                  {year}
                  {year === new Date().getFullYear() ? ' (year to date)' : ''}
                </option>
              ))}
            </>
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={preparing !== null}
            onClick={() => void prepareReport('print')}
          >
            <Printer className="size-4" aria-hidden="true" />
            {preparing === 'print' ? 'Preparing…' : 'Print'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={preparing !== null}
            onClick={() => void prepareReport('download')}
          >
            <Download className="size-4" aria-hidden="true" />
            {preparing === 'download' ? 'Preparing…' : 'Download report'}
          </Button>
        </div>
      </div>
      {exportError ? (
        <p className="yearly-mood-report__notice" role="status">
          {exportError}
        </p>
      ) : null}
      <div className="yearly-mood-report__summary">
        <Summary label="Entries" value={String(report.entries)} />
        <Summary label="Logged days" value={String(report.loggedDays)} />
        <Summary
          label="Yearly daily average"
          value={displayMood(report.averageDailyMood)}
        />
        <Summary
          label="Activities / tags"
          value={String(report.uniqueTagCount)}
          detail={`${report.tagUseCount} total uses`}
        />
        <Summary label="Note words" value={String(report.noteWordCount)} />
      </div>
      <div className="yearly-mood-report__patterns">
        <article>
          <h3>Best weekday</h3>
          <p>{bestWeekday ? weekdayNames[bestWeekday.weekday] : 'No data'}</p>
          {bestWeekday ? (
            <span>
              {displayMood(bestWeekday.average)} across {bestWeekday.loggedDays}{' '}
              logged days
            </span>
          ) : null}
        </article>
        <article>
          <h3>Best month</h3>
          <p>{bestMonth ? monthNames[bestMonth.month - 1] : 'No data'}</p>
          {bestMonth ? (
            <span>
              {displayMood(bestMonth.average)} across {bestMonth.loggedDays}{' '}
              logged days
            </span>
          ) : null}
        </article>
        <article>
          <h3>Longest positive-day streak</h3>
          <p>
            {report.longestPositiveStreak
              ? `${report.longestPositiveStreak.days} days`
              : 'No qualifying streak'}
          </p>
          {report.longestPositiveStreak ? (
            <span>
              {displayDate(report.longestPositiveStreak.startDate)} –{' '}
              {displayDate(report.longestPositiveStreak.endDate)}
            </span>
          ) : (
            <span>Positive days average at least 4.0.</span>
          )}
        </article>
      </div>
      <section
        className="yearly-mood-report__months"
        aria-labelledby="yearly-months-title"
      >
        <h3 id="yearly-months-title">Monthly daily averages</h3>
        <div>
          {report.months.map((month) => (
            <article
              className={
                month.average === null
                  ? 'yearly-mood-report__month yearly-mood-report__month--empty'
                  : 'yearly-mood-report__month'
              }
              key={month.month}
            >
              <h4>{monthNames[month.month - 1]}</h4>
              <strong>{displayMood(month.average)}</strong>
              <span>
                {month.loggedDays
                  ? `${month.loggedDays} logged ${month.loggedDays === 1 ? 'day' : 'days'}`
                  : 'No logged days'}
              </span>
            </article>
          ))}
        </div>
      </section>
      <section
        className="yearly-mood-report__pixels"
        aria-labelledby="yearly-pixels-title"
      >
        <h3 id="yearly-pixels-title">Year in pixels</h3>
        <p>
          One square per logged day. Empty dates are left blank. Hover a square
          for its date and daily average.
        </p>
        <div>
          {Array.from({ length: 12 }, (_, monthIndex) => {
            const month = monthIndex + 1;
            const days = selectedReport.dailyMoods.filter(
              (day) => Number(day.date.slice(5, 7)) === month,
            );
            return (
              <article key={month}>
                <h4>{monthNames[monthIndex]}</h4>
                <div className="yearly-mood-report__pixel-row">
                  {days.map((day) => (
                    <span
                      key={day.date}
                      style={{
                        backgroundColor: moodColor(day.average),
                        gridColumnStart: Number(day.date.slice(8, 10)),
                      }}
                      title={`${displayDate(day.date)}: ${displayMood(day.average)}`}
                    >
                      <span className="sr-only">
                        {displayDate(day.date)}, {displayMood(day.average)}
                      </span>
                    </span>
                  ))}
                </div>
                <small>
                  {days.length
                    ? `${days.length} logged days`
                    : 'No logged days'}
                </small>
              </article>
            );
          })}
        </div>
      </section>
      <section
        className="yearly-mood-report__photos"
        aria-labelledby="yearly-photos-title"
      >
        <div>
          <h3 id="yearly-photos-title">Photo memories</h3>
          <p>Private photos from entries this year.</p>
        </div>
        {report.photos.length ? (
          <>
            {photoResult?.selection !== displayedPhotos && (
              <p className="yearly-mood-report__subtle" role="status">
                Loading photos…
              </p>
            )}
            <div className="yearly-mood-report__photo-grid">
              {photos.map((photo) =>
                photo.url ? (
                  <figure key={photo.id}>
                    <img
                      src={photo.url}
                      alt={`Entry from ${displayDate(photo.date)}`}
                      loading="lazy"
                    />
                    <figcaption>{displayDate(photo.date)}</figcaption>
                  </figure>
                ) : (
                  <div
                    className="yearly-mood-report__photo-failure"
                    key={photo.id}
                  >
                    <ImageOff aria-hidden="true" className="size-5" />
                    <span>Photo unavailable</span>
                  </div>
                ),
              )}
            </div>
            {report.photos.length > photosPerPage && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={photoPage === 0}
                  onClick={() => setPhotoPage((page) => page - 1)}
                >
                  Previous photos
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={
                    (photoPage + 1) * photosPerPage >= report.photos.length
                  }
                  onClick={() => setPhotoPage((page) => page + 1)}
                >
                  Next photos
                </Button>
                <span className="text-muted-foreground text-xs">
                  {photoPage * photosPerPage + 1}–
                  {photoPage * photosPerPage + displayedPhotos.length} of{' '}
                  {report.photos.length}
                </span>
              </div>
            )}
          </>
        ) : (
          <p className="yearly-mood-report__subtle">
            No photos were added this year.
          </p>
        )}
      </section>
    </section>
  );
}

function Summary({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail?: string;
}) {
  return (
    <article>
      <strong>{value}</strong>
      <span>{label}</span>
      {detail ? <small>{detail}</small> : null}
    </article>
  );
}
