import type { PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import { RNG } from "@/lib/rng";
import {
  advanceDays,
  applyMarketShock,
  MARKET_SHOCK_SD,
  monthBoundary,
  monthlyRoyalty,
  type ArtistState,
} from "@/lib/sim/dynamics";
import { ensureHeadroom, lmsrPrice } from "@/lib/sim/lmsr";
import { monthKey, monthKeyToMs, MS_DAY, SPEEDS } from "@/lib/sim/time";
import type { Tier } from "@/lib/sim/constants";
import { getOrCreateRun, resetRun } from "@/lib/sim/run";
import { anchorRun, persistResize, rescaleListing, stampSizing, syncRoster } from "@/lib/sim/universe";
import { ensureSceneSeeds, expandScenes, resolveSceneArtists } from "@/lib/music/scenes";
import { ensureListenerSnapshot } from "@/lib/music/listeners";

/**
 * Streams a month per monthly listener. Spotify's own figures put a typical
 * act at four to five plays per listener per month; the venue counts
 * listeners, distributor reports count streams, and this is the bridge.
 */
const STREAMS_PER_LISTENER = 4.5;

function fmtStreams(n: number): string {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)}m` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}k` : String(Math.round(n));
}

/** Deezer time per maintenance pass: confirming scene names, then walking outwards. */
const SCENE_RESOLVE_BUDGET_MS = 150_000;
const SCENE_EXPAND_BUDGET_MS = 150_000;
import { BOOT_BUDGET_MS, ensureRosterCandidates } from "@/lib/music/wikipedia-roster";
import { runOrderFlow } from "@/lib/engine/bots";
import { spawnArtists } from "@/lib/engine/entry";
import { accrueRoyalties, refreshOfferings } from "@/lib/engine/offerings";
import { pushEvent, pushTape } from "@/lib/engine/tape";
import type { OfferingState } from "@/lib/engine/offerings";
import { STARTING_CREDITS } from "@/lib/sim/constants";
import type { AccountFrame, Book, PendingWrites, StreamFrame, World } from "@/lib/engine/types";

/** Wall-clock period of one tick. Simulated time advances by this × speed. */
export const TICK_MS = 1000;
/** Ticks between write-behind flushes to SQLite. */
const FLUSH_EVERY = 5;
/** Live price samples retained per artist, in memory only. */
const RING = 720;
/** Months of fundamentals kept on disk; older rows are pruned at rollover. */
const MONTH_RETENTION = 180;
/** Simulated time advanced per persisted slice of a jump. */
const JUMP_SLICE_MS = 90 * 86_400_000;
/** Trades kept on disk. The tape is a feed, not an audit log. */
const TRADE_RETENTION = 20_000;
/**
 * Rows kept in the other append-only tables.
 *
 * These had no ceiling at all, which filled a 500MB volume and wedged the
 * deployment: a full SQLite file fails every write, so the clock went on
 * ticking against a database that could no longer record anything. The
 * figures are well above what any page reads — charts ask for 800 points, the
 * covariance work for 900 closes per artist — so they bound growth without
 * touching anything the UI can reach.
 */
const PRICE_POINT_RETENTION = 400_000;
const SERIES_RETENTION = 20_000;
/**
 * Artists per UPDATE statement in the flush. 14 columns a row keeps a batch
 * well under SQLite's bound-parameter ceiling even though the values are
 * inlined, and a few hundred rows is where the per-statement overhead stops
 * mattering.
 */
const ARTIST_WRITE_BATCH = 400;

/** A number as a SQL literal, with NULL for the absent and 0 for the broken. */
function lit(x: number | null | undefined): string {
  if (x === null || x === undefined) return "NULL";
  return Number.isFinite(x) ? String(x) : "0";
}

/** A string as a SQL literal. */
function str(x: string | null | undefined): string {
  if (x === null || x === undefined) return "NULL";
  return `'${x.replace(/'/g, "''")}'`;
}

/**
 * The flush's artist write as one UPDATE ... FROM (VALUES ...) statement.
 * SQLite names the columns of a VALUES subquery column1, column2, ... and
 * supports UPDATE ... FROM from 3.33, well below what Prisma ships.
 */
function artistUpdateSql(rows: ArtistState[]): string {
  const values = rows
    .map(
      (a) =>
        `(${a.id},${str(a.tier)},${a.active ? 1 : 0},${lit(a.exitMs)},${str(a.exitReason)},` +
        `${lit(a.hazardRate)},${lit(a.driftMu)},${lit(a.listeners)},${lit(a.listeners30)},` +
        `${lit(a.listeners90)},${lit(a.volatility)},${lit(a.q)},${lit(a.vMax)},${lit(a.price)},${lit(a.prevPrice)})`,
    )
    .join(",");
  return (
    `UPDATE "Artist" SET tier = v.column2, active = v.column3, exitMs = v.column4, ` +
    `exitReason = v.column5, hazardRate = v.column6, driftMu = v.column7, listeners = v.column8, ` +
    `listeners30 = v.column9, listeners90 = v.column10, volatility = v.column11, q = v.column12, ` +
    `vMax = v.column13, price = v.column14, prevPrice = v.column15 ` +
    `FROM (VALUES ${values}) AS v WHERE "Artist".id = v.column1`
  );
}
/**
 * Flushes between housekeeping passes. At a flush every five seconds this is
 * about a minute, which is the right order given how fast the bots print.
 */
const PRUNE_EVERY_FLUSHES = 12;

/** A live stream connection. `userId` is null for a signed-out viewer, who gets the market but no book. */
type Subscriber = { userId: number | null; send: (frame: StreamFrame) => void };

