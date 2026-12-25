import { ExportDatasetBundle } from '../sim/types';
import { exportCsv } from './format';

export type ExportTableKey =
  | 'orders'
  | 'orderLines'
  | 'racks'
  | 'robots'
  | 'tasks'
  | 'stations'
  | 'events';

export const EXPORT_TABLE_META: {
  key: ExportTableKey;
  filename: string;
  label: string;
  description: string;
}[] = [
  {
    key: 'orders',
    filename: 'orders.csv',
    label: 'Orders',
    description: 'Order lifecycle timestamps, priority, carrier, late/at-risk flags, and tote/station links.',
  },
  {
    key: 'orderLines',
    filename: 'order_lines.csv',
    label: 'Order Lines',
    description: 'Per-SKU quantities ordered, assigned, picked, and shipped for each order.',
  },
  {
    key: 'racks',
    filename: 'racks.csv',
    label: 'Racks',
    description: 'Storage and tote rack fill percentages, coordinates, trip counts, and avg cycle times.',
  },
  {
    key: 'robots',
    filename: 'robots.csv',
    label: 'Robots',
    description: 'Fleet state, battery, distance travelled (cells), reroutes, and time split.',
  },
  {
    key: 'tasks',
    filename: 'tasks.csv',
    label: 'Tasks (Trips)',
    description: 'Completed rack trips with additive 7-part delay breakdown matching total duration.',
  },
  {
    key: 'stations',
    filename: 'stations.csv',
    label: 'Stations',
    description: 'Inbound, pick, and outbound station health, lockout flag, queue depth, and throughput.',
  },
  {
    key: 'events',
    filename: 'events.csv',
    label: 'Events',
    description: 'Timestamped audit stream of inbound, stow, pick, ship, fault, and recovery events.',
  },
];

export function downloadExportTable(bundle: ExportDatasetBundle, key: ExportTableKey): void {
  const rows = bundle[key];
  const meta = EXPORT_TABLE_META.find((m) => m.key === key)!;
  const headers =
    rows.length > 0
      ? Object.keys(rows[0])
      : ['run_id', 'seed', 'strategy', 'scenario_id'];
  const matrix = rows.map((r) => headers.map((h) => r[h]));
  exportCsv(`${bundle.runId.toLowerCase()}_${meta.filename}`, headers, matrix);
}

export const DATA_DICTIONARY: {
  table: string;
  column: string;
  type: string;
  description: string;
}[] = [
  { table: 'all tables', column: 'run_id', type: 'STRING', description: 'Unique identifier for the simulation snapshot/export run.' },
  { table: 'all tables', column: 'seed', type: 'INTEGER', description: 'PRNG seed used to generate deterministic demand and floor layout.' },
  { table: 'all tables', column: 'strategy', type: 'STRING', description: 'Active strategy bundle name (e.g. FIFO, Earliest Cut-Off, Balanced Control).' },
  { table: 'all tables', column: 'scenario_id', type: 'STRING', description: 'Scenario preset key (normal, holiday_peak, inbound_surge, etc.).' },
  { table: 'orders', column: 'order_id', type: 'STRING (PK)', description: 'Unique order identifier (ORD-00001).' },
  { table: 'orders', column: 'created_at_sec / cutoff_sec', type: 'DECIMAL', description: 'Simulated seconds from t=0 when order arrived and its ship deadline.' },
  { table: 'orders', column: 'shipped_at_sec', type: 'DECIMAL (NULL)', description: 'Simulated timestamp when outbound truck departed with order tote.' },
  { table: 'orders', column: 'late', type: 'INTEGER (0/1)', description: '1 if order exceeded ship cut-off time; 0 otherwise.' },
  { table: 'order_lines', column: 'order_line_id', type: 'STRING (PK)', description: 'Composite key <order_id>-L<n>.' },
  { table: 'order_lines', column: 'qty_ordered / qty_shipped', type: 'INTEGER', description: 'Line-level demand and shipped units for exact KPI reconciliation.' },
  { table: 'racks', column: 'rack_id', type: 'STRING (PK)', description: 'Rack identifier (R-0001 storage or TR-0001 tote rack).' },
  { table: 'racks', column: 'fill_pct', type: 'DECIMAL', description: 'total_units / total_capacity × 100.' },
  { table: 'robots', column: 'robot_id', type: 'STRING (PK)', description: 'Robot identifier (RB-0001).' },
  { table: 'robots', column: 'cells_moved', type: 'INTEGER', description: 'Cumulative grid cells (~1 m each) travelled by this robot.' },
  { table: 'tasks', column: 'task_id', type: 'STRING (PK)', description: 'Completed rack trip record ID (TRIP-<n>).' },
  { table: 'tasks', column: 'wait_robot_sec .. fault_sec', type: 'DECIMAL', description: '7 additive delay buckets summing strictly to total_sec.' },
  { table: 'stations', column: 'station_id', type: 'STRING (PK)', description: 'Station code (IN-xx inbound, PK-xx pick, OB-xx outbound).' },
  { table: 'stations', column: 'locked_out', type: 'INTEGER (0/1)', description: '1 when station is under operator Safety Lockout.' },
  { table: 'events', column: 'event_id', type: 'INTEGER (PK)', description: 'Monotonic sequence number within the simulation run.' },
];

