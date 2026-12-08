-- Per-day analytics history.
--
-- `analytics_counts` only keeps a running total per metric, so it cannot answer
-- "how many views on Tuesday". `analytics_daily` stores one row per day and
-- metric, which lets the dashboard render a daily series and arbitrary ranges.
--
-- `day` is a calendar day in the analytics time zone (Asia/Bangkok, UTC+07:00),
-- not UTC: a UTC bucket would move every Bangkok evening visit into the next
-- day and the dashboard would disagree with the owner's calendar.
--
-- History starts when this migration is applied. Earlier visits stay in the
-- all-time totals in `analytics_counts` and cannot be reconstructed.
CREATE TABLE IF NOT EXISTS analytics_daily (
  day TEXT NOT NULL,
  metric_key TEXT NOT NULL,
  metric_type TEXT NOT NULL,
  slug TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric_key)
);

CREATE INDEX IF NOT EXISTS idx_analytics_daily_day ON analytics_daily(day, metric_type);
