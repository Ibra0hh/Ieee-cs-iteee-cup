/* صح / غلط with two presses: the first chooses, the same one again confirms, the other one changes the choice.
   Used by the judge's page, and by control when there is no internet (plan B). */
self.Pads = (box, { say, confirm }) => {
  const WORD = { correct: 'صح', wrong: 'غلط' };
  const icon = (d) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="square" aria-hidden="true"><path d="' + d + '"/></svg>';
  box.innerHTML = '<button class="pad ok" data-type="correct">' + icon('M4 12.5 9.5 18 20 6.5') + '<span>صح</span> <kbd>1</kbd></button><button class="pad no" data-type="wrong">' + icon('M5.5 5.5l13 13M18.5 5.5l-13 13') + '<span>غلط</span> <kbd>2</kbd></button>';
  let armed = null, at = 0, timer, lock = 0;
  function arm(type) {
    armed = type; at = Date.now(); clearTimeout(timer);
    if (type) timer = setTimeout(() => cancel('ما تأكدت، فما انحكم إشي'), 4000);
    for (const b of box.children) {
      const me = b.dataset.type === type;
      b.classList.toggle('armed', me); b.classList.toggle('rest', !!type && !me);
      b.querySelector('span').textContent = (me ? 'أكّد ' : '') + WORD[b.dataset.type];
    }
  }
  function cancel(text) { if (!armed) return; arm(null); if (text) say(text); }
  function press(type) {
    if (Date.now() < lock) return;
    if (armed !== type) { arm(type); return say('متأكد ' + WORD[type] + '؟ اكبسها كمان مرة', 'ask'); }
    if (Date.now() - at < 350) return; // an accidental double click is one press
    arm(null); lock = Date.now() + 900; // and the sound never fires twice
    box.classList.add('busy'); setTimeout(() => box.classList.remove('busy'), 900);
    navigator.vibrate?.(50); confirm(type);
  }
  box.addEventListener('click', (e) => { const b = e.target.closest('.pad'); if (b) { press(b.dataset.type); if (e.detail) b.blur(); } });
  addEventListener('keydown', (e) => {
    if (box.hidden || e.repeat || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]') || e.target.matches('input, textarea')) return;
    const type = { Digit1: 'correct', Numpad1: 'correct', Digit2: 'wrong', Numpad2: 'wrong' }[e.code];
    if (type) { e.preventDefault(); press(type); } else if (e.code === 'Escape') cancel('التغى، ما انحكم إشي');
  });
  return { cancel, WORD, get armed() { return armed; } };
};