class Engine {
  world: World | null = null;
  private timer: NodeJS.Timeout | null = null;
  private subscribers = new Set<Subscriber>();
  private loading: Promise<World> | null = null;
  private flushing = false;
  /** Set while a control action owns the world; the wall clock stands off. */
  private suspended = false;
  private flushesSincePrune = 0;

  // ------------------------------------------------------------ lifecycle

  async ensureLoaded(): Promise<World> {
    if (this.world) return this.world;
    if (this.loading) return this.loading;
    this.loading = this.load();
    try {
      return await this.loading;
    } finally {
      this.loading = null;
    }
  }

  private async load(): Promise<World> {
    const run = await getOrCreateRun();
    // Size the incumbents to their real audience (once), then admit any
    // roster names added since this run was created, without a reseed.
    // Neither failure may stop the venue coming up.
    await ensureListenerSnapshot();
    await ensureRosterCandidates(BOOT_BUDGET_MS);
    await anchorRun(run.id).catch((e) => console.error("[anchor] failed", e));
    await stampSizing(run.id).catch((e) => console.error("[roster] sizing stamp failed", e));
    // Scene names are confirmed against Deezer in the background from the
    // first maintenance pass; boot only loads the files so nothing waits.
    await ensureSceneSeeds().catch((e) => console.error("[scenes] seeding failed", e));
    await syncRoster(run.id, { quick: true }).catch((e) => console.error("[roster] sync failed", e));
    const [artists, bots, accounts, positions, offerings, offeringPositions] =
      await Promise.all([
        prisma.artist.findMany({ where: { runId: run.id } }),
        prisma.bot.findMany({ where: { runId: run.id }, include: { positions: true } }),
        prisma.account.findMany({ where: { runId: run.id } }),
        prisma.position.findMany({ where: { runId: run.id } }),
        prisma.offering.findMany({ where: { runId: run.id } }),
        prisma.offeringPosition.findMany({
          where: { runId: run.id },
          include: { offering: { select: { artistId: true, termMonths: true } } },
        }),
      ]);

    // Every book is loaded, not just the ones with a live connection: royalties
    // accrue on the simulated calendar, so a position has to keep paying while
    // its owner is away.
    const books = new Map<number, Book>();
    for (const acc of accounts) {
      books.set(acc.userId, {
        userId: acc.userId,
        account: {
          cash: acc.cash,
          startingCash: acc.startingCash,
          realisedPnl: acc.realisedPnl,
          sessionStartEquity: acc.sessionStartEquity,
        },
        positions: new Map(),
        offeringPositions: [],
        dirtyPositions: new Set(),
        accountDirty: false,
      });
    }
    for (const p of positions) {
      books.get(p.userId)?.positions.set(p.artistId, {
        qty: p.qty,
        costBasis: p.costBasis,
        realised: p.realised,
      });
    }
    for (const p of offeringPositions) {
      books.get(p.userId)?.offeringPositions.push({
        id: p.id,
        offeringId: p.offeringId,
        artistId: p.offering.artistId,
        credits: p.credits,
        sharePct: p.sharePct,
        startMonthKey: p.startMonthKey,
        endMonthKey: p.endMonthKey,
        royalties: p.royalties,
        monthsPaid: p.monthsPaid,
        active: p.active,
      });
    }

    const map = new Map<number, ArtistState>();
    for (const a of artists) {
      map.set(a.id, {
        id: a.id,
        name: a.name,
        genre: a.genre,
        tier: a.tier as Tier,
        debutTier: a.debutTier as Tier,
        debutMs: a.debutMs,
        active: a.active,
        exitMs: a.exitMs,
        exitReason: a.exitReason,
        trueQuality: a.trueQuality,
        hazardRate: a.hazardRate,
        driftMu: a.driftMu,
        sigma: a.sigma,
        breakoutP: a.breakoutP,
        listeners: a.listeners,
        listeners30: a.listeners30,
        listeners90: a.listeners90,
        volatility: a.volatility,
        royaltyRate: a.royaltyRate,
        unitScale: a.unitScale,
        q: a.q,
        b: a.b,
        vMax: a.vMax,
        price: a.price,
        prevPrice: a.prevPrice,
        logReturns: [],
        // The daily trail is not persisted. Rebuild a monotone ramp through the
        // stored 90/30/current marks so growth columns stay correct after a
        // restart; only the shape between marks is approximate.
        listenerTrail: rebuildTrail(a.listeners90, a.listeners30, a.listeners),
        dirty: false,
      });
    }

    // Restore realised monthly vol from stored history.
    const recentMonths = await prisma.artistMonth.findMany({
      where: { artist: { runId: run.id }, monthKey: { gt: run.lastMonthKey - 25 } },
      orderBy: { monthKey: "asc" },
      select: { artistId: true, listeners: true },
    });
    const byArtist = new Map<number, number[]>();
    for (const r of recentMonths) {
      const arr = byArtist.get(r.artistId) ?? [];
      arr.push(r.listeners);
      byArtist.set(r.artistId, arr);
    }
    for (const [id, series] of byArtist) {
      const a = map.get(id);
      if (!a) continue;
      for (let i = 1; i < series.length; i++) {
        a.logReturns.push(Math.log(Math.max(series[i], 1) / Math.max(series[i - 1], 1)));
      }
      if (a.logReturns.length > 24) a.logReturns = a.logReturns.slice(-24);
    }

    const world: World = {
      runId: run.id,
      seed: run.seed,
      rng: new RNG(run.seed),
      simMs: run.simMs,
      startMs: run.startMs,
      speed: run.speed,
      running: run.running,
      tick: run.tick,
      lastMonthKey: run.lastMonthKey,
      indexBaseEqual: run.indexBaseEqual,
      indexBaseWeighted: run.indexBaseWeighted,
      index: { equal: 100, weighted: 100 },
      artists: map,
      order: artists.map((a) => a.id),
      bots: bots.map((b) => ({
        id: b.id,
        name: b.name,
        strategy: b.strategy,
        cash: b.cash,
        aggression: b.aggression,
        horizon: b.horizon,
        positions: new Map(
          b.positions.map((p) => [p.artistId, { qty: p.qty, costBasis: p.costBasis }]),
        ),
        dirtyPositions: new Set(),
      })),
      books,
      passiveLevel: 0,
      offerings: offerings.map((o) => ({
        id: o.id,
        artistId: o.artistId,
        pctRoyalty: o.pctRoyalty,
        askCredits: o.askCredits,
        termMonths: o.termMonths,
        openMs: o.openMs,
        expiresMs: o.expiresMs,
        status: o.status,
        filled: o.filled,
      })),
      priceRing: new Map(),
      tape: [],
      dirty: new Set(),
      pending: emptyPending(),
      changed: new Set(),
    };

    for (const a of map.values()) {
      world.priceRing.set(a.id, [{ t: world.simMs, p: a.price }]);
    }
    recomputeIndex(world);
    await seedTape(world);

    this.world = world;
    return world;
  }

