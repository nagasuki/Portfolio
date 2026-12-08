import { json } from "./_lib/portfolio.js";
import { requireAdmin } from "./_lib/auth.js";

const SITE_VIEW_KEY = "site:home";
const PROJECT_SLUG_PATTERN = /^[a-z0-9-]+$/;

// Days are bucketed in the owner's local time zone (Asia/Bangkok, UTC+07:00).
// Bucketing in UTC would push every evening visit into the next calendar day, so
// "today" on the dashboard would disagree with the owner's own clock.
const DAY_OFFSET_MINUTES = 420;
const TIME_ZONE_LABEL = "Asia/Bangkok (UTC+07:00)";
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const PRESET_DAYS = new Map([
  ["1d", 1],
  ["7d", 7],
  ["30d", 30]
]);
const DEFAULT_PRESET = "7d";
const MAX_RANGE_DAYS = 366;

let analyticsSchemaReady = false;
let analyticsSchemaPromise = null;

async function ensureAnalyticsSchema(env) {
  if (analyticsSchemaReady) {
    return;
  }
  if (!analyticsSchemaPromise) {
    analyticsSchemaPromise = (async () => {
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS analytics_counts (
          metric_key TEXT PRIMARY KEY,
          metric_type TEXT NOT NULL,
          slug TEXT NOT NULL DEFAULT '',
          label TEXT NOT NULL DEFAULT '',
          count INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`
      ).run();
      await env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_analytics_counts_type ON analytics_counts(metric_type, slug)"
      ).run();
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS analytics_daily (
          day TEXT NOT NULL,
          metric_key TEXT NOT NULL,
          metric_type TEXT NOT NULL,
          slug TEXT NOT NULL DEFAULT '',
          count INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (day, metric_key)
        )`
      ).run();
      await env.DB.prepare(
        "CREATE INDEX IF NOT EXISTS idx_analytics_daily_day ON analytics_daily(day, metric_type)"
      ).run();
      analyticsSchemaReady = true;
    })();
  }
  try {
    await analyticsSchemaPromise;
  } finally {
    analyticsSchemaPromise = null;
  }
}

/** Current calendar day in the analytics time zone, as `YYYY-MM-DD`. */
function localDayKey(now = Date.now()) {
  return new Date(now + DAY_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** Shift a `YYYY-MM-DD` key by whole days without touching the host time zone. */
function shiftDay(dayKey, days) {
  const start = Date.parse(`${dayKey}T00:00:00.000Z`);
  return new Date(start + days * DAY_MS).toISOString().slice(0, 10);
}

function isValidDay(value) {
  if (typeof value !== "string" || !DAY_PATTERN.test(value)) {
    return false;
  }
  const parsed = Date.parse(`${value}T00:00:00.000Z`);
  // Rejects dates such as 2026-02-31, which Date.parse happily rolls over.
  return Number.isFinite(parsed) && new Date(parsed).toISOString().slice(0, 10) === value;
}

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS);
}

/**
 * Resolve `?range=1d|7d|30d|custom&from=&to=` into a concrete, bounded window.
 * Unknown presets and unusable custom dates fall back to the default window
 * instead of failing the request, so a stale bookmark still renders a dashboard.
 */
function resolveRange(url) {
  const today = localDayKey();
  const preset = String(url.searchParams.get("range") || "").trim();

  const presetDays = PRESET_DAYS.get(preset);
  if (presetDays) {
    return { preset, from: shiftDay(today, -(presetDays - 1)), to: today, days: presetDays };
  }

  if (preset === "custom") {
    const from = String(url.searchParams.get("from") || "").trim();
    const to = String(url.searchParams.get("to") || "").trim();
    if (isValidDay(from) && isValidDay(to) && from <= to) {
      const days = daysBetween(from, to) + 1;
      if (days <= MAX_RANGE_DAYS) {
        return { preset: "custom", from, to, days };
      }
    }
  }

  const fallbackDays = PRESET_DAYS.get(DEFAULT_PRESET);
  return {
    preset: DEFAULT_PRESET,
    from: shiftDay(today, -(fallbackDays - 1)),
    to: today,
    days: fallbackDays
  };
}

