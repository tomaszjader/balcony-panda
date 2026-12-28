'use strict';
const $ = selector => document.querySelector(selector);
document.documentElement.classList.add('js');

const lang = document.documentElement.lang;
const en = lang === 'en';
const zh = lang === 'zh-Hans';
const locale = en ? 'en-GB' : zh ? 'zh-CN' : 'pl-PL';
const translate = (pl, english, chinese) => en ? english : zh ? chinese : pl;
const scriptURL = document.currentScript.src;
const language = $('.language');
document.addEventListener('click', event => {
  if (!language.contains(event.target) || event.target.closest('a')) language.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && language.open) {
    language.open = false;
    language.querySelector('summary').focus();
  }
});
language.addEventListener('focusout', event => {
  if (event.relatedTarget && !language.contains(event.relatedTarget)) language.open = false;
});
language.addEventListener('toggle', () => {
  if (!language.open) return;
  const section = [...document.querySelectorAll('main section[id]')].reverse()
    .find(el => el.getBoundingClientRect().top <= innerHeight / 2);
  for (const link of language.querySelectorAll('a')) link.hash = section?.id || '';
});

const toggle = $('.toggle');
const nav = $('#nav');
const narrow = matchMedia('(max-width: 900px)');
function menu(open) {
  toggle.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}
function fitMenu() {
  toggle.hidden = !narrow.matches;
  menu(false);
}
fitMenu();
narrow.addEventListener('change', fitMenu);
toggle.onclick = () => menu(!nav.classList.contains('open'));
document.addEventListener('click', event => {
  if (!toggle.contains(event.target)) menu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('open')) {
    menu(false);
    toggle.focus();
  }
});
$('header').addEventListener('focusout', event => {
  if (!$('header').contains(event.relatedTarget)) menu(false);
});

// A scroll event updates the requested time. Only one seek runs at a time.
const reel = $('.reel');
const stage = $('.stage');
const video = $('video');
const listen = $('#listen');
const listenLabel = $('#listen b').textContent;
const strip = $('.strip');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let playing = false, target = 0, queued = false, broken = false;
function loadScene() {
  if (!video.hasAttribute('src')) {
    video.preload = 'auto';
    video.src = new URL('assets/pandy.mp4', scriptURL).href;
  }
}
function showProgress(ratio) {
  strip.style.setProperty('--played', (100 * ratio) + '%');
  $('#time').textContent = '0:0' + Math.floor(5 * ratio);
}
function seek() {
  if (!playing && !video.seeking && video.readyState >= 1 && Number.isFinite(video.duration)) {
    const time = target * Math.max(0, video.duration - 0.06);
    if (Math.abs(video.currentTime - time) > 0.025) video.currentTime = time;
  }
}
function stopScene() {
  playing = false;
  video.pause();
  video.muted = true;
  listen.setAttribute('aria-pressed', 'false');
  $('#listen b').textContent = listenLabel;
  showProgress(target);
  seek();
}
function syncScroll() {
  queued = false;
  const box = reel.getBoundingClientRect();
  const header = $('header').offsetHeight;
  const distance = Math.max(1, box.height - stage.offsetHeight);
  target = reduced.matches ? 0 : Math.max(0, Math.min(1, (header - box.top) / distance));
  if (playing && (box.bottom < header || box.top > innerHeight)) stopScene();
  if (!playing) {
    showProgress(target);
    seek();
  }
}
function onScroll() {
  if (!queued) requestAnimationFrame(syncScroll);
  queued = true;
}
function configureScene() {
  if (playing) stopScene();
  const scrub = !reduced.matches && !broken;
  reel.classList.toggle('scrub', scrub);
  strip.hidden = !scrub;
  listen.hidden = broken;
  if (scrub) loadScene();
  syncScroll();
}
video.addEventListener('loadedmetadata', syncScroll);
video.addEventListener('loadeddata', () => video.classList.add('ready'));
video.addEventListener('seeked', seek);
video.addEventListener('timeupdate', () => {
  if (playing && video.duration) showProgress(video.currentTime / video.duration);
});
video.addEventListener('ended', stopScene);
video.addEventListener('error', () => {
  video.classList.remove('ready');
  broken = true;
  configureScene();
  $('#sound-status').textContent = translate('Nie udało się załadować filmu.', 'The film couldn’t load.', '短片加载失败。');
});
listen.onclick = async () => {
  if (playing) return stopScene();
  loadScene();
  playing = true;
  video.muted = false;
  video.currentTime = 0;
  listen.setAttribute('aria-pressed', 'true');
  $('#listen b').textContent = translate('Zatrzymaj', 'Stop', '停止');
  $('#sound-status').textContent = '';
  try {
    await video.play();
  } catch (error) {
    if (playing) {
      stopScene();
      $('#sound-status').textContent = translate('Nie udało się odtworzyć filmu. Spróbuj ponownie.', 'The film couldn’t play. Please try again.', '短片播放失败，请重试。');
    }
  }
};
window.addEventListener('scroll', onScroll, {passive: true});
window.addEventListener('resize', onScroll);
reduced.addEventListener('change', configureScene);
configureScene();

