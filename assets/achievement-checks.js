// Achievements: works out which of data/achievements.json's 50 a save has earned, and remembers them.
// Loaded on every page, because a save can be uploaded from any of them.
Dex.achievements = (() => {
  const KEY = "achievementsEarned";
  const NO_TIME = 215999; // a Trainer Tower time of an hour or more means none
  const STARTER_LINES = [[1, 2, 3], [7, 8, 9], [4, 5, 6]]; // by the save's `starter`
  const CLAMPERL = 366; // its evolution items aren't in FireRed/LeafGreen
  const BALLS = { poke: "Poké Ball", great: "Great Ball", ultra: "Ultra Ball", master: "Master Ball" };

  let dataP = null;
  const load = () => (dataP ??= Dex.json("data/achievements.json"));

  const UNKNOWN = { state: "unknown" };
  const count = (have, goal) => ({ state: have >= goal ? "earned" : "open", have: Math.min(have, goal), goal });
  const yes = (ok) => count(ok ? 1 : 0, 1);

  // Pokémon that still have an evolution possible in FireRed/LeafGreen (trading counts), among `ids`.
  async function evolvers(ids) {
    const find = (node, id) => node.id === id ? node : (node.next || []).map((n) => find(n, id)).find(Boolean);
    const can = await Promise.all([...new Set(ids)].map(async (id) => {
      if (!id || id === CLAMPERL) return null;
      const { evolution } = await Dex.json(`data/pokemon/${Dex.pad(id)}.json`);
      const next = (evolution && find(evolution, id)?.next) || [];
      return next.some((n) => !n.note?.startsWith("Not possible in FireRed/LeafGreen")) ? id : null;
    }));
    return new Set(can.filter(Boolean));
  }

  // Checks every achievement against a parsed save: {id: {state: "earned" | "open" | "unknown", have, goal}}.
  // "unknown": the save was stored before the site read that part of it, or that part can't be read.
  async function evaluate(save) {
    const [data, areas, list] = await Promise.all([load(), Dex.json("data/areas.json"), Dex.json("data/pokemon.json")]);
    const flag = (n) => (parseInt(save.flags.substr((n >> 3) * 2, 2), 16) & (1 << (n & 7))) !== 0;
    const isSet = (f) => flag(Number(f));
    const owned = new Set(save.owned), seen = new Set(save.seen);
    const mons = [...save.party, ...save.boxes.flatMap((b) => b.mons)].filter((m) => m && !m.egg);
    const floors = areas.areas.flatMap((a) => a.areas);
    const types = Object.fromEntries(list.map((p) => [p.id, p.types]));
    const teams = save.hof?.map((team) => team.filter((m) => !m.egg)).filter((team) => team.length);
    const canEvolve = await evolvers((teams || []).filter((t) => t.length === 6).flat().map((m) => m.species));

    // The best of a value over the save's Pokémon; unknown if the stored save doesn't have it.
    const best = (value, goal) => {
      const all = mons.map(value).filter((v) => v != null);
      return mons.length && !all.length ? UNKNOWN : count(Math.max(0, ...all), goal);
    };
    const monTests = {
      friendship: (c) => best((m) => m.friendship, c.min),
      level: (c) => best((m) => m.level, c.min),
      evTotal: (c) => best((m) => m.evs?.reduce((a, b) => a + b, 0), c.min),
      salesmanGyarados: (c) => !isSet(c.flag) ? yes(false) : save.trainerId == null ? UNKNOWN
        : yes(mons.some((m) => m.species === c.species && m.metLevel === c.metLevel && m.metLocation === c.metLocation
          && m.ball === c.ball && m.otId === save.trainerId)),
    };
    const teamTests = {
      starter: () => (team) => team.some((m) => STARTER_LINES[save.starter]?.includes(m.species) && m.otId === save.trainerId),
      maxSize: (c) => (team) => team.length <= c.max,
      maxLevel: (c) => (team) => team.every((m) => m.level <= c.max),
      sharedType: (c) => (team) => team.length === c.size && Dex.TYPES.some((t) => team.every((m) => types[m.species]?.includes(t))),
      canEvolve: (c) => (team) => team.length === c.size && team.every((m) => canEvolve.has(m.species)),
    };
    const checks = {
      flagsAll: (c) => count(c.flags.filter(isSet).length, c.flags.length),
      flagsAny: (c) => yes(c.flags.some(isSet)),
      flagsCount: (c) => count(c.flags.filter(isSet).length, c.goal),
      flagGroups: (c) => count(c.groups.filter((g) => g.some(isSet)).length, c.groups.length),
      counter: (c) => save.stats?.[c.index] == null ? UNKNOWN : count(save.stats[c.index], c.goal),
      caughtCount: (c) => count([...owned].filter((id) => id <= c.max).length, c.goal),
      caughtAll: (c) => count(c.dex.filter((id) => owned.has(id)).length, c.dex.length),
      caughtGroups: (c) => count(c.groups.filter((g) => g.some((id) => owned.has(id))).length, c.groups.length),
      seenAny: (c) => yes(c.dex.some((id) => seen.has(id) || owned.has(id))),
      mon: (c) => monTests[c.test](c),
      partyLevels: (c) => count(save.party.filter((m) => !m.egg && m.level >= c.min).length, c.count),
      trainers: (c) => count(new Set(floors.flatMap((f) => f.trainers).filter((t) => flag(areas.trainers[t.id].flag))
        .map((t) => Dex.trainerKey(t.id))).size, c.goal),
      items: (c) => count(new Set(floors.flatMap((f) => f.items)
        .filter((i) => i.flag != null && !i.renew && !!i.hidden === c.hidden && flag(i.flag)).map((i) => i.flag)).size, c.goal),
      trainerTower: (c) => !save.tower ? UNKNOWN : count(save.tower.filter((t) => t < NO_TIME).length, c.goal),
      fameChecker: (c) => !save.fame ? UNKNOWN
        : count(save.fame.reduce((n, v) => n + [0, 1, 2, 3, 4, 5].filter((b) => v & (1 << b)).length, 0), c.goal),
      hofTeam: (c) => !teams ? UNKNOWN : yes(teams.some(teamTests[c.test](c))),
    };
    return Object.fromEntries(data.achievements.map((a) => [a.id, checks[a.check.type](a.check)]));
  }

  // What each trainer has earned: {"<trainerId>:<name>": {<achievement id>: {at, play}, new: [ids]}}.
  // `at` is when the save that first showed it was uploaded and `play` its play time; `new` is what the
  // latest upload added. Only ever added to: it outlives removing the save.
  const readAll = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

  // Checks a save, remembers anything newly earned, and returns {results, earned, isNew}: `earned` maps ids to
  // {at, play} (null for a save too old to say whose it is). `upload` marks a save just uploaded.
  async function record(save, { upload = false } = {}) {
    const results = await evaluate(save);
    const done = Object.keys(results).filter((id) => results[id].state === "earned");
    if (save.trainerId == null) return { results, earned: Object.fromEntries(done.map((id) => [id, null])), isNew: [] };
    const all = readAll(), key = `${save.trainerId}:${save.name}`;
    const first = !all[key];
    const mine = (all[key] ??= { new: [] });
    const added = done.filter((id) => !mine[id]);
    const play = `${save.playTime.h}:${String(save.playTime.m).padStart(2, "0")}`;
    for (const id of added) mine[id] = { at: save.imported, play };
    if (upload) mine.new = first ? [] : added; // a first upload is a starting point, not news
    if (first || upload || added.length) try { localStorage.setItem(KEY, JSON.stringify(all)); } catch {}
    const { new: isNew, ...earned } = mine;
    return { results, earned, isNew };
  }

  // The Trainer Card color for a number of achievements, and the next one (undefined at the top).
  const rank = (data, n) => ({ now: data.ranks.filter((r) => r.at <= n).pop(), next: data.ranks.find((r) => r.at > n) });

  return { load, evaluate, record, rank, BALLS };
})();
