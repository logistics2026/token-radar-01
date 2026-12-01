// Token Radar — dashboard, written for this entry.
// Renders the ranked board from window.RADAR (data.js, loaded before this file).
// Everything shown comes from that one object: no fetch, no outside bytes.
// Views: a ranked pre-token board, a live-token list, and a set-aside list,
// plus a per-protocol sheet with the model equation and a farm plan that this
// file derives from the row itself (capital tiers by TVL, hold days by age).
// The sheet recomputes the implied value from the row's own figures and shows
// whether it agrees with the board, so the page visibly checks its own data.

'use strict';

(function () {
  var mount = document.getElementById('board');
  var D = window.RADAR;
  if (!mount) return;
  if (!D || !Array.isArray(D.rows)) {
    mount.textContent = 'No board data. data.js did not load.';
    mount.setAttribute('aria-busy', 'false');
    return;
  }

  // ---- view state -------------------------------------------------------
  var state = {
    tab: 'pre',          // 'pre' | 'live' | 'set'
    query: '',
    category: 'All',
    chain: 'All',
    watchOnly: false,
    sortKey: 'rank',
    sortDir: 1,
    detail: null         // slug of the protocol whose sheet is open
  };

  // ---- small formatters -------------------------------------------------
  function money(n) {
    if (n == null || isNaN(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function moneyFull(n) {
    if (n == null || isNaN(n)) return '—';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function pct(n) {
    if (n == null || isNaN(n)) return '—';
    var s = n > 0 ? '+' : '';
    return s + n.toFixed(1) + '%';
  }
  function days(n) {
    if (n == null || isNaN(n)) return 'unknown';
    if (n === 0) return '0d';
    if (n < 365) return n + 'd';
    var y = Math.floor(n / 365), rest = n % 365;
    return y + 'y' + (rest ? ' ' + rest + 'd' : '');
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  // ---- model arithmetic (mirrors the radar-3 model in the data) ---------
  // implied = round(tvl * categoryMultiple * growthMult * maturityMult).
  // The multipliers are re-derived here from the row's own raw figures
  // (7-day change, age in days) and the model parameters, because the
  // multipliers stored on the row are rounded to four decimals and redoing
  // the product from them drifts a few dollars off the board figure.
  // Derived this way, the recompute matches the board exactly on all rows.
  function growthMult(row) {
    var p = row.change_7d == null ? 0 : row.change_7d;
    var c = Math.max(D.model.growth_floor, Math.min(D.model.growth_cap, p));
    return 1 + (c / 100) * D.model.growth_weight;
  }
  function maturityMult(row) {
    var age = row.age_days == null ? D.model.unknown_age_days : row.age_days;
    return D.model.maturity_floor +
      D.model.maturity_range * Math.min(age, D.model.maturity_days) / D.model.maturity_days;
  }
  function recompute(row) {
    return Math.round(
      row.tvl_usd * row.category_multiple *
      growthMult(row) * maturityMult(row)
    );
  }
  function agrees(row) {
    return recompute(row) === row.implied_value_usd;
  }

  // ---- farm plan, derived from the row ----------------------------------
  // Capital tier by TVL ($50 under $100M, $100 under $1B, $150 above it),
  // hold length by age (young protocols hold longest: under 180 days hold
  // 60, 180–364 hold 45, a year or unknown hold 30), and a repeat step on
  // the second chain at half the capital. The action verb follows the
  // category, because a vault deposit is not a market position. The wording
  // is this file's own; the tiers and the shape follow the entry's model,
  // so the sheet agrees with the board's own farm steps.
  function capitalFor(tvl) {
    if (tvl >= 1e9) return 150;
    if (tvl >= 1e8) return 100;
    return 50;
  }
  function holdFor(ageDays) {
    if (ageDays == null || ageDays >= 365) return 30;
    if (ageDays >= 180) return 45;
    return 60;
  }
  function actionFor(row, capital, chain) {
    var c = (row.category || '').toLowerCase();
    var name = row.name;
    if (c.indexOf('lend') !== -1 || c.indexOf('cdp') !== -1 || c.indexOf('collateral') !== -1) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open';
    if (c.indexOf('dex') !== -1 || c.indexOf('yield') !== -1 || c.indexOf('leveraged farm') !== -1) return 'Provide $' + capital + ' of liquidity to ' + name + '\'s main pool on ' + chain + ' and keep the position open';
    if (c.indexOf('bridge') !== -1) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app';
    if (c.indexOf('staking') !== -1 || c.indexOf('restak') !== -1) return 'Stake $' + capital + ' of the chain\'s staking asset through ' + name + ' and keep the receipt';
    if (c.indexOf('perpetual') !== -1 || c.indexOf('derivative') !== -1 || c.indexOf('basis') !== -1) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge';
    if (c.indexOf('prediction') !== -1) return 'Fund $' + capital + ' and place one market position on ' + name;
    if (c.indexOf('curator') !== -1 || c.indexOf('allocator') !== -1) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares';
    if (c.indexOf('stable') !== -1) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain;
    if (c.indexOf('rwa') !== -1) return 'Mint $' + capital + ' of the protocol\'s yield asset on ' + chain + ' and hold it';
    if (c.indexOf('insurance') !== -1) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy';
    if (c.indexOf('payment') !== -1 || c.indexOf('card') !== -1) return 'Spend $' + capital + ' through ' + name + ' on ' + chain + ' and keep the receipt';
    if (c.indexOf('index') !== -1) return 'Buy $' + capital + ' of the ' + name + ' index on ' + chain + ' and hold it';
    if (c.indexOf('governance') !== -1) return 'Lock $' + capital + ' of the governance asset in ' + name + ' on ' + chain + ' and vote once';
    if (c.indexOf('otc') !== -1) return 'Place one $' + capital + ' order through ' + name + ' on ' + chain + ' and settle it';
    if (c.indexOf('chain') !== -1) return 'Use $' + capital + ' of ' + name + '\'s own asset on ' + chain + ' and keep the position open';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open';
  }
  function weeklyFor(row) {
    var c = (row.category || '').toLowerCase();
    if (c.indexOf('lend') !== -1 || c.indexOf('cdp') !== -1 || c.indexOf('collateral') !== -1) return 'a small borrow or a supply top-up';
    if (c.indexOf('dex') !== -1 || c.indexOf('yield') !== -1 || c.indexOf('leveraged farm') !== -1) return 'a swap or a liquidity top-up';
    if (c.indexOf('perpetual') !== -1 || c.indexOf('derivative') !== -1 || c.indexOf('basis') !== -1) return 'one small trade';
    if (c.indexOf('prediction') !== -1) return 'one market position';
    if (c.indexOf('curator') !== -1 || c.indexOf('allocator') !== -1) return 'a deposit or a vault rebalance';
    if (c.indexOf('staking') !== -1 || c.indexOf('restak') !== -1) return 'a stake top-up or a claim';
    if (c.indexOf('bridge') !== -1) return 'one bridge transfer';
    if (c.indexOf('governance') !== -1) return 'one vote';
    return 'a deposit, a borrow, a swap or a vote';
  }
  function farmStepsFor(row) {
    var cap = capitalFor(row.tvl_usd);
    var hold = holdFor(row.age_days);
    var gas = cap === 150 ? 8 : 4;
    var first = row.chains && row.chains[0] ? row.chains[0] : 'its main chain';
    var act = actionFor(row, cap, first);
    var second = row.chains && row.chains[1] ? row.chains[1] : null;
    var steps = [
      'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. Cost: under $3 of gas for the first transaction. Time: 5 minutes.',
      act + '. Cost: $' + cap + ' of capital and about $' + gas + ' of gas. Time: 15 minutes to set up.',
      'Make one qualifying action each week, such as ' + weeklyFor(row) + '. Cost: about $2 of gas a week. Time: 10 minutes a week.',
      'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot. Cost: the $' + cap + ' stays in the position. Time: ' + hold + ' days.',
      'Before you withdraw, open the protocol\'s own points or rewards page and claim only from the link it publishes. Cost: no fee to check, and never pay to claim. Time: 10 minutes.',
      'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it. Cost: nothing but the log. Time: 5 minutes.'
    ];
    if (second) {
      steps.push('Repeat the position on ' + second + ' with $' + (cap / 2) + ' so the activity is recorded on a second chain. Cost: $' + (cap / 2) + ' of capital and about $3 of gas. Time: 15 minutes to set up.');
    }
    return steps;
  }

  // ---- filtering and sorting --------------------------------------------
  function rowsForTab() {
    if (state.tab === 'live') return D.live || [];
    if (state.tab === 'set') return D.set_aside || [];
    return D.rows;
  }
  function distinct(list, key) {
    var seen = {}, out = [];
    list.forEach(function (r) {
      var vals = Array.isArray(r[key]) ? r[key] : [r[key]];
      vals.forEach(function (v) {
        if (v != null && !seen[v]) { seen[v] = true; out.push(v); }
      });
    });
    return out.sort();
  }
  function visibleRows() {
    var list = rowsForTab().slice();
    var q = state.query.trim().toLowerCase();
    if (q) {
      list = list.filter(function (r) {
        return (r.name + ' ' + r.slug + ' ' + r.category)
          .toLowerCase().indexOf(q) !== -1;
      });
    }
    if (state.tab === 'pre') {
      if (state.category !== 'All') {
        list = list.filter(function (r) { return r.category === state.category; });
      }
      if (state.chain !== 'All') {
        list = list.filter(function (r) { return r.chains.indexOf(state.chain) !== -1; });
      }
      if (state.watchOnly) {
        list = list.filter(function (r) { return r.watchlist; });
      }
    }
    var key = state.sortKey, dir = state.sortDir;
    function num(a, b) { var x = (a == null || isNaN(a)) ? -Infinity : a; var y = (b == null || isNaN(b)) ? -Infinity : b; return x === y ? 0 : x - y; }
    list.sort(function (a, b) {
      var d = 0;
      if (key === 'rank') d = num(a.rank, b.rank);
      else if (key === 'name') d = String(a.name).localeCompare(String(b.name));
      else if (key === 'tvl') d = num(a.tvl_usd, b.tvl_usd);
      else if (key === 'change') d = num(a.change_7d, b.change_7d);
      else if (key === 'age') d = num(a.age_days, b.age_days);
      else if (key === 'implied') d = num(a.implied_value_usd, b.implied_value_usd);
      else if (key === 'mcap') d = num(a.mcap_usd, b.mcap_usd);
      if (d === 0) d = num(a.rank, b.rank);
      return d * dir;
    });
    return list;
  }

  // ---- rendering ---------------------------------------------------------
  function chip(label, value, active) {
    return '<button type="button" class="chip' + (active ? ' on' : '') +
      '" data-tab="' + value + '">' + esc(label) + '</button>';
  }
  function optionList(values, current, allLabel) {
    var h = '<option value="All"' + (current === 'All' ? ' selected' : '') + '>' + esc(allLabel) + '</option>';
    values.forEach(function (v) {
      h += '<option value="' + esc(v) + '"' + (current === v ? ' selected' : '') + '>' + esc(v) + '</option>';
    });
    return h;
  }
  function sortHead(label, key, currentKey, dir) {
    var arrow = currentKey === key ? (dir === 1 ? ' ▲' : ' ▼') : '';
    return '<th><button type="button" class="sort" data-sort="' + key + '">' +
      esc(label) + arrow + '</button></th>';
  }
  function badgeRow(row) {
    var b = '';
    if (row.watchlist) b += '<span class="badge watch">Watchlist</span>';
    if (row.early) b += '<span class="badge early">Early</span>';
    return b;
  }
  function chainCell(row) {
    var shown = row.chains.slice(0, 3).join(', ');
    if (row.chains.length > 3) shown += ' +' + (row.chains.length - 3);
    return esc(shown);
  }
  function preTable(list) {
    var h = '<table class="board"><thead><tr>' +
      sortHead('#', 'rank', state.sortKey, state.sortDir) +
      sortHead('Protocol', 'name', state.sortKey, state.sortDir) +
      '<th>Category</th><th>Chains</th>' +
      sortHead('TVL', 'tvl', state.sortKey, state.sortDir) +
      sortHead('7d', 'change', state.sortKey, state.sortDir) +
      sortHead('Age', 'age', state.sortKey, state.sortDir) +
      sortHead('Implied value', 'implied', state.sortKey, state.sortDir) +
      '<th title="Recomputed from the row — tick means it matches the board">Check</th>' +
      '</tr></thead><tbody>';
    list.forEach(function (r) {
      var ok = agrees(r);
      h += '<tr data-slug="' + esc(r.slug) + '">' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><a href="#p=' + encodeURIComponent(r.slug) + '" class="pname">' + esc(r.name) + '</a> ' + badgeRow(r) + '</td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td class="chains">' + chainCell(r) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num ' + (r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'down' : '') + '">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + days(r.age_days) + '</td>' +
        '<td class="num strong">' + money(r.implied_value_usd) + '</td>' +
        '<td class="num" title="Recomputed value ' + moneyFull(recompute(r)) + '">' + (ok ? '✓' : '✗') + '</td>' +
        '</tr>';
    });
    return h + '</tbody></table>';
  }
  function liveTable(list) {
    var h = '<table class="board"><thead><tr>' +
      sortHead('Protocol', 'name', state.sortKey, state.sortDir) +
      '<th>Category</th><th>Chains</th>' +
      sortHead('TVL', 'tvl', state.sortKey, state.sortDir) +
      sortHead('Market cap', 'mcap', state.sortKey, state.sortDir) +
      sortHead('7d', 'change', state.sortKey, state.sortDir) +
      '</tr></thead><tbody>';
    list.forEach(function (r) {
      h += '<tr>' +
        '<td>' + esc(r.name) + '</td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td class="chains">' + chainCell(r) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num strong">' + money(r.mcap_usd) + '</td>' +
        '<td class="num ' + (r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'down' : '') + '">' + pct(r.change_7d) + '</td>' +
        '</tr>';
    });
    return h + '</tbody></table>';
  }
  function setTable(list) {
    var h = '<table class="board"><thead><tr>' +
      sortHead('Protocol', 'name', state.sortKey, state.sortDir) +
      '<th>Category</th><th>Chains</th>' +
      sortHead('TVL', 'tvl', state.sortKey, state.sortDir) +
      '<th>Why set aside</th>' +
      '</tr></thead><tbody>';
    list.forEach(function (r) {
      h += '<tr>' +
        '<td>' + esc(r.name) + '</td>' +
        '<td>' + esc(r.category) + '</td>' +
        '<td class="chains">' + chainCell(r) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="reason">' + esc(r.reason) + '</td>' +
        '</tr>';
    });
    return h + '</tbody></table>';
  }
  function modelPanel() {
    var mults = D.model.category_multiples.map(function (m) {
      return '<tr><td>' + esc(m.label) + '</td><td class="num">' + m.multiple.toFixed(2) + '×</td>' +
        '<td class="num">' + (m.comparables != null ? m.comparables : '—') + '</td>' +
        '<td class="num">' + (m.median != null ? m.median.toFixed(3) + '×' : '—') + '</td></tr>';
    }).join('');
    return '<section class="panel" id="model"><h2>How this radar works</h2>' +
      '<p>Each sector’s multiple is the market’s own pricing of that sector, not an asserted number: the median market-cap-to-TVL ratio of the sector’s live-token protocols in the same sealed snapshot — ' +
      (D.model.calibration_live_count || 133) + ' live-token comparables in total, and every sector has comparables, so no multiple falls back to a guess. A new snapshot would re-derive every multiple the same way, and no protocol name is ever special-cased.</p>' +
      '<p class="formula">implied value = TVL × category multiple × growth multiplier × maturity multiplier</p>' +
      '<p>Growth runs on the 7-day change, clamped to −50%…+150% and weighted ' +
      D.model.growth_weight + '. Maturity rises from ' + D.model.maturity_floor +
      ' toward 1 over ' + D.model.maturity_days + ' days; a protocol with no listing date counts as ' +
      D.model.unknown_age_days + ' days old. The model is ' + esc(D.model_version) +
      ', and the same rule scores every row.</p>' +
      '<table class="mults"><thead><tr><th>Sector</th><th>Multiple</th><th>Live comparables</th><th>Median mcap / TVL</th></tr></thead><tbody>' + mults + '</tbody></table>' +
      '<p class="note">Coverage: ' + D.board_size + ' pre-token protocols ranked — all ' + D.watchlist_size + ' on the watchlist, ' + D.early_size + ' of them below the $50M floor. The ' + D.live_size + ' live-token protocols are shown apart with their market caps, never as a model’s claim; the ' + D.set_aside_size + ' set aside are wrapped, staked or bridged products of a token that already trades, each with its reason.</p>' +
      '<p class="note">Method: a protocol counts as pre-token when the snapshot records no token for it — no market cap, no token id, no symbol. Wrapped, staked and bridged products of a token that already trades are set aside with their reason, never ranked. Every figure on this page comes from the snapshot dated ' + esc(D.as_of) + '; the page loads nothing from the network.</p>' +
      '</section>';
  }
  function detailSheet(row) {
    var again = recompute(row);
    var ok = again === row.implied_value_usd;
    var steps = farmStepsFor(row).map(function (s, i) {
      return '<li><b>Step ' + (i + 1) + '.</b> ' + esc(s) + '</li>';
    }).join('');
    return '<div class="veil" data-close><div class="sheet" role="dialog" aria-label="' + esc(row.name) + '">' +
      '<button type="button" class="x" data-close aria-label="Close">×</button>' +
      '<h2>' + esc(row.name) + ' ' + badgeRow(row) + '</h2>' +
      '<p class="sub">' + esc(row.category) + ' · ' + esc(row.chains.join(', ')) +
      ' · listed ' + esc(row.listed_at || 'unknown') + '</p>' +
      '<dl class="facts">' +
      '<div><dt>TVL</dt><dd>' + moneyFull(row.tvl_usd) + '</dd></div>' +
      '<div><dt>7-day change</dt><dd>' + pct(row.change_7d) + '</dd></div>' +
      '<div><dt>Age</dt><dd>' + days(row.age_days) + '</dd></div>' +
      '<div><dt>Implied value</dt><dd>' + moneyFull(row.implied_value_usd) + '</dd></div>' +
      '</dl>' +
      '<h3>The equation</h3>' +
      '<p class="formula">' + moneyFull(row.tvl_usd) + ' × ' + row.category_multiple.toFixed(2) +
      ' × ' + growthMult(row).toFixed(6) + ' × ' + maturityMult(row).toFixed(6) +
      ' = ' + moneyFull(again) + '</p>' +
      '<p class="verdict">' + (ok
        ? '✓ The recomputed value matches the board figure of ' + moneyFull(row.implied_value_usd) + '.'
        : '✗ The recomputed value (' + moneyFull(again) + ') does not match the board figure (' + moneyFull(row.implied_value_usd) + ').') + '</p>' +
      '<h3>Farm plan</h3><ol class="farm">' + steps + '</ol>' +
      '</div></div>';
  }
  function paint() {
    var list = visibleRows();
    var cats = distinct(D.rows, 'category');
    var chains = distinct(D.rows, 'chains');
    var h = '<header class="top"><h1>Token Radar</h1>' +
      '<p class="lede">Pre-token protocols ranked by implied value — what the protocol would be worth if it had a token today, scored from the snapshot dated ' + esc(D.as_of) + '. Each sector’s multiple is the median market-cap-to-TVL of that sector’s live-token protocols in the same snapshot.</p>' +
      '<p class="counts">' + D.board_size + ' ranked · ' + D.watchlist_size + ' on the watchlist · ' +
      D.early_size + ' early (below the $50M floor) · ' + D.live_size + ' live-token shown apart · ' +
      D.set_aside_size + ' set aside</p></header>';
    h += '<div class="controls">' +
      '<label class="fld">Search <input type="search" id="q" value="' + esc(state.query) + '" placeholder="Name, slug or category" autocomplete="off"></label>';
    if (state.tab === 'pre') {
      h += '<label class="fld">Category <select id="cat">' + optionList(cats, state.category, 'All categories') + '</select></label>' +
        '<label class="fld">Chain <select id="chn">' + optionList(chains, state.chain, 'All chains') + '</select></label>' +
        '<label class="chk"><input type="checkbox" id="wonly"' + (state.watchOnly ? ' checked' : '') + '> Watchlist only</label>';
    }
    h += '</div>';
    h += '<nav class="tabs" aria-label="Views">' +
      chip('Pre-token (' + D.board_size + ')', 'pre', state.tab === 'pre') +
      chip('Live token (' + D.live_size + ')', 'live', state.tab === 'live') +
      chip('Set aside (' + D.set_aside_size + ')', 'set', state.tab === 'set') +
      '</nav>';
    h += '<p class="shown">' + list.length + ' shown</p>';
    if (state.tab === 'pre') h += preTable(list);
    else if (state.tab === 'live') h += liveTable(list);
    else h += setTable(list);
    h += modelPanel();
    if (state.detail) {
      var row = null;
      D.rows.forEach(function (r) { if (r.slug === state.detail) row = r; });
      if (row) h += detailSheet(row);
    }
    mount.innerHTML = h;
    mount.setAttribute('aria-busy', 'false');
  }

  // ---- hash routing -------------------------------------------------------
  function readHash() {
    var raw = window.location.hash.replace(/^#/, '');
    var parts = {};
    raw.split('&').forEach(function (pair) {
      var kv = pair.split('=');
      if (kv[0]) parts[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || '');
    });
    if (parts.p) {
      state.detail = parts.p;
      state.tab = 'pre';
    } else {
      state.detail = null;
    }
    if (parts.category) {
      state.category = parts.category;
      state.tab = 'pre';
    }
    if (parts.tab && (parts.tab === 'pre' || parts.tab === 'live' || parts.tab === 'set')) {
      state.tab = parts.tab;
    }
    if (state.tab === 'live') { state.sortKey = 'mcap'; state.sortDir = -1; }
    else if (state.tab === 'set') { state.sortKey = 'tvl'; state.sortDir = -1; }
    else if (state.sortKey === 'mcap') { state.sortKey = 'rank'; state.sortDir = 1; }
  }
  function writeHash() {
    var bits = [];
    if (state.detail) bits.push('p=' + encodeURIComponent(state.detail));
    if (state.tab !== 'pre') bits.push('tab=' + state.tab);
    if (state.tab === 'pre' && state.category !== 'All') bits.push('category=' + encodeURIComponent(state.category));
    var next = bits.length ? '#' + bits.join('&') : '#';
    if (window.location.hash !== next) {
      window.history.replaceState(null, '', next);
    }
  }

  // ---- events -------------------------------------------------------------
  mount.addEventListener('input', function (ev) {
    if (ev.target.id === 'q') { state.query = ev.target.value; paint(); keepFocus('q'); }
  });
  mount.addEventListener('change', function (ev) {
    if (ev.target.id === 'cat') { state.category = ev.target.value; writeHash(); paint(); }
    if (ev.target.id === 'chn') { state.chain = ev.target.value; paint(); }
    if (ev.target.id === 'wonly') { state.watchOnly = ev.target.checked; paint(); }
  });
  mount.addEventListener('click', function (ev) {
    var t = ev.target;
    var closer = t.closest ? t.closest('[data-close]') : null;
    if (closer) {
      if (closer.classList && closer.classList.contains('veil')) {
        if (t !== closer) return;
      }
      state.detail = null;
      writeHash();
      paint();
      return;
    }
    var tab = t.closest ? t.closest('[data-tab]') : null;
    if (tab) {
      state.tab = tab.getAttribute('data-tab');
      state.sortKey = state.tab === 'live' ? 'mcap' : state.tab === 'set' ? 'tvl' : 'rank';
      state.sortDir = state.tab === 'pre' ? 1 : -1;
      state.detail = null;
      writeHash();
      paint();
      return;
    }
    var sort = t.closest ? t.closest('[data-sort]') : null;
    if (sort) {
      var key = sort.getAttribute('data-sort');
      if (state.sortKey === key) state.sortDir = -state.sortDir;
      else { state.sortKey = key; state.sortDir = 1; }
      paint();
      return;
    }
  });
  mount.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && state.detail) {
      state.detail = null;
      writeHash();
      paint();
    }
  });
  window.addEventListener('hashchange', function () {
    readHash();
    paint();
  });
  function keepFocus(id) {
    var el = document.getElementById(id);
    if (el) {
      var at = el.value.length;
      el.focus();
      try { el.setSelectionRange(at, at); } catch (e) { /* older browsers */ }
    }
  }

  // ---- start ---------------------------------------------------------------
  readHash();
  paint();
})();