export const SAMPLE_SQL_QUERIES: { title: string; sql: string }[] = [
  {
    title: '1. Order Totals, Late Count & On-Time % (Matches Dashboard KPIs)',
    sql: `SELECT
  run_id,
  seed,
  strategy,
  COUNT(*) AS orders_total,
  SUM(CASE WHEN status = 'shipped' THEN 1 ELSE 0 END) AS orders_shipped,
  SUM(CASE WHEN late = 1 THEN 1 ELSE 0 END) AS orders_late,
  ROUND(
    100.0 * SUM(CASE WHEN status = 'shipped' AND late = 0 THEN 1 ELSE 0 END)
    / NULLIF(SUM(CASE WHEN status = 'shipped' THEN 1 ELSE 0 END), 0),
    2
  ) AS on_time_pct
FROM orders
GROUP BY run_id, seed, strategy;`,
  },
  {
    title: '2. Total Ordered vs. Shipped Units (Order Lines Reconciliation)',
    sql: `SELECT
  o.run_id,
  o.strategy,
  SUM(ol.qty_ordered) AS units_ordered,
  SUM(ol.qty_picked)  AS units_picked,
  SUM(ol.qty_shipped) AS units_shipped
FROM order_lines ol
JOIN orders o
  ON o.run_id = ol.run_id AND o.order_id = ol.order_id
GROUP BY o.run_id, o.strategy;`,
  },
  {
    title: '3. Delay Breakdown Share & Additive Check (Tasks Table)',
    sql: `SELECT
  run_id,
  strategy,
  COUNT(*) AS trips,
  ROUND(AVG(total_sec), 2) AS avg_trip_sec,
  ROUND(100.0 * SUM(wait_robot_sec) / NULLIF(SUM(total_sec), 0), 1) AS wait_robot_pct,
  ROUND(100.0 * SUM(travel_sec)     / NULLIF(SUM(total_sec), 0), 1) AS travel_pct,
  ROUND(100.0 * SUM(congestion_sec) / NULLIF(SUM(total_sec), 0), 1) AS congestion_pct,
  ROUND(100.0 * SUM(queue_sec)      / NULLIF(SUM(total_sec), 0), 1) AS queue_pct,
  ROUND(100.0 * SUM(handling_sec)   / NULLIF(SUM(total_sec), 0), 1) AS handling_pct,
  ROUND(100.0 * SUM(charging_sec)   / NULLIF(SUM(total_sec), 0), 1) AS charging_pct,
  ROUND(100.0 * SUM(fault_sec)      / NULLIF(SUM(total_sec), 0), 1) AS fault_pct,
  MAX(ABS((wait_robot_sec + travel_sec + congestion_sec + queue_sec
         + handling_sec + charging_sec + fault_sec) - total_sec)) AS max_diff_sec
FROM tasks
GROUP BY run_id, strategy;`,
  },
  {
    title: '4. Station Throughput & Safety Lockout Audit',
    sql: `SELECT
  station_id,
  kind,
  health,
  locked_out,
  completed_units,
  ROUND(units_per_hour, 1) AS units_per_hour,
  ROUND(utilization_pct, 1) AS utilization_pct
FROM stations
ORDER BY locked_out DESC, utilization_pct DESC;`,
  },
];
