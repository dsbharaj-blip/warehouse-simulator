# Warehouse Flow Simulator — Engineering Assumptions

This file records the reasonable architectural and domain decisions made while implementing all six build stages end-to-end without waiting for confirmation.

## 1. Spatial Floor Layout (160 × 100 Grid)
- Total grid size is 160 columns × 100 rows (16,000 discrete cells), each cell representing ~1m × 1m of floor space.
- West wall (`x = 1..3`) holds 10 inbound dock doors and the inbound apron.
- West processing band (`x = 6..21`) holds 20 inbound stow stations arranged in two vertical columns with bounded queue slots.
- Central storage field (`x = 28..120`, `y = 8..89`) holds 2-deep storage rack pods (`8 cols × 2 rows`) separated by one-way horizontal east/west lanes and 2-cell-wide north/south vertical cross-aisles. This provides >3,800 addressable rack slots (comfortably fitting the default 1,500 racks plus scaling in Settings).
- East processing band (`x = 127..143`) holds 30 pick stations in two vertical banks (15 + 15) with bounded queues.
- Far east wall (`x = 149..158`) holds 10 outbound dock doors and carrier staging lanes.
- North (`y = 2..4`) and South (`y = 95..97`) margins hold charging stations spaced across the full width so depleted robots never cluster at one end.
- Every storage rack slot touches an adjacent one-way horizontal lane directly, so carrying robots never drive across other stored racks.

## 2. Rack Allocation & Inventory Model
- Out of the configured rack count (default 1,500), 82% are initialized as **storage racks** (holding SKU inventory across 16 sections, 4×4) and 18% as **tote racks** (carrying filled order totes to outbound docks).
- Each storage rack section holds a single SKU type up to its configured capacity (default 24 units per section, editable in Settings). Tote rack sections hold up to 1 complete tote.
- Initial inventory is seeded deterministically across storage racks (approx. 55% average fill) so picking begins promptly while leaving room for inbound stowage and manual rack loading.
- Conservation of inventory is enforced strictly on every unit movement:
  `inboundDock + inStorage + inTotes + awaitingShipment + shipped === initialTotal + inboundReceivedTotal`.
  No unit can exist in two buckets simultaneously, and no count can go negative.

## 3. Robot Kinematics, Reservation & Deadlocks
- Simulation runs in a Web Worker with a fixed discrete time step (`dt = 0.25s` simulated time per tick).
- Speeds: empty travel moves 1 cell per 0.5s (2 cells/s); carrying moves 1 cell per 0.75s (~1.33 cells/s).
- A* / directed BFS uses flat typed arrays and a monotonically increasing visited stamp to avoid GC pressure with 1,000–2,000 robots.
- Empty robots may drive under stored racks (`STORAGE_SLOT`); carrying robots must strictly obey one-way travel lanes (`FLOOR_LANE`, `QUEUE_CELL`, `STATION_PAD`).
- Cell reservation checks prevent two robots from occupying the same cell OR swapping cells head-on (`A -> B` and `B -> A`) during the same tick.
- When a robot waits on a blocked target beyond a threshold or participates in a wait cycle, deadlock detection triggers recovery: logs the event, increments deadlock count, drops stale path, and reroutes (allowing temporary lane relaxation only for empty yielding robots).
- Battery drains faster when carrying a rack than when travelling empty, and robots automatically detour to the nearest free charger when battery drops below 22%.

## 4. Orders, Totes & Outbound Carriers
- Orders have priority (`Same-Day`, `Expedited`, `Standard`), 1–4 line items, and a ship cut-off time relative to creation time (Same-Day: 45 min, Expedited: 2 hrs, Standard: 6 hrs).
- Each order (or single-line pick allocation) maps to a tote at a pick station. Once all items for that tote are picked, the tote is marked full and placed into an empty section of a tote rack.
- Outbound docks represent 4 carriers (`SwiftAir`, `NorthLine`, `MetroFreight`, `PacificCargo`). Trucks depart on regular scheduled intervals (delayed if a "Late Truck" event is injected), moving staged totes atomically from `awaitingShipment` to `shipped`.

## 5. Strategy Lab & Custom JavaScript Isolation
- User-written JS strategies execute in a dedicated isolated Web Worker (`sandbox.worker.ts`) with shadowed network/global APIs and a hard timeout enforced via `worker.terminate()` on infinite loops.
- Validation and runtime errors never crash the main simulation: the engine records the failure reason and falls back cleanly to the built-in default strategy.

## 6. Performance & Rendering
- Live floor renders on a single HTML5 `<canvas>` element with `devicePixelRatio` scaling, smooth interpolated robot coordinates between ticks, viewport culling, zoom/pan, and toggleable congestion heatmap, route, and priority layers.
- State snapshots transfer compact typed arrays from the simulation worker to the main thread. Detailed entity inspection (4×4 rack contents, robot route/task, station queue/totes) is fetched on demand.
- Headless stress tests and strategy comparisons run the exact same simulation engine inside a separate test worker with zero rendering overhead.

## 7. Delay Decomposition Invariant
- Every completed rack trip splits `totalSec` into 7 additive components: `waitRobotSec`, `travelSec`, `congestionSec`, `queueSec`, `handlingSec`, `chargingSec`, and `faultSec`.
- `congestionSec`, `chargingSec`, and `faultSec` are accumulated tick-by-tick while a robot serves that rack trip. `travelSec` absorbs remaining motion time after subtracting fixed wait/queue/handling/overhead buckets so `sum(7 parts) === totalSec` holds within `< 0.05s`.

## 8. Safety Controls & Lockout Semantics
- Operational aisle blocks (`aisleBlockedMask`) and safety restricted zones (`restrictedMask`) are tracked separately and OR'd into `map.blocked`. Clearing operational aisles never removes a safety restricted zone.
- Locked stations (`lockedOut: true`) reject open, pause, and manual/automatic task dispatch commands until unlocked with explicit operator confirmation (`confirmed: true`).
- Faulty robot stops clear automatic repair timers (`brokenUntilSec = null`) and require explicit confirmed restart.
- Every blocked bypass attempt and confirmed release is recorded in `safetyIncidents` with timestamp, target, cause, action, and resolution.

## 9. 10-Seed Controlled Strategy Experiment & Case Study Baseline
- Paired comparison uses fixed seeds `1001..1010` under the Holiday Peak preset (`160` robots, `280` racks, `120` SKUs, `8` inbound, `12` pick, `4` outbound, `36` orders/min, `28%` Same-Day, `40%` Expedited, `1,200` ticks = `300s` simulated).
- The baseline JSON saved in `src/data/baselineExperiment.json` was produced directly by executing `runStrategyExperiment()` on the real simulation engine in Node—zero fabricated or hard-coded numbers.
- Honest horizon caveat: inside a 300s simulated window, orders do not hit their 45-minute Same-Day cut-off, so on-time % ties at 100.0% across all strategies and Highest Priority matches Earliest Cut-Off because Same-Day orders share a fixed 45-minute deadline offset.

## 10. Portfolio Privacy & Synthetic Data Boundaries
- All layouts, carrier names (`SwiftAir`, `NorthLine`, `MetroFreight`, `PacificCargo`), SKUs, and order streams are 100% synthetic. No employer names, branding, proprietary layouts, secrets, or personal data appear in source code.
- Slow-device heuristic scales initial fleet default to `400` robots (with user notice) when `navigator.hardwareConcurrency <= 4` or `deviceMemory <= 4`.

