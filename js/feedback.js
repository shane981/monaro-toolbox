/* Talk feedback. Sends only what the person types (name or initials, rating, comment, topic request)
   plus a random device id, to the Monaro Milk feedback service in Australia. Unsent feedback is kept on the
   phone and retried. No customer data. */
(function () {
  'use strict';
  var U = function () { return window.MM; };
  var ENDPOINT = 'https://monaro-toolbox-feedback.custommg.workers.dev/api/feedback';
  var OUTBOX = 'mm-fb-outbox';
  var SENT = 'mm-fb-sent-';

  function outbox() { try { return JSON.parse(localStorage.getItem(OUTBOX) || '[]'); } catch (e) { return []; } }
  function saveOutbox(a) { localStorage.setItem(OUTBOX, JSON.stringify(a.slice(-20))); }

  function post(payload) {
    return fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; }); });
  }
  // true = delivered or permanently rejected (drop it), false = try again later
  function settled(res) { return res.status === 200 || (res.status >= 400 && res.status < 500 && res.status !== 429); }

  function flush() {
    var q = outbox();
    if (!q.length || !navigator.onLine) return Promise.resolve();
    var next = q.shift();
    saveOutbox(q);
    return post(next).then(function (res) {
      if (!settled(res)) { var again = outbox(); again.push(next); saveOutbox(again); return; }
      return flush();
    }).catch(function () { var again = outbox(); again.push(next); saveOutbox(again); });
  }

  function section(t) {
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem(SENT + t.id) || '{}'); } catch (e) {}
    var name = saved.name || U().setting('fbname') || U().setting('lastname') || '';
    function pill(type, val, label, checked) {
      return '<label class="pill"><input type="radio" name="' + type + '" value="' + val + '"' + (checked ? ' checked' : '') + '><span>' + label + '</span></label>';
    }
    var stars = [1, 2, 3, 4, 5].map(function (n) { return pill('rating', n, n, String(saved.rating) === String(n)); }).join('');
    var verdicts = [['useful', 'Useful'], ['meh', 'Meh'], ['waste', 'Waste']].map(function (v) { return pill('verdict', v[0], v[1], saved.verdict === v[0]); }).join('');
    return '<section class="card feedback no-print" id="feedback" aria-labelledby="feedback-h"><h2 id="feedback-h">Your say</h2>' +
      '<p class="hint">Tell us what you think of this talk, and what you want covered. Mick and Shane read it. Your name or initials are sent with it.</p>' +
      '<form id="fbForm" novalidate autocomplete="off">' +
        '<label class="field"><span>Your name or initials <b aria-hidden="true">*</b></span><input name="name" maxlength="40" required value="' + U().esc(name) + '" enterkeyhint="next"></label>' +
        '<fieldset class="field roles"><legend>This talk</legend>' + verdicts + '</fieldset>' +
        '<fieldset class="field roles"><legend>Rating out of 5 <small>(5 is best)</small></legend>' + stars + '</fieldset>' +
        '<label class="field"><span>Comment on this talk <small>(optional)</small></span><textarea name="comment" rows="3" maxlength="600" placeholder="Too long? Missed something? Did it hit?">' + U().esc(saved.comment || '') + '</textarea></label>' +
        '<label class="field"><span>What do you want covered in coming weeks? <small>(optional)</small></span><textarea name="wants" rows="3" maxlength="600" placeholder="A topic, a situation, a rule you want explained">' + U().esc(saved.wants || '') + '</textarea></label>' +
        '<input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
        '<p id="fbMsg" class="error" role="alert" hidden></p>' +
        '<button class="btn big" type="submit" id="fbSend">' + (saved.name ? 'Update my feedback' : 'Send feedback') + '</button>' +
      '</form></section>';
  }

  function wire(t) {
    var form = U().$('#fbForm'); if (!form) return;
    var shownAt = Date.now();
    var msg = U().$('#fbMsg');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = form;
      var name = f.name.value.trim().replace(/\s+/g, ' ');
      var rating = (U().$('input[name="rating"]:checked', f) || {}).value || '';
      var verdict = (U().$('input[name="verdict"]:checked', f) || {}).value || '';
      var comment = f.comment.value.trim(), wants = f.wants.value.trim();
      if (!name) { msg.textContent = 'Please enter your name or initials.'; msg.hidden = false; return; }
      if (!rating && !verdict && !comment && !wants) { msg.textContent = 'Pick a rating, or type a comment or a topic you want.'; msg.hidden = false; return; }
      msg.hidden = true;
      var payload = { talk_id: t.id, device_id: window.MMDB.deviceId(), name: name, rating: rating ? Number(rating) : null, verdict: verdict || null,
        comment: comment, wants: wants, website: f.website.value, elapsed_ms: Date.now() - shownAt };
      var btn = U().$('#fbSend'); btn.disabled = true;
      U().setting('fbname', name);
      localStorage.setItem(SENT + t.id, JSON.stringify({ name: name, rating: rating, verdict: verdict, comment: comment, wants: wants }));
      post(payload).then(function (res) {
        btn.disabled = false;
        if (settled(res) && res.status === 200) { btn.textContent = 'Update my feedback'; U().toast('Thanks. Feedback sent.'); return; }
        if (res.status === 429) { msg.textContent = 'Too many sent from this connection. Try again in an hour.'; msg.hidden = false; return; }
        msg.textContent = 'That did not go through (' + ((res.body && res.body.error) || res.status) + '). Check the boxes and try again.'; msg.hidden = false;
      }).catch(function () {
        btn.disabled = false;
        var q = outbox(); q.push(payload); saveOutbox(q);
        U().toast('No signal. Saved on this phone and will send when you are back online.', 5000);
      });
    });
  }

  window.addEventListener('online', flush);
  window.MMFeedback = { section: section, wire: wire, flush: flush };
  setTimeout(flush, 3000);
})();