  /**
   * This user's book in the current run, opening one at STARTING_CREDITS if
   * they have never traded this run. The Account row is written immediately
   * rather than queued, because its id is the thing every position and equity
   * point hangs off — a book has to be durable before it can be traded.
   */
  async ensureBook(userId: number): Promise<Book> {
    const w = await this.ensureLoaded();
    const existing = w.books.get(userId);
    if (existing) return existing;

    const row = await prisma.account.upsert({
      where: { runId_userId: { runId: w.runId, userId } },
      create: {
        runId: w.runId,
        userId,
        cash: STARTING_CREDITS,
        startingCash: STARTING_CREDITS,
        realisedPnl: 0,
        sessionStartEquity: STARTING_CREDITS,
      },
      update: {},
    });

    // The world may have been reloaded while the upsert was in flight; if a
    // book landed meanwhile, keep that one so two requests cannot end up
    // trading two different copies of the same cash.
    const raced = this.world?.books.get(userId);
    if (raced) return raced;

    const book: Book = {
      userId,
      account: {
        cash: row.cash,
        startingCash: row.startingCash,
        realisedPnl: row.realisedPnl,
        sessionStartEquity: row.sessionStartEquity,
      },
      positions: new Map(),
      offeringPositions: [],
      dirtyPositions: new Set(),
      accountDirty: false,
    };
    (this.world ?? w).books.set(userId, book);
    return book;
  }

  /** Boot: load state and start the wall clock. Idempotent. */
  async boot(): Promise<World> {
    const w = await this.ensureLoaded();
    this.startTimer();
    this.installShutdownHooks();
    return w;
  }

  /**
   * Keep the roster current while the process runs: refresh the two public
   * sources when they are stale and admit any artist that now qualifies,
   * without a reboot. Called hourly from instrumentation; every step is
   * tolerant of failure because none of it may stop the clock.
   */
  async maintainRoster(): Promise<{ added: number; remaining: number }> {
    const w = this.world;
    if (!w) return { added: 0, remaining: 0 };
    await ensureListenerSnapshot();
    const { remaining: wikiRemaining } = await ensureRosterCandidates();
    // The scenes: load any new file, confirm names on Deezer, then walk one
    // step outwards from the confirmed ones. Each is bounded by time so a
    // pass never runs long; what it does not reach waits for the next.
    let sceneRemaining = 0;
    try {
      await ensureSceneSeeds();
      const resolved = await resolveSceneArtists(SCENE_RESOLVE_BUDGET_MS);
      const walked = resolved.remaining > 0 ? { remaining: 0 } : await expandScenes(SCENE_EXPAND_BUDGET_MS);
      sceneRemaining = resolved.remaining + walked.remaining;
    } catch (e) {
      console.error("[scenes] maintenance failed", e);
    }
    const remaining = wikiRemaining + sceneRemaining;
    let added: ArtistState[] = [];
    try {
      added = await syncRoster(w.runId);
    } catch (e) {
      console.error("[roster] sync failed", e);
      return { added: 0, remaining };
    }
    // The sync wrote rows the loaded world has never seen; splice them in so
    // they quote and trade like everything else.
    for (const state of added) {
      if (w.artists.has(state.id)) continue;
      w.artists.set(state.id, state);
      w.order.push(state.id);
      w.priceRing.set(state.id, [{ t: w.simMs, p: state.price }]);
      pushTape(w, {
        id: `listing-${state.id}`,
        kind: "event",
        tMs: w.simMs,
        artistId: state.id,
        artistName: state.name,
        text: `${state.name} — new listing, ${state.genre}`,
        eventKind: "debut",
        magnitude: 0,
      });
    }
    return { added: added.length, remaining };
  }

  private hooksInstalled = false;

