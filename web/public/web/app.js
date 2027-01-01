// Evlore on the web: a bridge for people without the app (scope added 2026-12-18).
// Sign in (email or username + password, or Google), finish a short onboarding
// (name + unique username), see your invites, open an invite link, and reply —
// including the host's questionnaire. Going guests also see the online link and How
// to pay. Everything else (photos, memories, profiles, Explore, guest lists,
// announcements) stays in the app.
//
// Same rules as the app: every write goes through the same database functions, which
// enforce who can see and reply to what. All user text is put on the page with
// textContent (never as HTML).
(function () {
  'use strict';

  var cfg = window.EVIDENT_CONFIG;
  var app = document.getElementById('app');
  if (!cfg || !window.supabase) {
    app.textContent = 'Evlore is not set up on this site yet.';
    return;
  }

  // Back from an email link (confirm sign-up)? Read before supabase-js tidies the address.
  // The link only signs you in in the browser you signed up in (PKCE); opened elsewhere
  // (WhatsApp's browser → Mail/Gmail) the email is still confirmed, so we say so.
  var linkInfo = (function () {
    var q = new URLSearchParams(location.search);
    var hq = new URLSearchParams((location.hash || '').replace(/^#\/?/, ''));
    var code = q.get('error_code') || hq.get('error_code');
    if (code) return { error: code };
    return q.has('code') ? { code: true } : null;
  })();
  var sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  var USERNAME = /^[a-z0-9_.]{3,20}$/;
  var EMAIL = /^\S+@\S+\.\S+$/;
  var MIN_PASSWORD = 8;
  var RETURN_KEY = 'evlore.web.return';
  var REPLY_KEY = 'evlore-invite-reply';
  var linkNotice = null; // shown once on the log-in page after an email link
  var session = null;
  var me = null; // own users row (get_my_profile)
  var recovering = false; // opened from a password-reset email
  var currentUser = null; // whose pages are showing (user id)
  var started = false;
  // Goes up each time a page opens. A page that was still loading when another one
  // opened checks this and stops, so it can't draw over the newer page.
  var view = 0;

  // ── Small DOM helpers (text only, never HTML) ─────────────────────────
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
    window.scrollTo(0, 0);
  }
  function loading(text) { render(h('p', { class: 'note', text: text || 'Loading…' })); }
  function field(label, input, hint) {
    return h('label', { class: 'field' }, label, input, hint ? h('span', { class: 'hint', text: hint }) : null);
  }
  function msg(el, text, kind) { el.textContent = text || ''; el.className = kind === 'ok' ? 'ok' : 'error'; el.hidden = !text; }
  function busy(btn, on, label) { btn.disabled = on; if (label) btn.textContent = label; }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  function errText(e, fallback) { return (e && e.message) || fallback || 'Something went wrong. Try again.'; }

  // ── Time: Singapore time, "SGT" when this device is elsewhere (same as the app) ──
  function formatWhen(iso) {
    if (!iso) return 'Date to be confirmed';
    var d = new Date(iso);
    var day = d.toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Singapore' });
    var time = d.toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Singapore' })
      .replace(':00', '').replace(':', '.').replace(/\s/g, '').toLowerCase();
    var sgt = new Date().getTimezoneOffset() === -480 ? '' : ' SGT';
    return day + ' · ' + time + sgt;
  }

  // Lists show the small copy of a cover (same rule as thumbOf in src/lib/images.ts).
  // If there is no small copy, fall back to the full one.
  function thumb(url) {
    var small = url.replace(/\.m\.jpg(?=$|\?)/, '.t.jpg');
    var img = h('img', { src: small, alt: '', loading: 'lazy', decoding: 'async' });
    if (small !== url) img.addEventListener('error', function () { img.src = url; }, { once: true });
    return img;
  }

  function avatar(name, url) {
    var initial = function () { return h('span', { class: 'avatar initial', text: (name || '?').charAt(0).toUpperCase() }); };
    if (!url) return initial();
    // A photo that doesn't load falls back to the initial.
    var img = h('img', { class: 'avatar', src: url, alt: '' });
    img.addEventListener('error', function () { if (img.parentNode) img.parentNode.replaceChild(initial(), img); });
    return img;
  }

  function appCta() {
    var ios = cfg.iosStoreUrl, android = cfg.androidStoreUrl;
    return h('section', { class: 'app-cta' },
      h('h2', { text: 'Get the Evlore app' }),
      h('p', { text: 'Photos, memories, friends and every update from the host live in the app.' }),
      ios || android
        ? h('div', { class: 'stack' },
            ios ? h('a', { class: 'btn', href: ios, rel: 'noopener', text: 'Download on the App Store' }) : null,
            android ? h('a', { class: 'btn', href: android, rel: 'noopener', text: 'Get it on Google Play' }) : null)
        : h('p', { text: 'Coming soon to the App Store and Google Play.' }));
  }

  // ── Auth state ────────────────────────────────────────────────────────
  async function loadMe() {
    if (!session) { me = null; return; }
    var r = await sb.rpc('get_my_profile');
    me = r.data && r.data[0] ? r.data[0] : null;
  }

  // Where they were headed before signing in. Kept for a day in localStorage, because the
  // link in a confirmation email opens in a new tab.
  function rememberReturn() {
    var hash = location.hash;
    if (hash && hash !== '#/' && hash.indexOf('#/sign') !== 0 && hash.indexOf('#/forgot') !== 0) {
      localStorage.setItem(RETURN_KEY, JSON.stringify({ hash: hash, at: Date.now() }));
    }
  }
  // Only our own invite / event pages (it can come from the account's metadata).
  function validReturn(hash) {
    return typeof hash === 'string' && /^#\/(join|event)\/[A-Za-z0-9-]{6,40}$/.test(hash);
  }
  function afterSignIn() {
    var back = null;
    try { back = JSON.parse(localStorage.getItem(RETURN_KEY)); } catch (_) {}
    localStorage.removeItem(RETURN_KEY);
    if (!(back && typeof back.hash === 'string' && back.hash[0] === '#' && Date.now() - back.at < 864e5)) {
      // Signed up in another browser: the invite they came from, saved at sign-up (a week).
      var m = session && session.user && session.user.user_metadata;
      back = m && validReturn(m.web_return) && Date.now() - Number(m.web_return_at) < 7 * 864e5 ? { hash: m.web_return } : null;
    }
    go(back ? back.hash : '#/');
  }

  // Opens the right page for whoever is signed in now.
  async function enter() {
    var id = currentUser = session ? session.user.id : null;
    me = null;
    await loadMe();
    if (id !== currentUser) return; // signed out / switched meanwhile
    // Just signed in from a sign-in page (or back from Google): go where they were headed.
    var page = (location.hash || '').replace(/^#\/?/, '').split('/')[0];
    if (session && !recovering && ['', 'signin', 'signup', 'forgot'].indexOf(page) >= 0) afterSignIn();
    else route();
  }

  sb.auth.onAuthStateChange(function (event, s) {
    session = s;
    if (event === 'PASSWORD_RECOVERY') recovering = true;
    // Before start-up is done, start() below opens the page.
    if (!started) return;
    // SIGNED_IN repeats whenever this tab comes back into view. Only a different person (or
    // a reset link) opens a page again: anything else would wipe what they're typing.
    var changed = (s ? s.user.id : null) !== currentUser;
    if (changed || event === 'PASSWORD_RECOVERY') setTimeout(enter, 0); // outside this callback
  });

  document.getElementById('sign-out').addEventListener('click', async function () {
    await sb.auth.signOut({ scope: 'local' }); // this browser only, not their phone
    go('#/signin');
  });

  // ── Router ────────────────────────────────────────────────────────────
  async function route() {
    var v = ++view;
    var parts = (location.hash || '#/').replace(/^#\/?/, '').split('/');
    var page = parts[0] || '';
    document.getElementById('nav').hidden = !(session && me && me.onboarded_at);

    if (recovering && session) return newPasswordPage();
    if (page === 'join' && parts[1] && !session) return joinPreviewPage(parts[1]);
    if (!session) {
      if (page === 'signup') return signUpPage();
      if (page === 'forgot') return forgotPage();
      rememberReturn();
      return signInPage();
    }
    if (!me) await loadMe();
    if (v !== view) return;
    if (!me) return render(h('p', { class: 'error', text: "Couldn't load your account. Refresh to try again." }));
    if (!me.onboarded_at) { rememberReturn(); return onboardingPage(); }
    if (page === 'join' && parts[1]) return joinPage(parts[1]);
    if (page === 'event' && parts[1]) return eventPage(parts[1], takeReply(parts[1]));
    return homePage();
  }
  window.addEventListener('hashchange', route);

  // ── Sign in / sign up ────────────────────────────────────────────────
  function pitch() {
    return h('div', { class: 'pitch' },
      h('div', { class: 'eyebrow', text: 'Evlore' }),
      h('h1', { text: 'Reply to your invites, no app needed.' }),
      h('p', { class: 'note', text: 'See the events you’re invited to and say if you’re going. Get the app for photos, memories and friends.' }));
  }

  function googleButton() {
    return h('button', {
      class: 'btn google', type: 'button', text: 'Continue with Google',
      onclick: function () {
        sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/web' } });
      },
    });
  }

  function signInPage() {
    var login = h('input', { type: 'text', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true });
    var pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    var out = h('p', { class: 'error', hidden: true });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Log in' });
    var form = h('form', { class: 'stack', novalidate: true },
      field('Email or username', login),
      field('Password', pw),
      out, btn);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var id = login.value.trim();
      if (!id || !pw.value) return msg(out, 'Enter your email or username and your password.');
      busy(btn, true, 'Logging in…');
      msg(out, '');
      try {
        if (id.indexOf('@') >= 0) {
          var r = await sb.auth.signInWithPassword({ email: id, password: pw.value });
          if (r.error) throw new Error(r.error.code === 'email_not_confirmed'
            ? 'This account is waiting for you to confirm your email.'
            : r.error.code === 'user_banned' ? 'This account has been suspended. If you think this is a mistake, email support@evlore.app.' : 'Wrong email or password.');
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
        // onAuthStateChange routes on.
      } catch (e) {
        msg(out, errText(e));
        busy(btn, false, 'Log in');
      }
    });
    render(h('div', { class: 'auth' }, pitch(),
      h('div', { class: 'stack narrow' },
        h('h1', { text: 'Log in' }),
        linkNotice ? h('p', { class: linkNotice.ok ? 'ok' : 'error', text: linkNotice.text }) : null,
        h('p', { class: 'note', text: 'Use the same account as the Evlore app.' }),
        form,
        h('a', { href: '#/forgot', class: 'small', text: 'Forgot password?' }),
        h('div', { class: 'divider', text: 'or' }),
        googleButton(),
        h('p', { class: 'note' }, 'New to Evlore? ', h('a', { href: '#/signup', text: 'Create an account' })))));
  }

  function signUpPage() {
    var email = h('input', { type: 'email', autocomplete: 'email', required: true });
    var pw = h('input', { type: 'password', autocomplete: 'new-password', minlength: String(MIN_PASSWORD), required: true });
    var out = h('p', { class: 'error', hidden: true });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Create account' });
    var form = h('form', { class: 'stack', novalidate: true },
      field('Email', email), field('Password', pw, 'At least ' + MIN_PASSWORD + ' characters.'), out, btn);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var e = email.value.trim();
      if (!EMAIL.test(e)) return msg(out, 'Enter a valid email.');
      if (pw.value.length < MIN_PASSWORD) return msg(out, 'Your password needs at least ' + MIN_PASSWORD + ' characters.');
      busy(btn, true, 'Creating…');
      msg(out, '');
      try {
        var acc = await sb.rpc('check_account', { lookup_email: e });
        if (acc.data && acc.data.exists) {
          busy(btn, false, 'Create account');
          return msg(out, acc.data.has_password
            ? 'This email already has an account. Log in instead.'
            : 'This email already signs in with Google. Use “Continue with Google”.');
        }
        // Where they were headed (an invite), kept with the account too: the confirmation
        // email may open in another browser, which can't see this one's localStorage.
        var back = null;
        try { back = JSON.parse(localStorage.getItem(RETURN_KEY)); } catch (_) {}
        var meta = back && validReturn(back.hash) ? { web_return: back.hash, web_return_at: Date.now() } : {};
        var r = await sb.auth.signUp({ email: e, password: pw.value, options: { emailRedirectTo: location.origin + '/web', data: meta } });
        if (r.error && /rate limit/i.test(r.error.message)) {
          throw new Error('Too many sign-ups right now. Try again later, or use “Continue with Google”.');
        }
        if (r.error) throw r.error;
        if (!r.data.session) {
          view++;
          render(h('div', { class: 'stack narrow' },
            h('h1', { text: 'Check your email' }),
            h('p', { class: 'note', text: 'We sent a link to ' + e + '. Open it to finish making your account.' })));
        }
      } catch (err) {
        msg(out, errText(err, 'Could not create your account.'));
        busy(btn, false, 'Create account');
      }
    });
    render(h('div', { class: 'auth' }, pitch(),
      h('div', { class: 'stack narrow' },
        h('h1', { text: 'Create an account' }),
        form,
        h('div', { class: 'divider', text: 'or' }),
        googleButton(),
        h('p', { class: 'note' }, 'Already have one? ', h('a', { href: '#/signin', text: 'Log in' })))));
  }

  function forgotPage() {
    var email = h('input', { type: 'email', autocomplete: 'email', required: true });
    var out = h('p', { class: 'error', hidden: true });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Send reset link' });
    var form = h('form', { class: 'stack', novalidate: true }, field('Email', email), out, btn);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (!EMAIL.test(email.value.trim())) return msg(out, 'Enter a valid email.');
      msg(out, '');
      busy(btn, true, 'Sending…');
      var r = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + '/web' });
      busy(btn, false, 'Send reset link');
      if (r.error) msg(out, errText(r.error));
      else msg(out, 'If that email has an account, a reset link is on its way.', 'ok');
    });
    render(h('div', { class: 'stack narrow' },
      h('h1', { text: 'Reset your password' }), form, h('a', { href: '#/signin', class: 'small', text: 'Back to log in' })));
  }

  function newPasswordPage() {
    var pw = h('input', { type: 'password', autocomplete: 'new-password', required: true });
    var out = h('p', { class: 'error', hidden: true });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Save password' });
    var form = h('form', { class: 'stack', novalidate: true }, field('New password', pw, 'At least ' + MIN_PASSWORD + ' characters.'), out, btn);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (pw.value.length < MIN_PASSWORD) return msg(out, 'Your password needs at least ' + MIN_PASSWORD + ' characters.');
      busy(btn, true, 'Saving…');
      var r = await sb.auth.updateUser({ password: pw.value });
      if (r.error) { busy(btn, false, 'Save password'); return msg(out, errText(r.error)); }
      recovering = false;
      go('#/');
    });
    render(h('div', { class: 'stack narrow' }, h('h1', { text: 'Choose a new password' }), form));
  }

  // ── Onboarding: password (Google sign-ups), name, unique username ─────
  function onboardingPage() {
    if (!me.has_password) return passwordStep();
    var name = h('input', { type: 'text', autocomplete: 'name', value: me.name || '' });
    var user = h('input', { type: 'text', autocapitalize: 'none', spellcheck: 'false', autocomplete: 'username', value: me.username || '' });
    var userMsg = h('span', { class: 'hint', text: '3–20 letters, numbers, . or _' });
    var out = h('p', { class: 'error', hidden: true });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Continue', disabled: true });
    var agree = h('input', { type: 'checkbox' });
    agree.checked = !!me.terms_accepted_at;
    var available = false, timer = null, seq = 0;

    function check() {
      var v = user.value.trim().toLowerCase().replace(/^@/, '').replace(/\s/g, '');
      if (user.value !== v) user.value = v;
      available = false;
      btn.disabled = true;
      clearTimeout(timer);
      if (!v) { userMsg.textContent = '3–20 letters, numbers, . or _'; return; }
      if (!USERNAME.test(v)) { userMsg.textContent = 'Use 3–20 lowercase letters, numbers, . or _'; return; }
      userMsg.textContent = 'Checking…';
      var mine = ++seq;
      timer = setTimeout(async function () {
        var r = await sb.from('users').select('id').eq('username', v).maybeSingle();
        if (mine !== seq) return;
        available = !r.data || r.data.id === me.id;
        userMsg.textContent = available ? '@' + v + ' is free' : '@' + v + ' is taken';
        btn.disabled = !(available && name.value.trim() && agree.checked);
      }, 350);
    }
    user.addEventListener('input', check);
    function ready() { btn.disabled = !(available && name.value.trim() && agree.checked); }
    name.addEventListener('input', ready);
    agree.addEventListener('change', ready);
    if (user.value) check();

    var form = h('form', { class: 'stack', novalidate: true },
      field('Your name', name), field('Username', user), userMsg,
      h('label', { class: 'choice' }, agree,
        h('span', null, 'I’m 13 or older, and I’ve read and agree to the ',
          h('a', { href: '/terms', target: '_blank', rel: 'noopener', text: 'Terms' }), ' and ',
          h('a', { href: '/privacy', target: '_blank', rel: 'noopener', text: 'Privacy Policy' }), '.')),
      out, btn);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (!available || !name.value.trim() || !agree.checked) return;
      busy(btn, true, 'Saving…');
      var r = await sb.from('users').update({
        account_type: 'individual', name: name.value.trim(), username: user.value.trim(), onboarded_at: new Date().toISOString(),
        terms_accepted_at: new Date().toISOString(), // the server stamps its own time, once
      }).eq('id', me.id);
      if (r.error) {
        busy(btn, false, 'Continue');
        // 23505 = someone took the username a moment ago.
        return msg(out, r.error.code === '23505' ? 'That username was just taken. Try another.' : errText(r.error));
      }
      await loadMe();
      afterSignIn();
    });
    render(h('div', { class: 'stack narrow' },
      h('div', { class: 'eyebrow', text: 'Almost there' }),
      h('h1', { text: 'Make your profile' }),
      h('p', { class: 'note', text: 'Friends find you by your username. You can log in with it too.' }),
      form));
  }

  function passwordStep() {
    var pw = h('input', { type: 'password', autocomplete: 'new-password', required: true });
    var out = h('p', { class: 'error', hidden: true });
    var btn = h('button', { class: 'btn', type: 'submit', text: 'Continue' });
    var form = h('form', { class: 'stack', novalidate: true }, field('Password', pw, 'At least ' + MIN_PASSWORD + ' characters.'), out, btn);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (pw.value.length < MIN_PASSWORD) return msg(out, 'Your password needs at least ' + MIN_PASSWORD + ' characters.');
      busy(btn, true, 'Saving…');
      var r = await sb.auth.updateUser({ password: pw.value });
      if (r.error) { busy(btn, false, 'Continue'); return msg(out, errText(r.error)); }
      await sb.from('users').update({ has_password: true }).eq('id', me.id);
      await loadMe();
      onboardingPage();
    });
    render(h('div', { class: 'stack narrow' },
      h('h1', { text: 'Make your account' }),
      h('p', { class: 'note', text: 'You’re in with Google. Add a password so you can also log in with your email or username.' }),
      form));
  }

  // ── Home: your invites and what you're going to ──────────────────────
  function eventItem(e, tagText) {
    return h('a', { class: 'item', href: '#/event/' + e.event_id },
      e.cover_image ? thumb(e.cover_image) : h('span', { class: 'ph' }),
      h('div', { class: 'stack', style: 'gap:2px;min-width:0' },
        tagText ? h('span', null, h('span', { class: 'tag', text: tagText })) : null,
        h('div', { class: 't', text: e.title }),
        h('div', { class: 'small', text: formatWhen(e.date_time) }),
        e.location ? h('div', { class: 'small', text: e.location }) : null));
  }

  async function homePage() {
    var v = view;
    loading();
    var res = await Promise.all([sb.rpc('get_my_invites'), sb.rpc('get_my_going')]);
    if (v !== view) return;
    var invites = (res[0].data || []).filter(function (i) { return i.my_status === null; });
    var going = res[1].data || [];
    render(
      h('div', { class: 'stack' },
        h('div', { class: 'eyebrow', text: 'Hi ' + (me.name || '').split(' ')[0] }),
        h('h1', { text: 'Your invites' })),
      invites.length
        ? h('div', { class: 'list' }, invites.map(function (i) { return eventItem(i, 'From ' + i.inviter_name); }))
        : h('p', { class: 'note', text: 'No invites waiting for a reply. When a friend sends you an invite link, open it here.' }),
      going.length ? h('h2', { text: 'You’re going' }) : null,
      going.length ? h('div', { class: 'list' }, going.map(function (g) { return eventItem(g, g.waitlisted ? 'Waitlist' : null); })) : null,
      appCta());
  }

  // ── Invite link ──────────────────────────────────────────────────────
  function previewBlock(p) {
    return h('div', { class: 'stack' },
      p.cover_image ? h('img', { class: 'cover', src: p.cover_image, alt: '' }) : null,
      h('h1', { text: p.title }),
      h('div', { class: 'host' }, avatar(p.host_name, p.host_avatar_url), h('span', { text: 'Hosted by ' + p.host_name })),
      h('div', { class: 'card' },
        h('div', null, h('div', { class: 'eyebrow', text: 'When' }), h('div', { class: 'value', text: formatWhen(p.date_time) })),
        p.location ? h('div', null, h('div', { class: 'eyebrow', text: 'Where' }), h('div', { class: 'value', text: p.location })) : null));
  }

  async function joinPreviewPage(code) {
    var v = view;
    loading();
    var r = await sb.rpc('get_invite_preview', { code: code });
    if (v !== view) return;
    var p = r.data;
    if (!p || !p.title) return render(invalidInvite());
    rememberReturn();
    // "You're invited" first, above the event (on a phone the event pushed it to the middle).
    render(h('div', { class: 'stack' }, invitedLine(p), h('div', { class: 'split' },
      h('div', { class: 'aside' }, previewBlock(p)),
      h('div', { class: 'stack' },
        h('h2', { text: 'Log in to reply' }),
        h('p', { class: 'note', text: 'Use your Evlore account, or make one — it takes a minute.' }),
        h('a', { class: 'btn', href: '#/signin', text: 'Log in' }),
        h('a', { class: 'btn secondary', href: '#/signup', text: 'Create an account' }),
        appCta()))));
  }

  function invalidInvite() {
    return h('div', { class: 'card narrow' },
      h('h2', { text: 'This invite doesn’t work any more' }),
      h('p', { class: 'note', text: 'The host may have reset the link, or the event was deleted. Ask your friend for a new one.' }));
  }

  async function joinPage(code) {
    var v = view;
    loading();
    var res = await Promise.all([sb.rpc('get_invite_preview', { code: code }), sb.rpc('get_invite_status', { p_code: code })]);
    if (v !== view) return;
    var p = res[0].data, st = res[1].data || { status: 'none' };
    if (!p || !p.title) return render(invalidInvite());
    // Already further in than invited: straight to the event.
    if (st.status !== 'none' && st.status !== 'invited' && st.event_id) return go('#/event/' + st.event_id);
    // WhatsApp invite rules (2026-12-31): the host's link (or the host picked you) = Accept /
    // Decline; a friend's link = Ask to join (private events, or the host approves) or Join.
    var action = st.action || 'ask';
    var out = h('p', { class: 'error', hidden: true });
    var buttons = [];
    function replyButton(label, answer, cls) {
      var b = h('button', { class: cls, type: 'button', text: label });
      b.addEventListener('click', async function () {
        buttons.forEach(function (x) { x.disabled = true; });
        b.textContent = 'Opening…';
        var j = await sb.rpc('join_event_by_code', { code: code });
        if (v !== view) return;
        if (j.error) {
          buttons.forEach(function (x) { x.disabled = false; });
          b.textContent = label;
          return msg(out, errText(j.error));
        }
        // Not in the link: a crafted "#/event/<id>/yes" link could RSVP someone who opens it.
        sessionStorage.setItem(REPLY_KEY, JSON.stringify({ id: j.data, answer: answer, at: Date.now() }));
        go('#/event/' + j.data);
      });
      buttons.push(b);
      return b;
    }
    var actions = action === 'accept'
      ? [replyButton('Accept', 'yes', 'btn'), replyButton('Decline', 'no', 'btn secondary')]
      : [replyButton(action === 'join' ? 'Join' : 'Ask to join', 'yes', 'btn'),
         action === 'ask' ? h('p', { class: 'note', text: 'The host accepts each guest. We’ll let you know.' }) : null];
    // "You're invited" first, above the event (on a phone the event pushed it to the middle).
    render(h('div', { class: 'stack' }, invitedLine(p), h('div', { class: 'split' },
      h('div', { class: 'aside' }, previewBlock(p)),
      h('div', { class: 'stack' },
        h('div', { class: 'stack' }, actions), out, appCta()))));
  }

  function invitedLine(p) {
    return h('div', { class: 'eyebrow', text: p.invited_by_name ? p.invited_by_name + ' invited you' : 'You’re invited' });
  }

  // ── Event: details, reply, questionnaire, online link, How to pay ─────
  var COLS = 'id, title, date_time, ends_at, location, location_type, cover_image, host_id, rsvp_by, cost';

  // The invite buttons' reply for this event, if they just set one (used once, within a minute).
  function takeReply(id) {
    var p = null;
    try { p = JSON.parse(sessionStorage.getItem(REPLY_KEY)); } catch (_) {}
    if (!p || p.id !== id) return null;
    sessionStorage.removeItem(REPLY_KEY);
    return Date.now() - p.at < 60000 && (p.answer === 'yes' || p.answer === 'no') ? p.answer : null;
  }

  async function eventPage(id, autoReply) {
    var v = ++view;
    loading();
    var res = await Promise.all([
      sb.from('events').select(COLS + ', event_links(url), event_payments(details, qr_path)').eq('id', id).maybeSingle(),
      sb.rpc('get_event_social', { p_event_id: id }),
    ]);
    if (v !== view) return;
    var e = res[0].data, social = res[1].data;
    if (!e || !social) {
      return render(h('div', { class: 'card narrow' },
        h('h2', { text: 'You can’t see this event' }),
        h('p', { class: 'note', text: 'It may be private, or it was deleted. Ask the host for an invite link.' })));
    }
    var hostRes = await sb.from('users').select('name, avatar_url').eq('id', e.host_id).maybeSingle();
    if (v !== view) return;
    var host = hostRes.data || { name: 'the host' };
    var isHost = session.user.id === e.host_id;
    var going = social.my_status === 'yes' && !social.my_waitlist_rank;

    var details = h('div', { class: 'card' },
      h('div', null, h('div', { class: 'eyebrow', text: 'When' }), h('div', { class: 'value', text: formatWhen(e.date_time) })),
      h('div', null, h('div', { class: 'eyebrow', text: 'Where' }),
        h('div', { class: 'value', text: e.location_type === 'online' ? 'Online' : (e.location || 'To be confirmed') })),
      e.cost && Number(e.cost) > 0 ? h('div', null, h('div', { class: 'eyebrow', text: 'Cost' }), h('div', { class: 'value', text: 'S$' + Number(e.cost).toFixed(2).replace(/\.00$/, '') })) : null,
      e.rsvp_by ? h('div', null, h('div', { class: 'eyebrow', text: 'Reply by' }), h('div', { class: 'value', text: formatWhen(e.rsvp_by) })) : null);

    var replyBox = h('div', { class: 'stack' });
    var extras = h('div', { class: 'stack' });

    render(h('div', { class: 'split' },
      h('div', { class: 'aside stack' },
        e.cover_image ? h('img', { class: 'cover', src: e.cover_image, alt: '' }) : null),
      h('div', { class: 'stack' },
        h('h1', { text: e.title }),
        h('div', { class: 'host' }, avatar(host.name, host.avatar_url), h('span', { text: isHost ? 'You’re hosting' : 'Hosted by ' + host.name })),
        details, replyBox, extras, appCta())));

    if (isHost) {
      replyBox.appendChild(h('p', { class: 'note', text: 'Manage your event, guests and answers in the app.' }));
    } else {
      showReply(replyBox, e, social);
    }
    if (going || isHost) showExtras(extras, e);

    // From an invite's buttons: send that reply once (the host's questions first, if any).
    if (!isHost && (autoReply === 'yes' || autoReply === 'no')) {
      if (!social.rsvp_open) return;
      if (autoReply === 'yes' && social.my_status !== 'yes' && social.my_status !== 'requested') {
        if (social.has_questions) return showQuestions(replyBox, e, social, social.needs_approval ? 'Ask to join' : 'I’m going');
        return sendReply('yes');
      }
      if (autoReply === 'no' && social.my_status !== 'no') return sendReply('no');
    }

    async function sendReply(status) {
      var r = await sb.rpc('set_rsvp', { p_event_id: id, p_status: status });
      if (v !== view) return;
      if (r.error) return replyBox.appendChild(h('p', { class: 'error', text: errText(r.error) }));
      eventPage(id);
    }
  }

  function statusLine(social) {
    var s = social.my_status;
    if (s === 'yes' && social.my_waitlist_rank) return 'You’re on the waitlist (#' + social.my_waitlist_rank + '). You’ll get a spot if one opens up.';
    if (s === 'yes') return 'You’re going.';
    if (s === 'requested') return 'You’ve asked to join. The host will let you know.';
    if (s === 'refused') return 'The host didn’t accept your request this time.';
    if (s === 'removed') return 'The host took you off the guest list for this event.';
    if (s === 'no') return 'You said you can’t go.';
    return null;
  }

  function showReply(box, e, social) {
    box.textContent = '';
    var line = statusLine(social);
    var out = h('p', { class: 'error', hidden: true });
    if (line) box.appendChild(h('p', { class: social.my_status === 'yes' ? 'ok' : 'note', text: line }));
    if (social.my_status === 'refused' || social.my_status === 'removed') return; // neither can rejoin by themselves
    if (!social.rsvp_open) {
      box.appendChild(h('p', { class: 'note', text: 'Replies for this event are closed.' }));
      return;
    }
    var yesLabel = social.needs_approval ? 'Ask to join' : 'I’m going';
    var canSayYes = social.my_status !== 'yes' && social.my_status !== 'requested';
    var canSayNo = social.my_status !== 'no';

    async function setRsvp(status, btn) {
      var v = view;
      busy(btn, true);
      var r = await sb.rpc('set_rsvp', { p_event_id: e.id, p_status: status });
      if (v !== view) return;
      if (r.error) { busy(btn, false); return msg(out, errText(r.error)); }
      eventPage(e.id);
    }

    var buttons = h('div', { class: 'row' });
    if (canSayYes) {
      var yes = h('button', { class: 'btn', type: 'button', text: yesLabel });
      yes.addEventListener('click', function () {
        if (social.has_questions) return showQuestions(box, e, social, yesLabel);
        setRsvp('yes', yes);
      });
      buttons.appendChild(yes);
    }
    if (canSayNo) {
      var no = h('button', { class: 'btn secondary', type: 'button', text: social.my_status === 'yes' || social.my_status === 'requested' ? 'I can’t go any more' : 'Can’t go' });
      no.addEventListener('click', function () { setRsvp('no', no); });
      buttons.appendChild(no);
    }
    box.appendChild(buttons);
    box.appendChild(out);
  }

  async function showQuestions(box, e, social, yesLabel) {
    box.textContent = '';
    box.appendChild(h('p', { class: 'note', text: 'Loading the host’s questions…' }));
    var r = await sb.from('event_questions')
      .select('id, text, type, image_url, position, event_question_options(id, label, position)')
      .eq('event_id', e.id).order('position');
    var questions = r.data || [];
    box.textContent = '';
    // Never show an empty form: without the questions the reply can't be sent.
    if (r.error || !questions.length) {
      showReply(box, e, social);
      return box.appendChild(h('p', { class: 'error', text: 'Couldn’t load the host’s questions. Try again.' }));
    }
    var out = h('p', { class: 'error', hidden: true });
    var form = h('form', { class: 'card', novalidate: true },
      h('h2', { text: 'A few questions from the host' }),
      h('p', { class: 'small', text: 'Answer every question. Only the host sees your answers.' }));
    questions.forEach(function (q, qi) {
      var opts = (q.event_question_options || []).slice().sort(function (a, b) { return a.position - b.position; });
      var block = h('div', { class: 'question', 'data-q': q.id, 'data-type': q.type },
        h('div', { class: 'value', text: (qi + 1) + '. ' + q.text }),
        q.image_url ? h('img', { src: q.image_url, alt: 'Picture for question ' + (qi + 1), loading: 'lazy' }) : null);
      if (q.type === 'short') {
        block.appendChild(h('textarea', { maxlength: '1000', rows: '2' }));
      } else {
        opts.forEach(function (o) {
          block.appendChild(h('label', { class: 'choice' },
            h('input', { type: q.type === 'mc' ? 'radio' : 'checkbox', name: 'q-' + q.id, value: o.id }),
            h('span', { text: o.label })));
        });
      }
      form.appendChild(block);
    });
    var send = h('button', { class: 'btn', type: 'submit', text: social.needs_approval ? 'Send request' : 'Send and I’m going' });
    var cancel = h('button', { class: 'btn secondary', type: 'button', text: 'Back' });
    cancel.addEventListener('click', function () { showReply(box, e, social); });
    form.appendChild(out);
    form.appendChild(h('div', { class: 'row' }, cancel, send));
    form.addEventListener('input', function () { msg(out, ''); });
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var answers = [], missing = false;
      Array.prototype.forEach.call(form.querySelectorAll('.question'), function (block) {
        var qid = block.getAttribute('data-q');
        if (block.getAttribute('data-type') === 'short') {
          var t = block.querySelector('textarea').value.trim();
          if (!t) missing = true; else answers.push({ question_id: qid, text_answer: t });
        } else {
          var ticked = block.querySelectorAll('input:checked');
          if (!ticked.length) missing = true;
          Array.prototype.forEach.call(ticked, function (i) { answers.push({ question_id: qid, option_id: i.value }); });
        }
      });
      if (missing) return msg(out, 'Answer every question first.');
      var v = view;
      busy(send, true, 'Sending…');
      var res = await sb.rpc('rsvp_with_answers', { p_event_id: e.id, p_answers: answers });
      if (v !== view) return;
      if (res.error) { busy(send, false, 'Send'); return msg(out, errText(res.error)); }
      eventPage(e.id);
    });
    box.appendChild(form);
  }

  async function showExtras(box, e) {
    var link = e.event_links && (Array.isArray(e.event_links) ? e.event_links[0] : e.event_links);
    var pay = e.event_payments && (Array.isArray(e.event_payments) ? e.event_payments[0] : e.event_payments);
    if (link && link.url && /^https:\/\//i.test(link.url)) {
      box.appendChild(h('div', { class: 'card' },
        h('div', { class: 'eyebrow', text: 'Join online' }),
        h('a', { href: link.url, target: '_blank', rel: 'noopener noreferrer', class: 'value', text: link.url })));
    }
    if (pay && (pay.details || pay.qr_path)) {
      var card = h('div', { class: 'card' }, h('div', { class: 'eyebrow', text: 'How to pay' }),
        pay.details ? h('div', { class: 'value', style: 'white-space:pre-wrap', text: pay.details }) : null);
      box.appendChild(card);
      if (pay.qr_path) {
        var s = await sb.storage.from('event-payments').createSignedUrl(pay.qr_path, 3600);
        if (s.data && s.data.signedUrl) card.appendChild(h('img', { src: s.data.signedUrl, alt: 'PayNow QR code', style: 'max-width:260px;border-radius:18px' }));
      }
      card.appendChild(h('p', { class: 'small', text: 'Paid? Tick “I’ve paid” in the app so the host knows.' }));
    }
  }

  // ── Start ────────────────────────────────────────────────────────────
  // getSession waits until a Google / email link in the address has been handled.
  sb.auth.getSession().then(function (r) {
    session = r.data.session;
    started = true;
    if (linkInfo && !session) {
      linkNotice = linkInfo.error === 'otp_expired'
        ? { ok: false, text: 'That link has expired or was already used. If you confirmed your email before, log in. If not, sign up again for a new link.' }
        : { ok: true, text: 'Your email is confirmed. Log in to carry on.' };
      history.replaceState(null, '', location.pathname + '#/signin');
    }
    enter();
  });
})();