async function incrementMetric(env, metric) {
  await ensureAnalyticsSchema(env);

  // Both writes go out as one batch so a page view can never land in the
  // all-time totals without also landing in the daily series.
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO analytics_counts (metric_key, metric_type, slug, label, count, updated_at)
       VALUES (?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
       ON CONFLICT(metric_key) DO UPDATE SET
         count = count + 1,
         label = excluded.label,
         updated_at = CURRENT_TIMESTAMP`
    ).bind(metric.key, metric.type, metric.slug || "", metric.label || ""),
    env.DB.prepare(
      `INSERT INTO analytics_daily (day, metric_key, metric_type, slug, count)
       VALUES (?, ?, ?, ?, 1)
       ON CONFLICT(day, metric_key) DO UPDATE SET count = count + 1`
    ).bind(localDayKey(), metric.key, metric.type, metric.slug || "")
  ]);
}

function metricFromPayload(payload) {
  const type = String(payload?.type || "").trim();

  if (type === "site_view") {
    return {
      key: SITE_VIEW_KEY,
      type: "site_view",
      label: "Homepage"
    };
  }

  if (type === "project_view") {
    const slug = String(payload?.slug || "").trim();
    if (!PROJECT_SLUG_PATTERN.test(slug)) {
      return null;
    }

    return {
      key: `project:${slug}`,
      type: "project_view",
      slug,
      label: String(payload?.label || slug).trim()
    };
  }

  return null;
}

/** Fill days with no traffic so the series is continuous across the whole window. */
function buildDailySeries(rows, range) {
  const byDay = new Map(
    (rows || []).map((row) => [
      row.day,
      {
        siteViews: Number(row.site_views) || 0,
        projectViews: Number(row.project_views) || 0
      }
    ])
  );

  const series = [];
  for (let index = 0; index < range.days; index += 1) {
    const day = shiftDay(range.from, index);
    const entry = byDay.get(day) || { siteViews: 0, projectViews: 0 };
    series.push({
      day,
      siteViews: entry.siteViews,
      projectViews: entry.projectViews,
      totalViews: entry.siteViews + entry.projectViews
    });
  }
  return series;
}

export async function onRequestGet(context) {
  try {
    const unauthorized = await requireAdmin(context.request, context.env);
    if (unauthorized) {
      return unauthorized;
    }

    await ensureAnalyticsSchema(context.env);

    const range = resolveRange(new URL(context.request.url));

    const [siteRow, projectRows, dailyRows, rangeProjectRows, firstRow] = await Promise.all([
      context.env.DB.prepare(
        "SELECT count, updated_at FROM analytics_counts WHERE metric_key = ?"
      )
        .bind(SITE_VIEW_KEY)
        .first(),
      context.env.DB.prepare(
        `SELECT
          projects.slug,
          projects.title,
          COALESCE(analytics_counts.count, 0) AS count,
          analytics_counts.updated_at AS updated_at
         FROM projects
         LEFT JOIN analytics_counts
           ON analytics_counts.metric_key = 'project:' || projects.slug
         WHERE projects.published = 1
         ORDER BY projects.sort_order ASC, projects.id ASC`
      ).all(),
      context.env.DB.prepare(
        `SELECT
          day,
          SUM(CASE WHEN metric_type = 'site_view' THEN count ELSE 0 END) AS site_views,
          SUM(CASE WHEN metric_type = 'project_view' THEN count ELSE 0 END) AS project_views
         FROM analytics_daily
         WHERE day >= ? AND day <= ?
         GROUP BY day
         ORDER BY day ASC`
      )
        .bind(range.from, range.to)
        .all(),
      context.env.DB.prepare(
        `SELECT slug, SUM(count) AS count
         FROM analytics_daily
         WHERE metric_type = 'project_view' AND day >= ? AND day <= ?
         GROUP BY slug`
      )
        .bind(range.from, range.to)
        .all(),
      context.env.DB.prepare("SELECT MIN(day) AS first_day FROM analytics_daily").first()
    ]);

    const allTimeProjects = (projectRows.results || []).map((row) => ({
      slug: row.slug,
      title: row.title,
      count: Number(row.count) || 0,
      updatedAt: row.updated_at || ""
    }));

    const rangeCounts = new Map(
      (rangeProjectRows.results || []).map((row) => [row.slug, Number(row.count) || 0])
    );

    const daily = buildDailySeries(dailyRows.results, range);
    const selectedSiteViews = daily.reduce((sum, entry) => sum + entry.siteViews, 0);
    const selectedProjectViews = daily.reduce((sum, entry) => sum + entry.projectViews, 0);
    const siteViews = Number(siteRow?.count) || 0;
    const totalProjectViews = allTimeProjects.reduce((sum, project) => sum + project.count, 0);

    return json({
      timeZone: { label: TIME_ZONE_LABEL, offsetMinutes: DAY_OFFSET_MINUTES },
      today: localDayKey(),
      range,
      firstTrackedDay: firstRow?.first_day || null,
      allTime: {
        siteViews,
        projectViews: totalProjectViews,
        totalViews: siteViews + totalProjectViews,
        projects: allTimeProjects
      },
      selected: {
        siteViews: selectedSiteViews,
        projectViews: selectedProjectViews,
        totalViews: selectedSiteViews + selectedProjectViews,
        projects: allTimeProjects.map((project) => ({
          slug: project.slug,
          title: project.title,
          count: rangeCounts.get(project.slug) || 0
        }))
      },
      daily
    });
  } catch (error) {
    return json(
      {
        error: "Failed to load analytics",
        detail: error instanceof Error ? error.message : String(error)
      },
      { status: 500 }
    );
  }
}

export async function onRequestPost(context) {
  try {
    const payload = await context.request.json().catch(() => ({}));
    const metric = metricFromPayload(payload);

    if (!metric) {
      return json({ error: "Invalid analytics event" }, { status: 400 });
    }

    await incrementMetric(context.env, metric);
    return json({ ok: true });
  } catch (error) {
    return json(
      {
        error: "Failed to track analytics event",
        detail: error instanceof Error ? error.message : String(error)
      },
      { status: 500 }
    );
  }
}