const calc = $('.calc');
function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const h = hours + translate(' godz.', ' hr', ' 小时');
  const m = rest + translate(' min', ' min', ' 分钟');
  if (!hours) return m;
  return rest ? h + ' ' + m : h;
}

const play = $('#play');
const startLabel = play.textContent;
const phase = $('#phase');
const snackLabel = phase.textContent;
let lengthMs, napMs, remaining, deadline, tick;
function paintTimer() {
  const snacking = remaining > napMs;
  const label = !remaining ? translate('Koniec przerwy', 'Break over', '休息结束') :
    snacking ? snackLabel : translate('Drzemka', 'Nap time', '小睡时间');
  if (phase.textContent !== label) phase.textContent = label;
  const seconds = Math.ceil((snacking ? remaining - napMs : remaining) / 1000);
  $('#clock').textContent = [Math.floor(seconds / 60), seconds % 60]
    .map(x => String(x).padStart(2, '0')).join(':');
  $('progress').value = 1 - remaining / lengthMs;
}
function resetTimer() {
  clearInterval(tick);
  deadline = null;
  remaining = lengthMs;
  play.textContent = startLabel;
  $('#notice').textContent = '';
  paintTimer();
}
function updateTimer() {
  if (deadline === null) return;
  remaining = Math.min(lengthMs, Math.max(0, deadline - Date.now()));
  paintTimer();
  if (!remaining) {
    clearInterval(tick);
    deadline = null;
    play.textContent = translate('Jeszcze raz', 'Start again', '再来一次');
    $('#notice').textContent = translate('Kluska prosi o jeszcze pięć minut.', 'Dumpling asks for five more minutes.', '团子还想再睡五分钟。');
  }
}
play.onclick = () => {
  if (deadline !== null) {
    updateTimer();
    if (!remaining) return;
    clearInterval(tick);
    deadline = null;
    play.textContent = translate('Wznów', 'Resume', '继续');
    return;
  }
  if (!remaining) resetTimer();
  deadline = Date.now() + remaining;
  tick = setInterval(updateTimer, 250);
  play.textContent = translate('Pauza', 'Pause', '暂停');
};
$('#restart').onclick = resetTimer;
document.addEventListener('visibilitychange', updateTimer);
function calculate() {
  const snack = $('#snack').valueAsNumber;
  const nap = $('#nap').valueAsNumber;
  const breaks = $('#breaks').valueAsNumber;
  const single = snack + nap;
  const total = duration(single * breaks);
  for (const [field, value] of Object.entries({snack: duration(snack), nap: duration(nap), breaks})) {
    $('output[for=' + field + ']').textContent = value;
    $('#' + field).setAttribute('aria-valuetext', value);
  }
  $('#total').textContent = total;
  $('#total').classList.toggle('long', total.length > 9);
  $('#single').textContent = duration(single);
  $('#naps').textContent = duration(nap * breaks);
  if (single * 60000 !== lengthMs || nap * 60000 !== napMs) {
    lengthMs = single * 60000;
    napMs = nap * 60000;
    resetTimer();
  }
}
calc.addEventListener('input', calculate);
calc.addEventListener('reset', () => requestAnimationFrame(() => { calculate(); resetTimer(); }));
calc.onsubmit = event => event.preventDefault();
calculate();
$('.timer').hidden = false;

// The draft stays in this browser until the visitor chooses how to use it.
const letter = $('#letter');
const statusText = $('#letter small');
const initialStatus = statusText.textContent;
letter.hidden = false;
function draft() {
  return $('#message').value.trim() + '\n\n' + $('#name').value.trim();
}
for (const field of [$('#message'), $('#name')]) {
  field.oninvalid = () => {
    if (!field.value.trim()) field.setCustomValidity(translate('Wpisz treść.', 'Please fill in this field.', '请填写此项。'));
  };
  field.oninput = () => {
    field.setCustomValidity(field.value.trim() ? '' : translate('Wpisz treść.', 'Please fill in this field.', '请填写此项。'));
    statusText.textContent = initialStatus;
  };
}
letter.onsubmit = event => {
  event.preventDefault();
  location.href = 'mailto:tomasz.jader@gmail.com?subject=BalconyPanda&body=' + encodeURIComponent(draft());
};
$('#copy').onclick = async () => {
  if (!letter.reportValidity()) return;
  try {
    await navigator.clipboard.writeText(draft());
    statusText.textContent = translate('Skopiowano wiadomość z podpisem.', 'Message copied with your name.', '留言和署名已复制。');
  } catch {
    $('#message').select();
    statusText.textContent = translate('Zaznaczyliśmy treść bez podpisu. Skopiuj ją ręcznie.', 'The message is selected without your name. Please copy it manually.', '已选中留言正文，不含署名。请手动复制。');
  }
};