  /** Last write-behind on the way out, so a restart resumes where it stopped. */
  private installShutdownHooks() {
    if (this.hooksInstalled) return;
    this.hooksInstalled = true;
    const shutdown = async () => {
      try {
        await this.flush();
      } finally {
        process.exit(0);
      }
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  }

  private startTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.onTick();
    }, TICK_MS);
    // Never hold the process open on this alone.
    this.timer.unref?.();
  }

  private async onTick() {
    if (this.suspended) return;
    const w = this.world ?? (await this.ensureLoaded().catch(() => null));
    if (this.suspended || !w || !w.running) return;
    try {
      this.step(w, TICK_MS * w.speed);
      this.emit(w);
      if (w.tick % FLUSH_EVERY === 0) await this.flush();
    } catch (err) {
      console.error("[engine] tick failed", err);
    }
  }

  // ---------------------------------------------------------------- clock

  /**
   * Advance simulated time by `deltaMs`, stopping at every month boundary so
   * discrete monthly machinery runs exactly once per simulated month no matter
   * how large the step. A single tick at 43200× spans half a simulated day; a
   * jump-forward can span years.
   */
  step(w: World, deltaMs: number) {
    const target = w.simMs + deltaMs;
    let guard = 0;
    while (w.simMs < target && guard++ < 5000) {
      const nextMonth = monthKeyToMs(monthKey(w.simMs) + 1);
      const stop = Math.min(target, nextMonth);
      const span = stop - w.simMs;

      if (span > 0) {
        const days = span / MS_DAY;
        const r = w.rng.fork("adv", w.tick, guard);
        for (const id of w.order) {
          const a = w.artists.get(id)!;
          if (!a.active) continue;
          const before = a.listeners;
          advanceDays(a, r.fork(id), days);
          if (Math.abs(a.listeners / before - 1) > 1e-4) {
            w.dirty.add(id);
            // Listener counts are live values in the rankings table, so a
            // fundamentals move has to reach the client even if the quote
            // stands still.
            w.changed.add(id);
          }
        }
        w.simMs = stop;
      }

      if (w.simMs >= nextMonth) {
        this.monthRollover(w, nextMonth);
      }
    }

    w.tick += 1;
    runOrderFlow(w, w.rng.fork("flow", w.tick));

    // Prices only exist where q exists — refresh quotes and sample the ring.
    for (const id of w.order) {
      const a = w.artists.get(id)!;
      const headroom = ensureHeadroom(a.q, a.b, a.vMax);
      if (headroom.raised) {
        a.q = headroom.q;
        a.vMax = headroom.vMax;
        pushEvent(w, {
          artistId: a.id,
          kind: "capraise",
          magnitude: 1,
          headline: `${a.name} — contract cap raised, quote unchanged`,
        });
      }
      const p = lmsrPrice(a.q, a.b, a.vMax);
      if (Math.abs(p - a.price) > 1e-9) {
        a.prevPrice = a.price;
        a.price = p;
        w.dirty.add(id);
        w.changed.add(id);
        const ring = w.priceRing.get(id)!;
        ring.push({ t: w.simMs, p });
        if (ring.length > RING) ring.shift();
      }
    }

    recomputeIndex(w);
  }

  private monthRollover(w: World, tMs: number) {
    const mk = monthKey(tMs);
    // A month is closed exactly once. Cheap insurance against any path that
    // could replay one — a reload mid-jump, a control action racing the clock.
    if (mk <= w.lastMonthKey) return;
    const r = w.rng.fork("month", mk);

    // One draw for the whole market this month, before anything idiosyncratic.
    const marketShock = r.fork("market").normal(0, MARKET_SHOCK_SD);

    const live: { id: number; listeners: number }[] = [];
    for (const id of w.order) {
      const a = w.artists.get(id)!;
      if (!a.active || a.debutMs > tMs) continue;
      applyMarketShock(a, marketShock);
      for (const e of monthBoundary(a, r.fork(id), tMs)) pushEvent(w, e);
      w.dirty.add(id);
      live.push({ id, listeners: a.listeners });
    }

    live.sort((x, y) => y.listeners - x.listeners);
    live.forEach((entry, idx) => {
      const a = w.artists.get(entry.id)!;
      w.pending.months.push({
        artistId: a.id,
        monthKey: mk,
        dateMs: tMs,
        listeners: a.listeners,
        royalty: monthlyRoyalty(a),
        rank: idx + 1,
      });
    });

    if (Math.abs(marketShock) > MARKET_SHOCK_SD * 1.8) {
      pushEvent(w, {
        artistId: null,
        kind: marketShock > 0 ? "market" : "market",
        magnitude: Math.exp(marketShock) - 1,
        headline: `Streaming market ${marketShock > 0 ? "expands" : "contracts"} ${(
          (Math.exp(marketShock) - 1) * 100
        ).toFixed(1)}% this month`,
      });
    }

    accrueRoyalties(w, mk, tMs);
    refreshOfferings(w, r.fork("offer"), tMs);
    spawnArtists(w, r.fork("entry"), tMs);

    // Flow runs weekly, independently of the tick loop. Otherwise a jump
    // forward advances years of fundamentals while the market trades a handful
    // of times, and the venue reopens with every quote stale — one round per
    // month was not enough for repricing to keep up with the drift.
    for (let week = 0; week < 4; week++) {
      runOrderFlow(w, r.fork("weekflow", week));
    }

    w.lastMonthKey = mk;
    w.pending.indexPoints.push({
      tMs,
      equal: w.index.equal,
      weighted: w.index.weighted,
    });

    // One equity mark per book per simulated month. This used to be written on
    // every flush, which at 43200x produced six-figure row counts for a single
    // trader; multiplied across accounts that is the whole database. A monthly
    // close is also the right granularity for the curve the portfolio page
    // draws, since that is where royalties and fundamentals land.
    for (const book of w.books.values()) {
      const eq = portfolioValue(w, book);
      w.pending.equityPoints.push({
        userId: book.userId,
        tMs,
        equity: eq.equity,
        cash: book.account.cash,
        marketValue: eq.marketValue,
        realised: book.account.realisedPnl,
      });
    }
    for (const id of w.order) {
      const a = w.artists.get(id)!;
      w.pending.pricePoints.push({ artistId: id, tMs, price: a.price });
    }
  }

  // ---------------------------------------------------------- persistence

  async flush() {
    const w = this.world;
    if (!w || this.flushing) return;
    this.flushing = true;
    const dirty = [...w.dirty];
    const pending = w.pending;
    w.dirty = new Set();
    w.pending = emptyPending();

    // Books and bots are snapshotted the same way: take what changed, clear
    // the live sets so work arriving mid-flush is not lost, and merge back on
    // failure. Writing only these is what keeps the write transaction short —
    // it used to rewrite every bot's entire book on every pass.
    const bookWork = [...w.books.values()].map((book) => ({
      book,
      positions: [...book.dirtyPositions],
      account: book.accountDirty,
    }));
    for (const book of w.books.values()) {
      book.dirtyPositions = new Set();
      book.accountDirty = false;
    }
    const botWork = w.bots.map((bot) => ({ bot, positions: [...bot.dirtyPositions] }));
    for (const bot of w.bots) bot.dirtyPositions = new Set();

    try {
      await prisma.$transaction(
        async (tx) => {
        await tx.run.update({
          where: { id: w.runId },
          data: {
            simMs: w.simMs,
            speed: w.speed,
            running: w.running,
            tick: w.tick,
            lastMonthKey: w.lastMonthKey,
          },
        });

        // One statement per few hundred artists rather than one per artist.
        // The passive flow touches every live market each round, so with a
        // roster in the thousands the per-row form was most of the flush.
        const rows: ArtistState[] = [];
        for (const id of dirty) {
          const a = w.artists.get(id);
          if (a) rows.push(a);
        }
        for (let i = 0; i < rows.length; i += ARTIST_WRITE_BATCH) {
          await tx.$executeRawUnsafe(artistUpdateSql(rows.slice(i, i + ARTIST_WRITE_BATCH)));
        }

        for (const { book, positions, account } of bookWork) {
          if (account) {
            await tx.account.update({
              where: { runId_userId: { runId: w.runId, userId: book.userId } },
              data: { cash: book.account.cash, realisedPnl: book.account.realisedPnl },
            });
          }
          for (const artistId of positions) {
            const p = book.positions.get(artistId);
            if (!p) continue;
            await tx.position.upsert({
              where: {
                runId_userId_artistId: { runId: w.runId, userId: book.userId, artistId },
              },
              create: {
                runId: w.runId,
                userId: book.userId,
                artistId,
                qty: p.qty,
                costBasis: p.costBasis,
                realised: p.realised,
              },
              update: { qty: p.qty, costBasis: p.costBasis, realised: p.realised },
            });
          }
        }

        for (const { bot, positions } of botWork) {
          // A bot's cash only moves when it trades, so an empty set means
          // there is nothing to write for this desk at all.
          if (positions.length === 0) continue;
          await tx.bot.update({ where: { id: bot.id }, data: { cash: bot.cash } });
          for (const artistId of positions) {
            const p = bot.positions.get(artistId);
            if (!p) continue;
            await tx.botPosition.upsert({
              where: { botId_artistId: { botId: bot.id, artistId } },
              create: { botId: bot.id, artistId, qty: p.qty, costBasis: p.costBasis },
              update: { qty: p.qty, costBasis: p.costBasis },
            });
          }
        }

        if (pending.trades.length)
          await tx.trade.createMany({
            data: pending.trades.map((t) => ({ ...t, runId: w.runId })),
          });
        if (pending.events.length)
          await tx.marketEvent.createMany({
            data: pending.events.map((e) => ({ ...e, runId: w.runId })),
          });
        if (pending.pricePoints.length)
          await tx.pricePoint.createMany({ data: pending.pricePoints });
        if (pending.months.length) await insertMonths(tx, pending.months);
        if (pending.indexPoints.length)
          await tx.indexPoint.createMany({
            data: pending.indexPoints.map((p) => ({ ...p, runId: w.runId })),
          });
        if (pending.equityPoints.length)
          await tx.equityPoint.createMany({
            data: pending.equityPoints.map((p) => ({ ...p, runId: w.runId })),
          });
        if (pending.royaltyPayments.length)
          await tx.royaltyPayment.createMany({ data: pending.royaltyPayments });

        for (const o of dedupeById(pending.offeringUpdates)) {
          await tx.offering.update({
            where: { id: o.id },
            data: { status: o.status, filled: o.filled },
          });
        }
        for (const p of dedupeById(pending.offeringPositionUpdates)) {
          await tx.offeringPosition.update({
            where: { id: p.id },
            data: { royalties: p.royalties, monthsPaid: p.monthsPaid, active: p.active },
          });
        }
        },
        // Prisma's interactive transactions default to a 5 second budget. One
        // month rollover across 250 artists exceeds that on its own, so every
        // flush was failing and nothing durable was ever written — no month
        // rows, no price points, no index points. The retry then put the same
        // oversized batch back and it failed again, indefinitely.
        { timeout: 120_000, maxWait: 20_000 },
      );

      if (pending.newArtists.length) await this.admitEntrants(w, pending.newArtists);
      if (pending.newOfferings.length) await this.listOfferings(w, pending.newOfferings);
      if (pending.months.length) await this.pruneMonths(w);
      if (++this.flushesSincePrune >= PRUNE_EVERY_FLUSHES) {
        this.flushesSincePrune = 0;
        await this.pruneTape(w);
      }
    } catch (err) {
      console.error("[engine] flush failed", err);

      // Put the work back. The whole flush is one transaction, so a failure
      // rolls back run.lastMonthKey while the world keeps advancing — and the
      // next reload then replays months that were already written. Discarding
      // the batch here is what let the world and the database drift apart
      // permanently instead of retrying.
      for (const id of dirty) w.dirty.add(id);
      mergePending(w.pending, pending);
      for (const { book, positions, account } of bookWork) {
        for (const id of positions) book.dirtyPositions.add(id);
        if (account) book.accountDirty = true;
      }
      for (const { bot, positions } of botWork) {
        for (const id of positions) bot.dirtyPositions.add(id);
      }

      // If the run disappeared underneath us the world is orphaned and every
      // further write would fail the same way. Drop it and reload on next tick.
      const stillThere = await prisma.run
        .findUnique({ where: { id: w.runId }, select: { id: true } })
        .catch(() => null);
      if (!stillThere) this.world = null;
    } finally {
      this.flushing = false;
    }
  }

  /**
   * Insert this month's debuts and splice them into the live world. Done after
   * the transaction because an artist is not tradeable until it has the
   * database id every position, trade and price point will reference.
   */
  private async admitEntrants(w: World, drafts: Omit<ArtistState, "id">[]) {
    const before = await prisma.artist.count({ where: { runId: w.runId } });
    await prisma.artist.createMany({
      data: drafts.map((a) => ({
        runId: w.runId,
        name: a.name,
        genre: a.genre,
        tier: a.tier,
        debutTier: a.debutTier,
        debutMs: a.debutMs,
        active: true,
        trueQuality: a.trueQuality,
        hazardRate: a.hazardRate,
        driftMu: a.driftMu,
        sigma: a.sigma,
        breakoutP: a.breakoutP,
        listeners: a.listeners,
        listeners30: a.listeners30,
        listeners90: a.listeners90,
        volatility: a.volatility,
        royaltyRate: a.royaltyRate,
        unitScale: a.unitScale,
        q: a.q,
        b: a.b,
        vMax: a.vMax,
        price: a.price,
        prevPrice: a.prevPrice,
      })),
    });

    const created = await prisma.artist.findMany({
      where: { runId: w.runId },
      orderBy: { id: "asc" },
      skip: before,
      select: { id: true, name: true },
    });

    const byName = new Map(created.map((c) => [c.name, c.id]));
    for (const draft of drafts) {
      const id = byName.get(draft.name);
      if (id === undefined) continue;
      const state: ArtistState = { ...draft, id };
      w.artists.set(id, state);
      w.order.push(id);
      w.priceRing.set(id, [{ t: w.simMs, p: state.price }]);
      pushTape(w, {
        id: `debut-${id}`,
        kind: "event",
        tMs: state.debutMs,
        artistId: id,
        artistName: state.name,
        text: `${state.name} — debut listing, ${state.genre}`,
        eventKind: "debut",
        magnitude: 0,
      });
    }
  }

  /** Same deferred-id treatment as debuts: an offering is not investable
   * until it has the database id a position will reference. */
  private async listOfferings(w: World, drafts: Omit<OfferingState, "id">[]) {
    for (const d of drafts) {
      const row = await prisma.offering.create({ data: { ...d, runId: w.runId } });
      w.offerings.push({ ...d, id: row.id });
    }
    // Closed and expired listings stay in the database for the cohort view;
    // the world only carries what can still change.
    const held = new Set<number>();
    for (const book of w.books.values()) {
      for (const p of book.offeringPositions) held.add(p.offeringId);
    }
    w.offerings = w.offerings.filter((o) => o.status === "OPEN" || held.has(o.id));
  }

  /**
   * Monthly housekeeping: fundamentals age out by month key.
   *
   * Only meaningful after a rollover, so it stays on the rollover path.
   */
  private async pruneMonths(w: World) {
    await prisma.artistMonth.deleteMany({
      where: {
        artist: { runId: w.runId },
        monthKey: { lt: w.lastMonthKey - MONTH_RETENTION },
      },
    });
  }

  /**
   * Trim the append-only feeds.
   *
   * This runs on a flush cadence rather than on month rollovers, which is the
   * correction to a real failure: the bots print on the order of a hundred
   * trades a second, and at 1x a month rollover arrives once per real month.
   * Hanging the only ceiling off rollovers meant the table grew by a million
   * rows between them, which is how a 500MB volume filled.
   */
  private async pruneTape(w: World) {
    // Bot fills only. A person's own trades are their blotter and their
    // realised P&L history, there are a handful of them against the bots'
    // millions, and deleting them to make room for machine noise would empty
    // the one table they can see.
    const botFills = { runId: w.runId, actor: "BOT" };
    await trimById(
      TRADE_RETENTION,
      (skip) =>
        prisma.trade.findMany({
          where: botFills, orderBy: { id: "desc" }, skip, take: 1, select: { id: true },
        }),
      (id) => prisma.trade.deleteMany({ where: { ...botFills, id: { lte: id } } }),
      () => prisma.trade.count({ where: botFills }),
    );

    // Price points are not scoped to a run — they hang off the artist — so
    // this trims globally rather than per run.
    await trimById(
      PRICE_POINT_RETENTION,
      (skip) =>
        prisma.pricePoint.findMany({
          orderBy: { id: "desc" }, skip, take: 1, select: { id: true },
        }),
      (id) => prisma.pricePoint.deleteMany({ where: { id: { lte: id } } }),
      () => prisma.pricePoint.count(),
    );
    await trimById(
      SERIES_RETENTION,
      (skip) =>
        prisma.indexPoint.findMany({
          where: { runId: w.runId },
          orderBy: { id: "desc" }, skip, take: 1, select: { id: true },
        }),
      (id) => prisma.indexPoint.deleteMany({ where: { runId: w.runId, id: { lte: id } } }),
      () => prisma.indexPoint.count({ where: { runId: w.runId } }),
    );
    await trimById(
      SERIES_RETENTION,
      (skip) =>
        prisma.marketEvent.findMany({
          where: { runId: w.runId },
          orderBy: { id: "desc" }, skip, take: 1, select: { id: true },
        }),
      (id) => prisma.marketEvent.deleteMany({ where: { runId: w.runId, id: { lte: id } } }),
      () => prisma.marketEvent.count({ where: { runId: w.runId } }),
    );

    // Equity points are per account, so the ceiling is per account too —
    // trimming the table as a whole would delete a quiet trader's entire
    // curve to make room for a busy one's.
    for (const book of w.books.values()) {
      const where = { runId: w.runId, userId: book.userId };
      await trimById(
        SERIES_RETENTION,
        (skip) =>
          prisma.equityPoint.findMany({
            where, orderBy: { id: "desc" }, skip, take: 1, select: { id: true },
          }),
        (id) => prisma.equityPoint.deleteMany({ where: { ...where, id: { lte: id } } }),
        () => prisma.equityPoint.count({ where }),
      );
    }
  }

  // -------------------------------------------------------------- controls

  async setRunning(running: boolean) {
    const w = await this.ensureLoaded();
    w.running = running;
    await this.flush();
    return w;
  }

  async setSpeed(speed: number) {
    const w = await this.ensureLoaded();
    w.speed = SPEEDS.includes(speed as (typeof SPEEDS)[number]) ? speed : 1440;
    await this.flush();
    return w;
  }

  /** Jump forward by a fixed span of simulated time, running every month. */
  async jump(days: number) {
    const w = await this.ensureLoaded();
    this.suspended = true;
    try {
      let remaining = Math.max(0, Math.min(days, 3650)) * MS_DAY;
      // Advance in slices, persisting each one. A ten-year jump in a single
      // step queues something like 30,000 month rows and as many price points
      // into one transaction; slicing keeps every batch a size SQLite can
      // actually commit, and means a failure costs one slice rather than the
      // whole jump.
      while (remaining > 0) {
        const slice = Math.min(remaining, JUMP_SLICE_MS);
        this.step(w, slice);
        remaining -= slice;
        await this.flush();
      }
      this.emit(w);
    } finally {
      this.suspended = false;
    }
    return w;
  }

  /**
   * Move a listing to its verified audience, live.
   *
   * An approved distributor report says how many streams the artist really
   * has a month; the listing opens at the listener-equivalent of that from
   * now on. The price does not move — the contract is redenominated so each
   * one is worth what it was — and every open position stands. Prices that
   * follow are the market's reaction to the new size, which is the point.
   */
  async verifyListing(artistId: number, monthlyStreams: number, userId: number): Promise<{ before: number; after: number } | null> {
    const w = await this.ensureLoaded();
    const a = w.artists.get(artistId);
    if (!a || !a.active || !(a.listeners > 0)) return null;
    const anchor = Math.max(150, Math.round(monthlyStreams / STREAMS_PER_LISTENER));
    const r = new RNG(w.seed).fork("verify", artistId, Math.round(monthlyStreams));
    this.suspended = true;
    try {
      // Anything the clock has changed is written first, so the row the
      // resize reads is current and nothing of it is overwritten afterwards.
      await this.flush();
      const { k, next } = rescaleListing(a, anchor, r);
      await persistResize(w.runId, next, k, { streams: monthlyStreams, userId });
      Object.assign(a, next);
      w.dirty.delete(artistId);
      pushTape(w, {
        id: `verified-${artistId}-${Date.now()}`,
        kind: "event",
        tMs: w.simMs,
        artistId,
        artistName: a.name,
        text: `${a.name} — audience verified from a distributor report: ${fmtStreams(monthlyStreams)} streams a month`,
        eventKind: "verified",
        magnitude: Math.log(k),
      });
      this.emit(w);
      return { before: a.listeners / k, after: a.listeners };
    } finally {
      this.suspended = false;
    }
  }

  async reset(seed: number) {
    // The clock must not tick against a world that is being replaced: it would
    // reload a half-deleted run and replay months into the fresh universe.
    this.suspended = true;
    try {
      this.world = null;
      await resetRun(seed);
      const w = await this.ensureLoaded();
      this.emit(w);
      return w;
    } finally {
      this.suspended = false;
    }
  }

  // ---------------------------------------------------------------- stream

  subscribe(userId: number | null, send: (frame: StreamFrame) => void): () => void {
    const sub: Subscriber = { userId, send };
    this.subscribers.add(sub);
    return () => this.subscribers.delete(sub);
  }

  frame(w: World, full = false, userId: number | null = null): StreamFrame {
    const ids = full ? w.order : [...w.changed];
    const book = userId == null ? undefined : w.books.get(userId);
    return {
      simMs: w.simMs,
      tick: w.tick,
      speed: w.speed,
      running: w.running,
      wallMs: Date.now(),
      index: w.index,
      prices: ids.map((id) => {
        const a = w.artists.get(id)!;
        return [id, a.price, a.prevPrice, a.listeners] as [number, number, number, number];
      }),
      tape: w.tape.slice(0, 40),
      account: book ? accountFrame(w, book) : null,
    };
  }

  private emit(w: World) {
    if (this.subscribers.size === 0) {
      w.changed.clear();
      return;
    }
    // The market half of the frame is identical for everyone, so it is built
    // once; only the account block is per-viewer, and it is spliced on by
    // shallow copy so the price array and tape stay shared.
    const base = this.frame(w);
    for (const sub of this.subscribers) {
      const book = sub.userId == null ? undefined : w.books.get(sub.userId);
      try {
        sub.send(book ? { ...base, account: accountFrame(w, book) } : base);
      } catch {
        /* a dead subscriber must not stop the clock */
      }
    }
    w.changed.clear();
  }
}

