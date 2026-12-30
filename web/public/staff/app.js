// Evlore back office (/staff, built 2026-12-29). For Evlore staff only: people listed in
// the staff table (set in the SQL editor). Everything goes through staff_* database
// functions, which check the caller is staff (admin or moderator) and log every action and
// every look at the report queue. Uses the publishable key only, like /web. All user text
// is put on the page with textContent (never as HTML).
//
// Moderators: report queue, delete a photo / post / profile content, mark reports.
// Admins: also delete an event, ban and lift bans, look people up, the log.
(function () {
  'use strict';

  var cfg = window.EVIDENT_CONFIG;
  var app = document.getElementById('app');
  var nav = document.getElementById('nav');
  if (!cfg || !window.supabase) {
    app.textContent = 'Evlore is not set up on this site yet.';
    return;
  }

  // Its own sign-in, separate from /web on the same site.
  var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'evlore.staff.auth' },
  });

  var session = null;
  var role = null; // 'admin' | 'moderator' | null
  var view = 0;
  var MEDIA = '/object/public/event-media/';

  // ── DOM helpers (text only, never HTML) ───────────────────────────────
  function h(tag, props) {
    var el = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === undefined || v === null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    (function add(list) {
      list.forEach(function (c) {
        if (c === null || c === undefined || c === false) return;
        if (Array.isArray(c)) return add(c);
        el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    })(kids);
    return el;
  }
  function render() {
    app.textContent = '';
    Array.prototype.slice.call(arguments).forEach(function (c) { if (c) app.appendChild(c); });
  }
  function errText(e) { return (e && e.message) || 'Something went wrong. Try again.'; }
  function when(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('en-SG', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Singapore' });
  }
  // Only http(s) links become images or links.
  function safeUrl(u) { return typeof u === 'string' && /^https:\/\//.test(u) ? u : null; }

  // Event photos are private: staff get a short signed link for photos of reported events
  // (the database allows it only for those). Other pictures (covers, avatars) are public.
  async function photoSrc(url) {
    if (!safeUrl(url)) return null;
    var i = url.indexOf(MEDIA);
    if (i < 0) return url;
    var r = await sb.storage.from('event-media').createSignedUrl(url.slice(i + MEDIA.length), 3600);
    return r.data ? r.data.signedUrl : null;
  }
  function photo(url, cls) {
    var img = h('img', { class: cls, alt: '', loading: 'lazy' });
    photoSrc(url).then(function (src) {
      if (src) img.src = src; else img.replaceWith(h('div', { class: 'ph note', text: 'Photo unavailable' }));
    });
    return img;
  }
  function avatar(p) {
    var src = safeUrl(p && p.avatar_url);
    return src ? h('img', { class: 'avatar', src: src, alt: '' })
      : h('span', { class: 'avatar initial', text: ((p && p.name) || '?').charAt(0).toUpperCase() });
  }

  async function call(fn, args) {
    var r = await sb.rpc(fn, args || {});
    if (r.error) throw r.error;
    return r.data;
  }

  // ── Routing ───────────────────────────────────────────────────────────
  async function route() {
    var v = ++view;
    if (!session) { nav.hidden = true; return signInPage(); }
    if (role === null) {
      try { role = await call('my_staff_role'); } catch (e) { role = null; }
      if (v !== view) return;
    }
    if (!role) {
      nav.hidden = true;
      return render(h('section', { class: 'card narrow' },
        h('h2', { text: 'Staff only' }),
        h('p', { class: 'note', text: 'This page is for the Evlore team. Your account isn’t on the staff list.' }),
        h('button', { class: 'btn secondary', type: 'button', text: 'Sign out', onclick: signOut })));
    }
    nav.hidden = false;
    Array.prototype.forEach.call(nav.querySelectorAll('[data-admin]'), function (a) { a.hidden = role !== 'admin'; });
    var parts = location.hash.replace(/^#\/?/, '').split('/');
    if (parts[0] === 'bans') return bansPage(v);
    if (parts[0] === 'log' && role === 'admin') return logPage(v);
    if (parts[0] === 'people' && role === 'admin') return peoplePage();
    return reportsPage(v, ['open', 'reviewed', 'actioned', 'all'].indexOf(parts[1]) >= 0 ? parts[1] : 'open');
  }
  window.addEventListener('hashchange', route);

  async function signOut() {
    await sb.auth.signOut();
    role = null;
    location.hash = '#/';
  }
  document.getElementById('sign-out').addEventListener('click', signOut);

  // ── Sign in (email or username + password, or Google) ─────────────────
  function signInPage() {
    var login = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
    var pw = h('input', { type: 'password', autocomplete: 'current-password' });
    var out = h('p', { class: 'error', hidden: true });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Log in' });
    var form = h('form', { class: 'stack', novalidate: true },
      h('label', { class: 'field' }, 'Email or username', login),
      h('label', { class: 'field' }, 'Password', pw), out, btn);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var id = login.value.trim();
      if (!id || !pw.value) { out.textContent = 'Enter your email or username and your password.'; out.hidden = false; return; }
      btn.disabled = true; out.hidden = true;
      try {
        if (id.indexOf('@') >= 0) {
          var r = await sb.auth.signInWithPassword({ email: id, password: pw.value });
          if (r.error) throw new Error('Wrong email or password.');
        } else {
          var f = await sb.functions.invoke('sign-in-username', { body: { username: id, password: pw.value } });
          if (f.error) {
            var body = null;
            try { body = await f.error.context.json(); } catch (_) {}
            throw new Error((body && body.error) || 'Could not log you in.');
          }
          var s = await sb.auth.setSession(f.data);
          if (s.error) throw s.error;
        }
      } catch (e) {
        out.textContent = errText(e); out.hidden = false; btn.disabled = false;
      }
    });
    render(h('section', { class: 'card narrow stack' },
      h('h1', { text: 'Staff sign-in' }),
      h('p', { class: 'note', text: 'For the Evlore team only. Everything you do here is logged.' }),
      form,
      h('div', { class: 'divider', text: 'or' }),
      h('button', { class: 'btn google', type: 'button', text: 'Continue with Google', onclick: function () {
        sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/staff' } });
      } })));
  }

  // ── Report queue ──────────────────────────────────────────────────────
  var KIND = { photo: 'Photo', post: 'Memory post', event: 'Event', profile: 'Profile' };
  var DELETE_LABEL = { photo: 'Delete the photo', post: 'Delete the post', event: 'Delete the event' };
  var DELETE_HINT = {
    photo: 'From the album and from any post that shows it.',
    post: 'Their own photos for this event go; the post is hidden.',
    event: 'For everyone, with its album, guests’ posts and replies. Can’t be undone.',
  };

  async function reportsPage(v, status) {
    var tabs = h('div', { class: 'tabs' }, ['open', 'reviewed', 'actioned', 'all'].map(function (s) {
      return h('a', { href: '#/reports/' + s, class: s === status ? 'on' : '', text: s.charAt(0).toUpperCase() + s.slice(1) });
    }));
    render(h('h1', { text: 'Reports' }), tabs, h('p', { class: 'note', text: 'Loading…' }));
    var list;
    try { list = await call('staff_get_reports', { p_status: status, p_limit: 100 }); } catch (e) {
      if (v === view) render(h('h1', { text: 'Reports' }), tabs, h('p', { class: 'error', text: errText(e) }));
      return;
    }
    if (v !== view) return;
    render(h('h1', { text: 'Reports' }), tabs,
      list.length ? h('div', { class: 'stack' }, list.map(reportCard))
        : h('p', { class: 'note', text: status === 'open' ? 'No open reports. Nice.' : 'Nothing here.' }));
  }

  function personPanel(p, label) {
    if (!p) return h('div', { class: 'panel' }, h('div', { class: 'eyebrow', text: label }), h('p', { class: 'note', text: 'This account has been deleted.' }));
    var links = [];
    if (p.instagram) links.push('Instagram: ' + p.instagram);
    if (p.linkedin) links.push('LinkedIn: ' + p.linkedin);
    return h('div', { class: 'panel' },
      h('div', { class: 'eyebrow', text: label }),
      h('div', { class: 'head' }, avatar(p),
        h('div', null, h('div', { class: 'value', text: p.name || '(no name)' }), h('div', { class: 'small', text: '@' + (p.username || '?') }))),
      h('div', { class: 'top' },
        h('span', { class: 'tag plain', text: p.account_type === 'org' ? 'Org' : 'Person' }),
        p.is_private ? h('span', { class: 'tag plain', text: 'Private profile' }) : null,
        p.verified ? h('span', { class: 'tag plain', text: 'Verified' }) : null,
        p.staff_role ? h('span', { class: 'tag plain', text: 'Staff' }) : null,
        p.banned ? h('span', { class: 'tag danger', text: 'Banned' }) : null),
      p.bio ? h('p', { class: 'desc', text: p.bio }) : h('p', { class: 'small', text: 'No bio' }),
      p.city ? h('div', { class: 'small', text: p.city }) : null,
      links.length ? h('div', { class: 'small', text: links.join(' · ') }) : null,
      h('div', { class: 'small', text: 'Joined ' + when(p.created_at) + ' · hosted ' + p.hosted + ' · reported ' + p.reports + ' times' }));
  }

  function eventPanel(e) {
    if (!e) return h('div', { class: 'panel' }, h('div', { class: 'eyebrow', text: 'Event' }), h('p', { class: 'note', text: 'This event has been deleted.' }));
    var cover = safeUrl(e.cover_image);
    return h('div', { class: 'panel' },
      h('div', { class: 'eyebrow', text: 'Event' }),
      h('div', { class: 'head' },
        cover ? h('img', { class: 'cover-sm', src: cover, alt: '' }) : null,
        h('div', null,
          h('div', { class: 'value', text: e.title || '(untitled)' }),
          h('div', { class: 'small', text: when(e.date_time) + (e.location ? ' · ' + e.location : '') }),
          h('div', { class: 'small', text: (e.visibility === 'private' ? 'Private' : 'Public') + (e.status === 'draft' ? ' · draft' : '') }),
          h('div', { class: 'small' }, 'Host: ' + (e.host.name || '') + ' @' + (e.host.username || '?'),
            e.host.banned ? h('span', { class: 'tag danger', text: ' Banned' }) : null))),
      e.description ? h('p', { class: 'desc', text: e.description }) : null);
  }

  function reportCard(r) {
    var out = h('p', { class: 'error', hidden: true });
    var content = [];
    if (r.kind === 'photo') {
      content.push(h('div', { class: 'panel' }, h('div', { class: 'eyebrow', text: 'Reported photo' }),
        r.photo_exists ? photo(r.photo, 'big-photo') : h('p', { class: 'note', text: 'This photo has already been deleted.' })));
    }
    if (r.kind === 'post' && r.post) {
      content.push(h('div', { class: 'panel' },
        h('div', { class: 'eyebrow', text: 'Reported post' + (r.post.hidden ? ' (hidden)' : '') + (r.post.deleted ? ' (deleted by them)' : '') }),
        r.post.photos.length ? h('div', { class: 'photos' }, r.post.photos.map(function (u) { return photo(u); }))
          : h('p', { class: 'note', text: 'No photos on this post.' })));
    }
    if (r.kind === 'profile' || r.kind === 'post' || r.kind === 'photo') {
      content.push(personPanel(r.person, r.kind === 'profile' ? 'Reported profile' : r.kind === 'post' ? 'Posted by' : 'Person'));
    }
    if (r.kind !== 'profile') content.push(eventPanel(r.event));

    async function act(btn, fn, args, confirmText) {
      if (confirmText && !window.confirm(confirmText)) return;
      btn.disabled = true; out.hidden = true;
      try { await call(fn, args); route(); } catch (e) { out.textContent = errText(e); out.hidden = false; btn.disabled = false; }
    }
    function button(label, cls, fn, args, confirmText) {
      var b = h('button', { class: 'btn ' + cls, type: 'button', text: label });
      b.addEventListener('click', function () { act(b, fn, args, confirmText); });
      return b;
    }
    var gone = (r.kind === 'photo' && !r.photo_exists) || (r.kind === 'event' && !r.event) || (r.kind === 'profile' && !r.person);
    // The person: the reported person, or the host of a reported event.
    var target = r.person || (r.event && r.event.host);

    // Tick any mix of actions, then apply them together (all or nothing, in the database).
    var choices = [];
    function choice(key, label, hint) {
      var box = h('input', { type: 'checkbox' });
      choices.push({ key: key, box: box, label: label });
      return h('label', { class: 'choice' }, box, h('span', null, h('span', { class: 'value', text: label }),
        hint ? h('span', { class: 'small', text: ' ' + hint }) : null));
    }
    var opts = [];
    if (!gone && r.kind !== 'profile' && (r.kind !== 'event' || role === 'admin')) {
      opts.push(choice('delete', DELETE_LABEL[r.kind], DELETE_HINT[r.kind]));
    }
    if (target) {
      opts.push(choice('clear', 'Clear @' + (target.username || '?') + '’s profile', 'Photo, bio and links. Name and username stay.'));
    }
    var reason = h('input', { type: 'text', placeholder: 'Reason for the ban (goes in the log)', hidden: true });
    if (role === 'admin' && target && !target.banned) {
      opts.push(choice('ban', 'Ban @' + (target.username || '?'), 'Can’t sign in; everything of theirs is hidden until the ban is lifted.'));
      var banBox = choices[choices.length - 1].box;
      banBox.addEventListener('change', function () { reason.hidden = !banBox.checked; if (banBox.checked) reason.focus(); });
    }

    var apply = h('button', { class: 'btn danger', type: 'button', text: 'Apply ticked actions' });
    apply.addEventListener('click', async function () {
      var on = choices.filter(function (c) { return c.box.checked; });
      if (!on.length) { out.textContent = 'Tick at least one action.'; out.hidden = false; return; }
      var picked = function (k) { return on.some(function (c) { return c.key === k; }); };
      if (picked('ban') && !reason.value.trim()) { out.textContent = 'Give a reason for the ban.'; out.hidden = false; return; }
      var warn = picked('delete') && r.kind === 'event' ? '\n\nDeleting the event can’t be undone.' : '';
      if (!window.confirm('Do these now?\n\n• ' + on.map(function (c) { return c.label; }).join('\n• ') + warn)) return;
      apply.disabled = true; out.hidden = true;
      try {
        await call('staff_act_on_report', { p_report: r.id, p_delete: picked('delete'), p_clear_profile: picked('clear'),
          p_ban: picked('ban'), p_ban_reason: picked('ban') ? reason.value.trim() : null });
        route();
      } catch (e) { out.textContent = errText(e); out.hidden = false; apply.disabled = false; }
    });

    var decide = opts.length ? h('div', { class: 'panel' },
      h('div', { class: 'eyebrow', text: 'Actions' }), opts, reason, h('div', { class: 'actions' }, apply)) : null;
    var actions = h('div', { class: 'actions' },
      r.status !== 'reviewed' ? button('Nothing wrong (mark reviewed)', 'secondary', 'staff_set_report_status', { p_report: r.id, p_status: 'reviewed' }) : null,
      r.status !== 'actioned' ? button('Mark actioned', 'secondary', 'staff_set_report_status', { p_report: r.id, p_status: 'actioned' }) : null,
      r.status !== 'open' ? button('Reopen', 'secondary', 'staff_set_report_status', { p_report: r.id, p_status: 'open' }) : null);

    return h('article', { class: 'card report' },
      h('div', { class: 'top' },
        h('span', { class: 'tag', text: KIND[r.kind] }),
        h('span', { class: 'value', text: r.reason.charAt(0).toUpperCase() + r.reason.slice(1) }),
        h('span', { class: 'small', text: when(r.created_at) }),
        h('span', { class: 'small', text: r.reporter ? 'by ' + r.reporter.name + ' @' + r.reporter.username : 'by a deleted account' }),
        r.status !== 'open' ? h('span', { class: 'tag plain', text: r.status }) : null),
      r.details ? h('p', { class: 'desc', text: '“' + r.details + '”' }) : null,
      h('div', { class: 'content' }, content),
      decide, actions, out);
  }

  function banButton(person, out) {
    var b = h('button', { class: 'btn danger', type: 'button', text: 'Ban @' + (person.username || '?') });
    b.addEventListener('click', async function () {
      var reason = window.prompt('Ban @' + person.username + '? They can’t sign in, and their profile, events, photos and posts are hidden from everyone until the ban is lifted.\n\nReason (goes in the log):');
      if (reason === null) return;
      b.disabled = true; out.hidden = true;
      try { await call('staff_ban', { p_user: person.id, p_reason: reason }); route(); }
      catch (e) { out.textContent = errText(e); out.hidden = false; b.disabled = false; }
    });
    return b;
  }

  // ── Bans ──────────────────────────────────────────────────────────────
  async function bansPage(v) {
    render(h('h1', { text: 'Bans' }), h('p', { class: 'note', text: 'Loading…' }));
    var list;
    try { list = await call('staff_get_bans'); } catch (e) { if (v === view) render(h('h1', { text: 'Bans' }), h('p', { class: 'error', text: errText(e) })); return; }
    if (v !== view) return;
    render(h('h1', { text: 'Bans' }),
      h('p', { class: 'note', text: 'Banned people can’t sign in, and everything of theirs is hidden. Nothing is deleted: lifting a ban brings it all back.' }),
      list.length ? h('div', { class: 'stack' }, list.map(function (b) {
        var out = h('p', { class: 'error', hidden: true });
        var lift = role === 'admin' ? h('button', { class: 'btn secondary', type: 'button', text: 'Lift ban' }) : null;
        if (lift) lift.addEventListener('click', async function () {
          if (!window.confirm('Lift the ban on @' + b.user.username + '? They can sign in again and everything of theirs shows again.')) return;
          lift.disabled = true;
          try { await call('staff_unban', { p_user: b.user.id }); route(); } catch (e) { out.textContent = errText(e); out.hidden = false; lift.disabled = false; }
        });
        return h('div', { class: 'card' },
          h('div', { class: 'top' }, h('span', { class: 'value', text: b.user.name + ' @' + b.user.username }),
            h('span', { class: 'small', text: 'since ' + when(b.banned_at) + (b.banned_by ? ' by @' + b.banned_by : '') })),
          h('p', { class: 'desc', text: b.reason }),
          lift ? h('div', { class: 'actions' }, lift) : null, out);
      })) : h('p', { class: 'note', text: 'Nobody is banned.' }));
  }

  // ── People (admins): look someone up by username ──────────────────────
  function peoplePage() {
    var input = h('input', { type: 'text', autocapitalize: 'none', spellcheck: 'false', placeholder: 'username' });
    var out = h('p', { class: 'error', hidden: true });
    var result = h('div', { class: 'stack' });
    var form = h('form', { class: 'row' }, input, h('button', { class: 'btn', type: 'submit', text: 'Look up' }));
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      result.textContent = ''; out.hidden = true;
      if (!input.value.trim()) return;
      try {
        var p = await call('staff_find_user', { p_username: input.value });
        if (!p) { result.appendChild(h('p', { class: 'note', text: 'No one has that username.' })); return; }
        var bout = h('p', { class: 'error', hidden: true });
        result.appendChild(personPanel(p, 'Account'));
        if (!p.banned && !p.staff_role) result.appendChild(h('div', { class: 'actions' }, banButton(p, bout)));
        if (p.banned) result.appendChild(h('p', { class: 'note', text: 'Banned: ' + p.banned.reason + ' (lift it on the Bans page)' }));
        result.appendChild(bout);
      } catch (e) { out.textContent = errText(e); out.hidden = false; }
    });
    render(h('h1', { text: 'People' }), h('p', { class: 'note', text: 'Look someone up by username (logged), e.g. to ban an account nobody has reported yet.' }),
      form, out, result);
  }

  // ── Log (admins) ──────────────────────────────────────────────────────
  var ACTION = {
    view_reports: 'Opened the report queue', report_status: 'Changed a report’s status',
    delete_photo: 'Deleted a photo', delete_post: 'Deleted a post', delete_event: 'Deleted an event',
    delete_profile: 'Cleared a profile', ban: 'Banned', unban: 'Lifted a ban', look_up_user: 'Looked someone up',
  };
  async function logPage(v) {
    render(h('h1', { text: 'Staff log' }), h('p', { class: 'note', text: 'Loading…' }));
    var log, staff;
    try { log = await call('staff_get_log', { p_limit: 300 }); staff = await call('staff_list'); }
    catch (e) { if (v === view) render(h('h1', { text: 'Staff log' }), h('p', { class: 'error', text: errText(e) })); return; }
    if (v !== view) return;
    render(h('h1', { text: 'Staff log' }),
      h('p', { class: 'note', text: 'Staff: ' + staff.map(function (s) { return '@' + s.username + ' (' + s.role + ')'; }).join(', ') }),
      h('table', { class: 'log' },
        h('thead', null, h('tr', null, ['When', 'Who', 'Did', 'To', 'Details'].map(function (t) { return h('th', { text: t }); }))),
        h('tbody', null, log.map(function (l) {
          return h('tr', null,
            h('td', { text: when(l.at) }),
            h('td', { text: l.staff ? '@' + l.staff : '(deleted)' }),
            h('td', { text: ACTION[l.action] || l.action }),
            h('td', { text: l.person ? '@' + l.person : '' }),
            h('td', { class: 'd', text: l.details ? JSON.stringify(l.details) : '' }));
        }))));
  }

  // ── Start ─────────────────────────────────────────────────────────────
  sb.auth.onAuthStateChange(function (_event, s) {
    var changed = (s && s.user.id) !== (session && session.user.id);
    session = s;
    if (changed) { role = null; setTimeout(route, 0); }
  });
  sb.auth.getSession().then(function (r) { session = r.data.session; route(); });
})();
