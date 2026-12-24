// Reads a FireRed/LeafGreen save file (.sav) or an emulator save state in the browser. Nothing is uploaded.
//
// Layout (from pokefirered's include/save.h, global.h, pokemon.h): the 128 KB flash
// holds two save slots of 14 sectors; each sector is 3968 bytes of data and a footer
// with its id, checksum, signature 0x08012025 and a save counter. Sectors rotate,
// so they are put back in id order; the slot with the higher counter is the newest.
// Sector 0 is SaveBlock2 (trainer, Pokédex), 1-4 SaveBlock1 (party, bag, flags),
// 5-13 the PC boxes. After the two slots, sectors 28-29 hold the Hall of Fame (one copy).
//
// A save state is a copy of the console's memory instead, so the same blocks are read from where the running
// game keeps them (see fromState). It's as new as the moment it was made; the in-game save inside it can be older.
const DexSaveFile = (() => {
  const SECTOR = 0x1000, DATA = 3968, PER_SLOT = 14, SIGNATURE = 0x08012025;
  const SB1_SIZE = 0x3D68, STORAGE_SIZE = 0x83D0;
  const HOF_SECTOR = 28, HOF_TEAMS = 50, HOF_MON = 20, FLAG_GAME_CLEAR = 0x82C;
  // The bag's pockets and the PC's item storage, as [offset in SaveBlock1, slots] (global.h).
  const POCKETS = { items: [0x310, 42], keyItems: [0x3B8, 30], balls: [0x430, 13], tms: [0x464, 58], berries: [0x54C, 43], pc: [0x298, 30] };
  const FLAGS_AT = 0xEE0, FLAG_BERRY_POUCH = 0x847, ITEM_BERRY_POUCH = 365;
  // Where the running game keeps things: the same in English FireRed and LeafGreen, 1.0 and 1.1 (pret's symbol files).
  // The save blocks sit up to 124 bytes past these addresses, moved now and then; three pointers in IWRAM say where.
  const EWRAM = 0x02000000, EWRAM_SIZE = 0x40000, IWRAM_SIZE = 0x8000, PALETTE_SIZE = 0x400;
  const RAM = { sb1: 0x0202552C, sb2: 0x02024588, pc: 0x02029314, party: 0x02024284, partyCount: 0x02024029, questLog: 0x0203ADFA };
  const POINTERS = 0x5008; // in IWRAM: gSaveBlock1Ptr, gSaveBlock2Ptr, gPokemonStoragePtr
  // The game's counters the site uses (constants/game_stat.h): 1 play time at the first Hall of Fame, 5 steps,
  // 10 Hall of Fame entries, 13 eggs hatched, 14 evolutions, 26 Splash used, 28 slot jackpots, 43 ledges jumped.
  const STATS = [1, 5, 10, 13, 14, 26, 28, 43];
  // personality % 24 -> where growth, attacks, EVs and misc sit (GetSubstruct).
  const ORDER = [[0,1,2,3],[0,1,3,2],[0,2,1,3],[0,3,1,2],[0,2,3,1],[0,3,2,1],[1,0,2,3],[1,0,3,2],
    [2,0,1,3],[3,0,1,2],[2,0,3,1],[3,0,2,1],[1,2,0,3],[1,3,0,2],[2,1,0,3],[3,1,0,2],[2,3,0,1],
    [3,2,0,1],[1,2,3,0],[1,3,2,0],[2,1,3,0],[3,1,2,0],[2,3,1,0],[3,2,1,0]];
  const NATURES = ["Hardy","Lonely","Brave","Adamant","Naughty","Bold","Docile","Relaxed","Impish","Lax",
    "Timid","Hasty","Serious","Jolly","Naive","Modest","Mild","Quiet","Bashful","Rash","Calm","Gentle",
    "Sassy","Careful","Quirky"];
  const BALLS = [null, "Master Ball", "Ultra Ball", "Great Ball", "Poké Ball", "Safari Ball", "Net Ball",
    "Dive Ball", "Nest Ball", "Repeat Ball", "Timer Ball", "Luxury Ball", "Premier Ball"];

  // The game's English character set (charmap.txt), enough for names.
  const CHARS = {0x00: " ", 0x1B: "é", 0xAB: "!", 0xAC: "?", 0xAD: ".", 0xAE: "-", 0xB0: "…", 0xB1: "“",
    0xB2: "”", 0xB3: "‘", 0xB4: "’", 0xB5: "♂", 0xB6: "♀", 0xB8: ",", 0xBA: "/", 0x5C: "(", 0x5D: ")"};
  for (let i = 0; i < 10; i++) CHARS[0xA1 + i] = String(i);
  for (let i = 0; i < 26; i++) { CHARS[0xBB + i] = String.fromCharCode(65 + i); CHARS[0xD5 + i] = String.fromCharCode(97 + i); }
  const text = (bytes) => {
    let s = "";
    for (const b of bytes) { if (b === 0xFF) break; s += CHARS[b] ?? ""; }
    return s.trim();
  };

  function sectorChecksum(view, off, size) {
    let sum = 0;
    for (let i = 0; i < size; i += 4) sum = (sum + view.getUint32(off + i, true)) >>> 0;
    return ((sum >>> 16) + sum) & 0xFFFF;
  }

  // The newest slot whose 14 sectors are all present and valid, as {id -> offset}.
  function newestSlot(view) {
    const slots = [];
    for (let slot = 0; slot < 2; slot++) {
      const sectors = {};
      let counter = null, ok = true;
      for (let i = 0; i < PER_SLOT; i++) {
        const off = (slot * PER_SLOT + i) * SECTOR;
        if (off + SECTOR > view.byteLength || view.getUint32(off + 0xFF8, true) !== SIGNATURE) { ok = false; break; }
        const id = view.getUint16(off + 0xFF4, true);
        const size = id === 0 ? 0xF24 : id <= 4 ? Math.min(DATA, SB1_SIZE - (id - 1) * DATA)
          : Math.min(DATA, STORAGE_SIZE - (id - 5) * DATA);
        if (id >= PER_SLOT || view.getUint16(off + 0xFF6, true) !== sectorChecksum(view, off, size)) { ok = false; break; }
        sectors[id] = off;
        counter = view.getUint32(off + 0xFFC, true);
      }
      if (ok && Object.keys(sectors).length === PER_SLOT) slots.push({ sectors, counter });
    }
    if (!slots.length) return null;
    return slots.sort((a, b) => b.counter - a.counter)[0].sectors;
  }

  // Where the sectors start: the footer signature is at 0xFF8 of every sector, so any hit
  // gives the alignment. A raw .sav starts at 0; an NX2Apple .dmsync (its cloud sync archive) holds one, uncompressed, after its headers.
  function saveStart(bytes) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i + 4 <= bytes.byteLength; i++) {
      if (v.getUint32(i, true) === SIGNATURE) return (((i - 0xFF8) % SECTOR) + SECTOR) % SECTOR;
    }
    return -1;
  }

  // Concatenate a save block's sectors.
  function block(bytes, sectors, first, last) {
    const out = new Uint8Array((last - first + 1) * DATA);
    for (let id = first; id <= last; id++) out.set(bytes.subarray(sectors[id], sectors[id] + DATA), (id - first) * DATA);
    return new DataView(out.buffer);
  }

  function readMon(v, off, meta, party) {
    const personality = v.getUint32(off, true), otId = v.getUint32(off + 4, true);
    const flags = v.getUint8(off + 19);
    if (!(flags & 2) || (flags & 1)) return null; // no species, or a bad egg
    const key = (personality ^ otId) >>> 0;
    const secure = new DataView(new ArrayBuffer(48));
    let sum = 0;
    for (let i = 0; i < 48; i += 4) secure.setUint32(i, (v.getUint32(off + 32 + i, true) ^ key) >>> 0, true);
    for (let i = 0; i < 48; i += 2) sum = (sum + secure.getUint16(i, true)) & 0xFFFF;
    if (sum !== v.getUint16(off + 28, true)) return null; // checksum mismatch: corrupt
    const at = ORDER[personality % 24].map((p) => p * 12);
    const [g, a, e, m] = at;
    const internal = secure.getUint16(g, true);
    const national = meta.species[internal] || 0;
    const exp = secure.getUint32(g + 4, true);
    const ivs = secure.getUint32(m + 4, true);
    const egg = !!((ivs >>> 30) & 1) || !!(flags & 4);
    const origins = secure.getUint16(m + 2, true);
    let level = party ? v.getUint8(off + 84) : 0;
    if (!level && national) {
      const table = meta.exp[meta.growth[national]];
      level = 1;
      while (level <= 100 && table[level] <= exp) level++;
      level -= 1;
    }
    const tid = otId & 0xFFFF, sid = otId >>> 16;
    // Stats in the order HP, Attack, Defense, Sp. Atk, Sp. Def, Speed. IVs are 5 bits each,
    // packed HP, Atk, Def, Speed, SpA, SpD; EVs are a byte each in that same order.
    const iv = (i) => (ivs >>> (5 * i)) & 31, ev = (i) => secure.getUint8(e + i);
    const SAVE_ORDER = [0, 1, 2, 4, 5, 3]; // HP, Atk, Def, SpA, SpD, Spe <- HP, Atk, Def, Spe, SpA, SpD
    const ivList = SAVE_ORDER.map(iv), evList = SAVE_ORDER.map(ev);
    // A party Pokémon also stores its stats: current HP, then max HP, Atk, Def, Speed, SpA, SpD.
    const stats = party ? [88, 90, 92, 96, 98, 94].map((o) => v.getUint16(off + o, true)) : null;
    const moves = [0, 2, 4, 6].map((i) => meta.moves[secure.getUint16(a + i, true)]).filter(Boolean);
    return {
      species: national,
      nickname: text(new Uint8Array(v.buffer, v.byteOffset + off + 8, 10)),
      level, egg, moves,
      item: meta.items[secure.getUint16(g + 2, true)] || null,
      nature: NATURES[personality % 25],
      shiny: ((tid ^ sid ^ (personality >>> 16) ^ (personality & 0xFFFF)) >>> 0) < 8,
      ot: text(new Uint8Array(v.buffer, v.byteOffset + off + 20, 7)),
      ivs: ivList, evs: evList, abilitySlot: (ivs >>> 31) & 1,
      stats, hp: party ? v.getUint16(off + 86, true) : null,
      // Friendship (0-255) sits in the growth substructure after PP bonuses; in an egg it counts hatch cycles.
      friendship: egg ? null : secure.getUint8(g + 9),
      otId, metLevel: origins & 0x7F, metLocation: secure.getUint8(m + 1),
      ball: BALLS[(origins >> 11) & 0xF] || null,
    };
  }

  function items(v, off, count, key, meta) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const id = v.getUint16(off + i * 4, true);
      const qty = (v.getUint16(off + i * 4 + 2, true) ^ key) & 0xFFFF;
      if (id && meta.items[id]) out.push([meta.items[id], qty]);
    }
    return out;
  }

  const bits = (v, off, n) => {
    const out = [];
    for (let i = 0; i < n; i++) if (v.getUint8(off + (i >> 3)) & (1 << (i & 7))) out.push(i + 1);
    return out;
  };

  // The winning teams the Hall of Fame keeps (the last 50, oldest first): [[{species, level, otId, egg}], …].
  // `off` is where its two sectors start; null if they can't be read (a trimmed file or a bad sector).
  function hallOfFame(whole, off, meta) {
    if (off < 0 || whole.length < off + 2 * SECTOR) return null;
    const view = new DataView(whole.buffer, whole.byteOffset, whole.byteLength);
    const out = new Uint8Array(2 * DATA);
    for (let i = 0; i < 2; i++, off += SECTOR) {
      // These sectors keep their checksum where the others keep their id. An empty one's checksum is 0.
      if (view.getUint32(off + 0xFF8, true) !== SIGNATURE || view.getUint16(off + 0xFF4, true) !== sectorChecksum(view, off, DATA)) return null;
      out.set(whole.subarray(off, off + DATA), i * DATA);
    }
    const v = new DataView(out.buffer), teams = [];
    for (let t = 0; t < HOF_TEAMS; t++) {
      const team = [];
      for (let i = 0; i < 6; i++) {
        const off = (t * 6 + i) * HOF_MON, packed = v.getUint16(off + 8, true), internal = packed & 0x1FF;
        if (!internal) { if (i) continue; return teams; }
        const egg = internal === meta.eggSpecies;
        team.push({ species: egg ? 0 : meta.species[internal] || 0, level: packed >> 9, otId: v.getUint32(off, true), egg });
      }
      teams.push(team);
    }
    return teams;
  }

  // Save states are often gzipped (Delta, VisualBoyAdvance-M). Gives back the file's bytes, unpacked if they were packed.
  async function unpack(buffer) {
    const b = new Uint8Array(buffer);
    if (b[0] !== 0x1F || b[1] !== 0x8B) return buffer;
    if (typeof DecompressionStream === "undefined") throw new Error("This browser is too old to open a save state. Update it, or use the game's save file instead.");
    try {
      return await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    } catch {
      throw new Error("This file couldn't be unpacked. It may be cut short: export it again.");
    }
  }

  // The save blocks out of a save file: the newest slot's sectors, put back together.
  function fromSave(whole, meta) {
    const start = saveStart(whole);
    if (start < 0) throw new Error("This doesn't look like a FireRed or LeafGreen save file or save state (no save data found in it).");
    const bytes = whole.slice(start, start + 2 * PER_SLOT * SECTOR);
    const sectors = newestSlot(new DataView(bytes.buffer));
    if (!sectors) throw new Error("This doesn't look like a FireRed or LeafGreen save file or save state (no valid save found in it).");
    return {
      sb2: block(bytes, sectors, 0, 0), sb1: block(bytes, sectors, 1, 4), pc: block(bytes, sectors, 5, 13),
      hof: () => hallOfFame(whole, start + HOF_SECTOR * SECTOR, meta),
    };
  }

  // The game a VisualBoyAdvance-M state (Delta uses it too) says it's from, as its cartridge code, like "BPRE":
  // the state starts with its format version, then the cartridge's 12-letter title and 4-letter code.
  function stateGame(view) {
    const version = view.getUint32(0, true);
    if (version < 1 || version > 99) return null;
    const ascii = Array.from({ length: 16 }, (_, i) => String.fromCharCode(view.getUint8(4 + i))).join("");
    return /^[A-Z0-9 .!\-\0]{12}[A-Z0-9]{4}$/.test(ascii) ? ascii.slice(12) : null;
  }

  // The same blocks out of a VisualBoyAdvance-M save state, or null if the file isn't one. The state holds IWRAM
  // (32 KB), the palettes (1 KB) and EWRAM (256 KB) in a row; how far in depends on the emulator's version, so
  // IWRAM is found by its three pointers, which must agree on how far the blocks have moved.
  function fromState(whole, meta) {
    const view = new DataView(whole.buffer, whole.byteOffset, whole.byteLength);
    const game = stateGame(view);
    let iwram = -1, moved = 0;
    const last = whole.length - IWRAM_SIZE - PALETTE_SIZE - EWRAM_SIZE;
    for (let i = 0; i <= last; i++) {
      const by = view.getUint32(i + POINTERS, true) - RAM.sb1;
      if (by < 0 || by > 124 || by % 4) continue;
      if (view.getUint32(i + POINTERS + 4, true) - RAM.sb2 !== by || view.getUint32(i + POINTERS + 8, true) - RAM.pc !== by) continue;
      iwram = i; moved = by;
      break;
    }
    if (iwram < 0) {
      if (!game) return null;
      if (!/^BP[RG]/.test(game)) throw new Error("This save state is from another game, not FireRed or LeafGreen.");
      if (game[3] !== "E") throw new Error("This save state is from a FireRed or LeafGreen that isn't in English, which the site can't read. Use the game's save file instead.");
      throw new Error("Your game isn't loaded in this save state. Make a new one while you're playing, past the title screen.");
    }
    const at = (address) => iwram + IWRAM_SIZE + PALETTE_SIZE + address - EWRAM;
    const copy = (address, size) => new DataView(whole.slice(at(address), at(address) + size).buffer);
    // The "Previously on your quest" recap swaps in an older bag, boxes and flags until it ends.
    if (whole[at(RAM.questLog)] === 2) throw new Error('This save state was made during the "Previously on your quest" recap, when the game hides your real progress. Make a new one once you can walk around.');
    const sb2 = copy(RAM.sb2 + moved, DATA), sb1 = copy(RAM.sb1 + moved, 4 * DATA), pc = copy(RAM.pc + moved, STORAGE_SIZE);
    // The party you're playing with is kept apart; the save block's copy is only brought up to date by saving.
    const count = whole[at(RAM.partyCount)];
    sb1.setUint8(0x34, count);
    new Uint8Array(sb1.buffer).set(whole.subarray(at(RAM.party), at(RAM.party) + 600), 0x38);
    const party = Array.from({ length: Math.min(6, count) }, (_, i) => readMon(sb1, 0x38 + i * 100, meta, true));
    if (count > 6 || (count && !party.some(Boolean)) || sb2.getUint8(0x10) > 59 || sb2.getUint8(0x11) > 59 || !text(new Uint8Array(sb2.buffer, 0, 8))) {
      throw new Error("No game in progress was found in this save state. Make a new one while you're playing, past the title screen.");
    }
    return {
      sb2, sb1, pc, state: true,
      // The Hall of Fame isn't kept in memory, but the state has the cartridge's save chip too: look for its two sectors there.
      hof: () => {
        for (let i = at(EWRAM + EWRAM_SIZE); i + 2 * SECTOR <= whole.length; i++) {
          if (view.getUint32(i + 0xFF8, true) !== SIGNATURE || view.getUint32(i + SECTOR + 0xFF8, true) !== SIGNATURE) continue;
          const teams = hallOfFame(whole, i, meta);
          if (teams) return teams;
        }
        return null;
      },
    };
  }

  // Reads a save file or an unpacked save state (see unpack).
  function parse(buffer, meta) {
    const whole = new Uint8Array(buffer);
    const { sb2, sb1, pc, hof, state = false } = fromState(whole, meta) || fromSave(whole, meta);
    const key = sb2.getUint32(0xF20, true);
    const otId = sb2.getUint32(0x0A, true);
    const flagBytes = new Uint8Array(sb1.buffer, 0xEE0, 0x120);
    const flag = (n) => !!(flagBytes[n >> 3] & (1 << (n & 7)));

    const party = [];
    const count = Math.min(6, sb1.getUint8(0x34));
    for (let i = 0; i < count; i++) { const mon = readMon(sb1, 0x38 + i * 100, meta, true); if (mon) party.push(mon); }
    const boxes = [];
    for (let b = 0; b < 14; b++) {
      const mons = [];
      for (let i = 0; i < 30; i++) mons.push(readMon(pc, 4 + (b * 30 + i) * 80, meta, false)); // after currentBox, padded to 4
      boxes.push({ name: text(new Uint8Array(pc.buffer, 0x8344 + b * 9, 9)) || `Box ${b + 1}`, mons });
    }

    const n = meta.species.reduce((a, b) => Math.max(a, b), 0);
    return {
      // 2: Pokémon have ivs, evs, abilitySlot (and stats/hp in the party); 3: friendship;
      // 4: trainerId, starter, stats, tower, fame, hof, and Pokémon's otId and metLocation (for achievements)
      version: 4,
      state, // read from an emulator's save state rather than a save file
      name: text(new Uint8Array(sb2.buffer, 0, 8)),
      gender: sb2.getUint8(8) ? "female" : "male",
      tid: otId & 0xFFFF, trainerId: otId,
      playTime: { h: sb2.getUint16(0x0E, true), m: sb2.getUint8(0x10), s: sb2.getUint8(0x11) },
      money: (sb1.getUint32(0x290, true) ^ key) >>> 0,
      coins: (sb1.getUint16(0x294, true) ^ key) & 0xFFFF,
      rival: text(new Uint8Array(sb1.buffer, 0x3A4C, 8)),
      badges: meta.flags.badges.map(flag),
      hasPokedex: flag(meta.flags.pokedex),
      nationalDex: flag(meta.flags.nationalDex),
      owned: bits(sb2, 0x28, n),
      seen: bits(sb2, 0x5C, n),
      party, boxes,
      // VAR_STARTER_MON: 0 Bulbasaur, 1 Squirtle, 2 Charmander.
      starter: sb1.getUint16(0x1062, true),
      stats: Object.fromEntries(STATS.map((i) => [i, (sb1.getUint32(0x1200 + 4 * i, true) ^ key) >>> 0])),
      // Trainer Tower best times in frames, one per challenge (215999 or more: none yet).
      tower: [0, 1, 2, 3].map((i) => (sb1.getUint32(0x3D38 + 12 * i + 4, true) ^ key) >>> 0),
      // Fame Checker: six bits per person, one for each thing heard about them.
      fame: Array.from({ length: 16 }, (_, p) => (sb1.getUint16(0x3A54 + 4 * p, true) >> 2) & 0x3F),
      // [] before the first win, null if it can't be read.
      hof: flag(FLAG_GAME_CLEAR) ? hof() : [],
      bag: {
        items: items(sb1, 0x310, 42, key & 0xFFFF, meta),
        keyItems: items(sb1, 0x3B8, 30, key & 0xFFFF, meta),
        balls: items(sb1, 0x430, 13, key & 0xFFFF, meta),
        tms: items(sb1, 0x464, 58, key & 0xFFFF, meta),
        berries: items(sb1, 0x54C, 43, key & 0xFFFF, meta),
      },
      pcItems: items(sb1, 0x298, 30, 0, meta),
      // Where the player stood when saving, or when the state was made (SaveBlock1 location: s8 mapGroup, s8 mapNum), as a map folder
      // name like "MtMoon_B1F", matching areas.json floors' "map".
      map: meta.maps?.[sb1.getInt8(4)]?.[sb1.getInt8(5)] ?? null,
      // The event flags, as hex, so pages can check what's been picked up and who's been beaten.
      flags: Array.from(flagBytes, (b) => b.toString(16).padStart(2, "0")).join(""),
    };
  }

  // ----- Editing (the Save editor tab) -----

  // The plain save file to keep for editing: the file as it is, or the 128 KB save out of an archive (.dmsync).
  // Null for a save state, whose memory copy can't be edited here.
  function plainSave(buffer, meta) {
    const whole = new Uint8Array(buffer);
    if (fromState(whole, meta)) return null;
    const start = saveStart(whole);
    if (start === 0) return whole;
    const out = new Uint8Array(0x20000).fill(0xFF); // what erased flash holds
    out.set(whole.subarray(start, start + out.length));
    return out;
  }

  // Quantities are XORed with the save's key in the bag, and kept as they are in the PC (GetPcItemQuantity).
  const quantityKey = (view, sectors, name) => (name === "pc" ? 0 : view.getUint16(sectors[0] + 0xF20, true));

  // The bag and PC items from a plain save: {items: [{id, qty}], …} in bag order, without the empty slots.
  function readBag(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), sectors = newestSlot(view);
    return Object.fromEntries(Object.entries(POCKETS).map(([name, [at, count]]) => [name,
      Array.from({ length: count }, (_, i) => ({ id: view.getUint16(sectors[1] + at + 4 * i, true),
        qty: view.getUint16(sectors[1] + at + 4 * i + 2, true) ^ quantityKey(view, sectors, name) })).filter((s) => s.id && s.qty)]));
  }

  // A copy of a plain save with those pockets replaced. Pockets not in `bag` stay as they are, and so does the older
  // save slot. Every pocket is in the first sector of SaveBlock1.
  function writeBag(bytes, bag) {
    const out = bytes.slice(), view = new DataView(out.buffer), sectors = newestSlot(view);
    const seal = (id) => view.setUint16(sectors[id] + 0xFF6, sectorChecksum(view, sectors[id], DATA), true);
    for (const [name, slots] of Object.entries(bag)) {
      const [at, count] = POCKETS[name], key = quantityKey(view, sectors, name);
      if (slots.length > count || slots.some((s) => !(s.id > 0 && Number.isInteger(s.qty) && s.qty > 0 && s.qty <= 0xFFFF))) {
        throw new Error("That bag doesn't fit in the save, so nothing was changed.");
      }
      for (let i = 0; i < count; i++) {
        view.setUint16(sectors[1] + at + 4 * i, slots[i]?.id || 0, true);
        view.setUint16(sectors[1] + at + 4 * i + 2, (slots[i]?.qty || 0) ^ key, true); // an empty slot's 0 is encrypted too
      }
    }
    seal(1);
    // Getting the Berry Pouch also sets a flag (AddBagItem), which is in the next sector.
    if (bag.keyItems?.some((s) => s.id === ITEM_BERRY_POUCH)) {
      const at = sectors[2] + FLAGS_AT + (FLAG_BERRY_POUCH >> 3) - DATA;
      out[at] |= 1 << (FLAG_BERRY_POUCH & 7);
      seal(2);
    }
    return out;
  }

  return { parse, unpack, plainSave, readBag, writeBag };
})();