// ---------------------------------------------------------------- helpers

export function portfolioValue(w: World, book: Book) {
  let marketValue = 0;
  let cost = 0;
  for (const [artistId, p] of book.positions) {
    if (p.qty === 0) continue;
    const a = w.artists.get(artistId);
    if (!a) continue;
    marketValue += p.qty * a.price;
    cost += p.costBasis;
  }
  return {
    marketValue,
    cost,
    unrealised: marketValue - cost,
    equity: book.account.cash + marketValue,
  };
}

export function accountFrame(w: World, book: Book): AccountFrame {
  const eq = portfolioValue(w, book);
  return {
    cash: book.account.cash,
    equity: eq.equity,
    marketValue: eq.marketValue,
    realisedPnl: book.account.realisedPnl,
    unrealisedPnl: eq.unrealised,
    sessionPnl: eq.equity - book.account.sessionStartEquity,
  };
}

/**
 * Trim an append-only table to its newest `keep` rows.
 *
 * Finds the oldest id worth keeping by offset, then deletes everything at or
 * below it in one statement. Only runs once the table is 25% past its ceiling,
 * so the offset scan is amortised rather than paid on every month rollover.
 */
async function trimById(
  keep: number,
  cutoff: (skip: number) => Promise<{ id: number }[]>,
  remove: (id: number) => Promise<unknown>,
  total: () => Promise<number>,
) {
  if ((await total()) <= keep * 1.25) return;
  const [edge] = await cutoff(keep);
  if (edge) await remove(edge.id);
}

