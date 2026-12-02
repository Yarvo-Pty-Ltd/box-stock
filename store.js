// Stock rules, kept apart from the page so they can be tested in Node.
// The whole stock list is one JSON document: { boxes, items, kits, cats, recent }.
// A kit is an install's standard parts list: { id, name, lines: [{ item, qty }] }.
// An item's `cat` is a category key. The built-in keys have an icon in
// assets/cats/; any other key is recorded in `cats` with needsIcon until its
// icon is drawn and pushed there.
// Every change is an op applied to it; `recent` holds the request ids
// already applied, so an op resent after lost signal counts once.
(function (root) {
  const RECENT = 300;

  const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

  function text(v, what, max) {
    const s = String(v == null ? '' : v).trim();
    if (!s) throw new Error(what + ' is empty');
    if (s.length > max) throw new Error(what + ' is longer than ' + max + ' characters');
    return s;
  }

  function whole(v, what) {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 100000) throw new Error(what + ' ' + v + ' is not a whole number from 0 to 100000');
    return n;
  }

  function findItem(state, id) {
    const it = state.items.find(i => i.id === id);
    if (!it) throw new Error('no item with id "' + id + '": it may have been deleted');
    return it;
  }

  function findBox(state, id) {
    const b = state.boxes.find(x => x.id === id);
    if (!b) throw new Error('no box with id "' + id + '": it may have been deleted');
    return b;
  }

  function empty() {
    return { boxes: [], items: [], kits: [], cats: [], recent: [], readout: null };
  }

  const CATS = { plumbing: 'Plumbing', electrical: 'Electrical', fixings: 'Fixings', sealants: 'Sealants',
    concrete: 'Concrete', tools: 'Tools', ppe: 'PPE', fencing: 'Fencing', general: 'General' };

  // Returns the key for a typed category name, or null for none. A name with
  // no built-in icon is recorded once in s.cats with needsIcon.
  function useCat(s, name, at, notes) {
    const n = String(name == null ? '' : name).trim();
    if (!n) return null;
    const key = slug(n);
    if (!key) throw new Error('category "' + n + '" has no letters or digits');
    if (CATS[key] || s.cats.some(c => c.id === key)) return key;
    s.cats.push({ id: key, name: text(n, 'category', 40), needsIcon: true, added: at });
    if (notes) notes.push('new category ' + n + ', icon to make');
    return key;
  }

  function findKit(state, id) {
    const k = state.kits.find(x => x.id === id);
    if (!k) throw new Error('no kit with id "' + id + '": it may have been deleted');
    return k;
  }

  function mm(v, what, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(what + ' ' + v + ' mm is not a number from ' + lo + ' to ' + hi);
    return Math.round(n * 10000) / 10000;
  }
  // Metres of material, whole, between a core of `core` mm and an outside of `outer` mm.
  const rollMetres = (core, thick, outer) => Math.max(0, Math.round(Math.PI * (outer * outer - core * core) / (4 * thick) / 1000));
  // The thickness a full roll implies: its labelled length in metres and its diameter when full.
  const rollThickness = (core, outer, metres) => Math.PI * (outer * outer - core * core) / (4 * metres * 1000);

  function bottle(it, id) {
    const b = (it.open || []).find(x => x.id === id);
    if (!b) throw new Error('no open bottle "' + id + '" of ' + it.name + ': it may have been binned');
    return b;
  }
  const levels = it => (it.open || []).map(b => b.level + '/10').join(', ') || 'none';
  // Sealed bottles plus the open ones' levels, in bottles: 1 sealed, 5/10 and 2/10 open is 1.7.
  const liquidTotal = it => num(it.qty) + (it.open || []).reduce((t, b) => t + num(b.level), 0) / 10;

  const newIdOk = (id, prefix) => new RegExp('^' + prefix + '[0-9a-z]{6,16}$').test(String(id));

  function normalise(state) {
    const s = state && typeof state === 'object' ? state : {};
    return {
      boxes: Array.isArray(s.boxes) ? s.boxes : [],
      items: Array.isArray(s.items) ? s.items : [],
      kits: Array.isArray(s.kits) ? s.kits : [],
      cats: Array.isArray(s.cats) ? s.cats : [],
      recent: Array.isArray(s.recent) ? s.recent : [],
      readout: s.readout && typeof s.readout === 'object' ? s.readout : null,
    };
  }

  // The shared read-out: a Yes or No per item, a note per item and one overall
  // note, for the week starting on the Monday in op.week. The first mark of a
  // new week wipes the old one.
  function readout(s, week) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(week))) throw new Error('read-out week "' + week + '" is not a date like 2026-11-30');
    if (s.readout && s.readout.week > week) throw new Error('the read-out has moved on to the week of ' + s.readout.week + ': reload the page');
    if (!s.readout || s.readout.week !== week) s.readout = { week, marks: {}, notes: {}, note: '' };
    return s.readout;
  }

  // Applies one op to `state` in place and returns a line for the commit
  // message. Throws with a message a person can act on.
  const OPS = {
    bump(s, op) {
      const d = Math.trunc(Number(op.delta));
      if (!d || Math.abs(d) > 1000) throw new Error('delta ' + op.delta + ' is not a whole number from -1000 to 1000');
      const it = findItem(s, op.id);
      const before = num(it.qty);
      it.qty = Math.max(0, before + d);
      it.updated = op.at;
      const change = it.qty - before;
      return it.name + ' ' + (change >= 0 ? '+' : '') + change + ' = ' + it.qty;
    },

    addBox(s, op) {
      const name = text(op.name, 'box name', 60);
      const ids = new Set(s.boxes.map(b => b.id));
      const base = slug(name) || 'box';
      let id = base;
      for (let n = 2; ids.has(id); n++) id = base + '-' + n;
      const order = s.boxes.reduce((m, b) => Math.max(m, num(b.order)), 0) + 1;
      // A trailer holds tools that go to site. Its items' `min` is how many should
      // be on it, and one fewer is missing (a box flags low AT its min).
      const trailer = op.trailer === true;
      s.boxes.push(trailer ? { id, name, order, trailer } : { id, name, order });
      op.result = id;
      return (trailer ? 'add trailer ' : 'add box ') + name;
    },

    addItem(s, op) {
      findBox(s, op.box);
      const name = text(op.name, 'item name', 80);
      const qty = op.qty === '' || op.qty == null ? 0 : whole(op.qty, 'count');
      const min = op.min === '' || op.min == null ? null : whole(op.min, 'low level');
      const id = op.newId;
      if (!/^i[0-9a-z]{6,16}$/.test(String(id)) || s.items.some(i => i.id === id)) throw new Error('item id "' + id + '" is not usable');
      const notes = [];
      const cat = useCat(s, op.cat, op.at, notes);
      s.items.push({ id, box: op.box, name, unit: String(op.unit || '').trim().slice(0, 20), qty, min, cat, updated: op.at });
      return 'add ' + name + ' = ' + qty + (notes.length ? ' (' + notes.join(', ') + ')' : '');
    },

    editItem(s, op) {
      const it = findItem(s, op.id);
      const notes = [];
      if ('name' in op) it.name = text(op.name, 'item name', 80);
      // detail: a model number or other small print kept out of the name; empty removes it.
      if ('detail' in op) {
        const d = String(op.detail == null ? '' : op.detail).trim().slice(0, 80);
        if (d) it.detail = d; else delete it.detail;
        notes.push(d ? 'detail ' + d : 'no detail');
      }
      if ('min' in op) it.min = op.min === '' || op.min == null ? null : whole(op.min, 'low level');
      if ('cat' in op) it.cat = useCat(s, op.cat, op.at, notes);
      // noRefill: once used up, the item is not restocked, so it never counts as low.
      if ('noRefill' in op) { it.noRefill = op.noRefill === true; notes.push(it.noRefill ? 'do not refill' : 'refill again'); }
      // liquid: qty counts sealed bottles and `open` holds each open bottle's level.
      if ('liquid' in op) {
        it.liquid = op.liquid === true;
        if (it.liquid && !Array.isArray(it.open)) it.open = [];
        notes.push(it.liquid ? 'liquid, sealed bottles plus open levels' : 'counted whole');
      }
      // roll: { core, thick } in mm, or null to count it as whole items again.
      if ('roll' in op) {
        if (op.roll === null) { delete it.roll; notes.push('counted whole'); }
        else {
          const core = mm(op.roll && op.roll.core, 'core diameter', 5, 2000);
          const thick = mm(op.roll && op.roll.thick, 'thickness', 0.001, 20);
          it.roll = { ...(it.roll || {}), core, thick };
          notes.push('roll, core ' + core + ' mm, ' + thick + ' mm thick');
        }
      }
      return 'edit ' + it.name + (notes.length ? ' (' + notes.join(', ') + ')' : '');
    },

    // Works out the metres left on a roll from the diameter measured across it:
    // the material is a ring, pi (D^2 - d^2) / 4 in area, divided by its thickness.
    measureRoll(s, op) {
      const it = findItem(s, op.id);
      if (!it.roll) throw new Error(it.name + ' has no roll sizes: set them under Edit items');
      const outer = mm(op.outer, 'diameter across the roll', 1, 5000);
      if (outer <= it.roll.core) throw new Error('diameter ' + outer + ' mm is not more than the ' + it.roll.core + ' mm core: that roll is empty');
      it.qty = rollMetres(it.roll.core, it.roll.thick, outer);
      it.roll.outer = outer;
      it.roll.measured = op.at;
      it.updated = op.at;
      return it.name + ': measured ' + outer + ' mm across, about ' + it.qty + ' m left';
    },

    // Takes one sealed bottle and adds it to the open ones, full.
    openBottle(s, op) {
      const it = findItem(s, op.id);
      if (!it.liquid) throw new Error(it.name + ' is not set up as a liquid: tick Liquid under Edit items');
      if (num(it.qty) < 1) throw new Error('no sealed ' + it.name + ' left to open');
      if (!newIdOk(op.newId, 'b') || (it.open || []).some(b => b.id === op.newId)) throw new Error('bottle id "' + op.newId + '" is not usable');
      it.qty = num(it.qty) - 1;
      it.open = [...(it.open || []), { id: op.newId, level: 10 }];
      it.updated = op.at;
      return it.name + ': opened a bottle, ' + it.qty + ' sealed, open ' + levels(it);
    },

    // level is in tenths of a bottle, 0 to 10, judged by eye.
    setLevel(s, op) {
      const it = findItem(s, op.id);
      const b = bottle(it, op.bottle);
      const n = Number(op.level);
      if (!Number.isInteger(n) || n < 0 || n > 10) throw new Error('level ' + op.level + ' is not a whole number of tenths from 0 to 10');
      b.level = n;
      it.updated = op.at;
      return it.name + ': open ' + levels(it);
    },

    binBottle(s, op) {
      const it = findItem(s, op.id);
      bottle(it, op.bottle);
      it.open = it.open.filter(b => b.id !== op.bottle);
      it.updated = op.at;
      return it.name + ': binned a bottle, open ' + levels(it);
    },

    // Sent by the page once a recorded category's icon file loads.
    catIcon(s, op) {
      const c = s.cats.find(x => x.id === op.id);
      if (!c) throw new Error('no recorded category "' + op.id + '"');
      c.needsIcon = false;
      return 'icon made for ' + c.name;
    },

    deleteItem(s, op) {
      const it = findItem(s, op.id);
      s.items = s.items.filter(i => i.id !== op.id);
      for (const k of s.kits) k.lines = k.lines.filter(l => l.item !== op.id);
      if (s.readout) { delete s.readout.marks[op.id]; delete s.readout.notes[op.id]; }
      return 'delete ' + it.name;
    },

    // photo is the sha GitHub gave the image file, or null to clear it.
    setPhoto(s, op) {
      const it = findItem(s, op.id);
      if (op.photo !== null && !/^[0-9a-f]{40}$/.test(String(op.photo))) throw new Error('photo version "' + op.photo + '" is not a file sha');
      it.photo = op.photo;
      return (op.photo ? 'photo of ' : 'remove photo of ') + it.name;
    },

    // Sets each listed item to the counted number and stamps the box as checked.
    stocktake(s, op) {
      const b = findBox(s, op.box);
      const counts = op.counts && typeof op.counts === 'object' ? op.counts : {};
      const plan = Object.keys(counts).map(id => {
        const it = findItem(s, id);
        if (it.box !== op.box) throw new Error(it.name + ' is not in box "' + b.name + '"');
        return [it, whole(counts[id], it.name + ' count')];
      });
      const changes = [];
      for (const [it, n] of plan) {
        if (num(it.qty) !== n) changes.push(it.name + ' ' + num(it.qty) + ' to ' + n);
        it.qty = n;
        it.updated = op.at;
      }
      b.checked = op.at;
      if (b.trailer) {
        const missing = s.items.filter(i => i.box === b.id && i.min != null && num(i.qty) < num(i.min))
          .map(i => (num(i.min) - num(i.qty)) + ' ' + i.name)
          .concat(s.boxes.filter(x => x.off && !x.trailer).map(x => 'box ' + x.name));
        return 'trailer check ' + b.name + ': ' + (missing.length ? 'missing ' + missing.join(', ') : 'all tools on');
      }
      return 'stocktake ' + b.name + (changes.length ? ': ' + changes.join(', ') : ': all counts right');
    },

    addKit(s, op) {
      const name = text(op.name, 'kit name', 60);
      if (!newIdOk(op.newId, 'k') || s.kits.some(k => k.id === op.newId)) throw new Error('kit id "' + op.newId + '" is not usable');
      s.kits.push({ id: op.newId, name, lines: [] });
      return 'add kit ' + name;
    },

    // qty 0 takes the item out of the kit.
    setKitLine(s, op) {
      const k = findKit(s, op.kit);
      const it = findItem(s, op.item);
      const qty = whole(op.qty, 'kit quantity');
      const line = k.lines.find(l => l.item === op.item);
      if (!qty) k.lines = k.lines.filter(l => l.item !== op.item);
      else if (line) line.qty = qty;
      else k.lines.push({ item: op.item, qty });
      return 'kit ' + k.name + ': ' + it.name + ' x' + qty;
    },

    deleteKit(s, op) {
      const k = findKit(s, op.id);
      s.kits = s.kits.filter(x => x.id !== op.id);
      return 'delete kit ' + k.name;
    },

    // Takes every line of the kit out of stock. A line short of stock takes
    // what is there. op.result records what was taken and what was short,
    // which is exactly what putBack needs to undo it.
    takeKit(s, op) {
      const k = findKit(s, op.kit);
      if (!k.lines.length) throw new Error('kit "' + k.name + '" has no parts listed');
      const taken = {}, short = {}, parts = [];
      for (const l of k.lines) {
        const it = s.items.find(i => i.id === l.item);
        if (!it) continue;
        const have = num(it.qty);
        const take = Math.min(have, l.qty);
        it.qty = have - take;
        it.updated = op.at;
        if (take) taken[it.id] = take;
        if (take < l.qty) short[it.id] = l.qty - take;
        parts.push(it.name + ' -' + take + ' = ' + it.qty + (take < l.qty ? ' (short ' + (l.qty - take) + ')' : ''));
      }
      op.result = { taken, short };
      return 'take kit ' + k.name + ': ' + parts.join(', ');
    },

    // Undoes a takeKit by adding back exactly what it took.
    putBack(s, op) {
      const k = findKit(s, op.kit);
      const taken = op.taken && typeof op.taken === 'object' ? op.taken : {};
      const plan = Object.keys(taken).map(id => [s.items.find(i => i.id === id), whole(taken[id], 'put back count')]).filter(([it]) => it);
      const parts = [];
      for (const [it, n] of plan) {
        it.qty = num(it.qty) + n;
        it.updated = op.at;
        parts.push(it.name + ' +' + n + ' = ' + it.qty);
      }
      return 'put back kit ' + k.name + ': ' + (parts.join(', ') || 'nothing');
    },

    // A box rides on the trailer unless marked off. It is not one of the
    // trailer's tools, but the trailer check names every box that is off.
    setBoxOff(s, op) {
      const b = findBox(s, op.box);
      if (b.trailer) throw new Error('"' + b.name + '" is a trailer, so it cannot be taken off the trailer');
      if (op.off === true) b.off = true; else delete b.off;
      return b.name + (op.off === true ? ' off the trailer' : ' on the trailer');
    },

    // mark 'y' or 'n'; anything else clears the item's mark.
    readMark(s, op) {
      const r = readout(s, op.week);
      const it = findItem(s, op.item);
      if (op.mark === 'y' || op.mark === 'n') r.marks[it.id] = op.mark; else delete r.marks[it.id];
      return 'read out ' + it.name + ': ' + (op.mark === 'y' ? 'yes' : op.mark === 'n' ? 'no' : 'cleared');
    },

    // With op.item, the note on that line; without, the overall note. Empty removes it.
    readNote(s, op) {
      const r = readout(s, op.week);
      const t = String(op.text == null ? '' : op.text).trim();
      if (op.item) {
        const it = findItem(s, op.item);
        if (t) r.notes[it.id] = t.slice(0, 200); else delete r.notes[it.id];
        return 'read out note on ' + it.name + (t ? ': ' + t.slice(0, 200) : ' removed');
      }
      r.note = t.slice(0, 2000);
      return t ? 'read out notes' : 'read out notes removed';
    },

    readClear(s, op) {
      const r = readout(s, op.week);
      s.readout = { week: r.week, marks: {}, notes: {}, note: '' };
      return 'read out started again';
    },

    deleteBox(s, op) {
      const b = findBox(s, op.id);
      const n = s.items.filter(i => i.box === op.id).length;
      if (n) throw new Error('box "' + b.name + '" still lists ' + n + ' items: delete them first');
      s.boxes = s.boxes.filter(x => x.id !== op.id);
      return 'delete box ' + b.name;
    },
  };

  // Applies ops in order to a copy of `state`. An op whose rid is already in
  // `recent` is skipped; an op that throws is reported and skipped.
  function apply(state, ops) {
    const s = normalise(JSON.parse(JSON.stringify(state)));
    const lines = [], errors = [];
    for (const op of ops) {
      if (op.rid && s.recent.includes(op.rid)) continue;
      const fn = OPS[op.op];
      try {
        if (!fn) throw new Error('unknown op "' + op.op + '"');
        lines.push(fn(s, op));
        if (op.rid) s.recent.unshift(op.rid);
      } catch (e) {
        errors.push({ op, message: e.message });
      }
    }
    s.recent = s.recent.slice(0, RECENT);
    return { state: s, lines, errors };
  }

  // Reads the stock file, applies the ops and writes it back. The write names
  // the version it read; if another phone saved in between, the write is
  // refused and the ops are applied again on the newer copy, so both phones'
  // changes count. `io.read()` resolves {state, sha}; `io.write(state, sha,
  // message)` resolves the new sha or rejects with {conflict: true}.
  async function commit(io, ops, tries = 5) {
    for (let t = 1; ; t++) {
      const { state, sha } = await io.read();
      const res = apply(state, ops);
      if (!res.lines.length) return { state: res.state, errors: res.errors };
      const message = res.lines.length === 1 ? res.lines[0] : res.lines.length + ' changes\n\n' + res.lines.join('\n');
      try {
        await io.write(res.state, sha, message);
        return { state: res.state, errors: res.errors };
      } catch (e) {
        if (!e || !e.conflict || t >= tries) throw e;
        // GitHub can serve the old version briefly after a save; give it a moment.
        await new Promise(r => setTimeout(r, io.retryDelay === undefined ? 400 * t : io.retryDelay));
      }
    }
  }

  const api = { apply, commit, empty, normalise, slug, num, CATS, liquidTotal, rollMetres, rollThickness };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BoxStore = api;
})(this);