export function recomputeIndex(w: World) {
  let sum = 0;
  let n = 0;
  let wSum = 0;
  let lSum = 0;
  for (const id of w.order) {
    const a = w.artists.get(id)!;
    if (!a.active) continue;
    sum += a.price;
    n++;
    wSum += a.price * a.listeners;
    lSum += a.listeners;
  }
  const equalRaw = n ? sum / n : 0;
  const weightedRaw = lSum ? wSum / lSum : 0;
  w.index = {
    equal: equalRaw / w.indexBaseEqual,
    weighted: weightedRaw / w.indexBaseWeighted,
  };
}

/**
 * Month rows, written INSERT OR IGNORE.
 *
 * A simulated month is closed exactly once in memory, but a failed flush can
 * leave the durable lastMonthKey behind the world's, and the replay that
 * follows a reload collides on (artistId, monthKey). Prisma's createMany has
 * no skipDuplicates on SQLite, so the idempotency goes in the statement.
 */
async function insertMonths(
  tx: Pick<PrismaClient, "$executeRawUnsafe">,
  rows: PendingWrites["months"],
) {
  const CHUNK = 400; // 6 bound parameters per row, well inside SQLite's limit
  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = rows.slice(i, i + CHUNK);
    const placeholders = batch.map(() => "(?,?,?,?,?,?)").join(",");
    const values = batch.flatMap((r) => [
      r.artistId, r.monthKey, r.dateMs, r.listeners, r.royalty, r.rank,
    ]);
    await tx.$executeRawUnsafe(
      `INSERT OR IGNORE INTO "ArtistMonth"
         ("artistId","monthKey","dateMs","listeners","royalty","rank")
       VALUES ${placeholders}`,
      ...values,
    );
  }
}

/** Fold a failed flush's batch back into the live queue for the next attempt. */
function mergePending(into: PendingWrites, failed: PendingWrites) {
  into.trades.unshift(...failed.trades);
  into.events.unshift(...failed.events);
  into.pricePoints.unshift(...failed.pricePoints);
  into.months.unshift(...failed.months);
  into.indexPoints.unshift(...failed.indexPoints);
  into.equityPoints.unshift(...failed.equityPoints);
  into.royaltyPayments.unshift(...failed.royaltyPayments);
  into.newArtists.unshift(...failed.newArtists);
  into.newOfferings.unshift(...failed.newOfferings);
  into.offeringUpdates.unshift(...failed.offeringUpdates);
  into.offeringPositionUpdates.unshift(...failed.offeringPositionUpdates);
}

/** Last write wins: a row touched twice in one batch only needs one update. */
function dedupeById<T extends { id: number }>(rows: T[]): T[] {
  const m = new Map<number, T>();
  for (const r of rows) m.set(r.id, r);
  return [...m.values()];
}

function emptyPending(): PendingWrites {
  return {
    trades: [],
    events: [],
    pricePoints: [],
    months: [],
    indexPoints: [],
    equityPoints: [],
    royaltyPayments: [],
    newArtists: [],
    newOfferings: [],
    offeringUpdates: [],
    offeringPositionUpdates: [],
  };
}

/** Monotone-ish ramp through the three persisted listener marks. */
function rebuildTrail(l90: number, l30: number, now: number): number[] {
  const trail: number[] = [];
  for (let i = 0; i < 120; i++) {
    if (i < 30) trail.push(l90);
    else if (i < 90) {
      const t = (i - 30) / 60;
      trail.push(l90 * (1 - t) + l30 * t);
    } else {
      const t = (i - 90) / 30;
      trail.push(l30 * (1 - t) + now * t);
    }
  }
  return trail;
}

async function seedTape(w: World) {
  const events = await prisma.marketEvent.findMany({
    where: { runId: w.runId },
    orderBy: { id: "desc" },
    take: 60,
    include: { artist: { select: { name: true } } },
  });
  for (const e of events.reverse()) {
    pushTape(w, {
      id: `db-e${e.id}`,
      kind: "event",
      tMs: e.tMs,
      artistId: e.artistId,
      artistName: e.artist?.name ?? "—",
      text: e.headline,
      eventKind: e.kind,
      magnitude: e.magnitude,
    });
  }
}

// A module-level singleton, pinned to globalThis so Next's dev-mode module
// reloading cannot start a second clock against the same database.
const g = globalThis as unknown as { __cadenceEngine?: Engine };
export const engine = (g.__cadenceEngine ??= new Engine());
export type { Engine };
